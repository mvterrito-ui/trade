import "server-only";
import { describeAlert, describeCondition, type Condition, type Line, type Target } from "@/lib/alerts";
import { INTERVAL_LABEL, barStart, nextBarStart, type Interval } from "@/lib/binance";
import { ema, rsi, sma } from "@/lib/indicators";
import { formatValue, SYMBOLS, type SymbolId } from "@/lib/symbols";
import { sql } from "@/lib/server/db";
import { alertEmailHtml, sendEmail } from "@/lib/server/email";
import { candlesFor } from "@/lib/server/market";
import type { RawCandle } from "@/lib/server/market/types";

// Motor dos alertas: roda a cada minuto (cron na Vercel, ou laço local).
// Para cada alerta ativo, olha o ÚLTIMO CANDLE FECHADO e verifica se a linha A
// cruzou a linha B entre o candle anterior e ele. Cada candle é avaliado uma vez só.

/** Folga depois do fechamento até o dado ser confiável (fontes com atraso). */
const SETTLE_SEC: Record<SymbolId, number> = {
  BTCUSDT: 5,
  BTCUSD: 30, // Bitstamp, consultada a cada 15 s
  "NQ1!": 900, // Nasdaq chega com ~10 min de atraso
  "BTC/NQ": 900,
  "BTC.D": 1200, // CoinMarketCap publica o ponto da hora com atraso
  "USDT.D": 1200,
  TOTAL: 1200,
  "BTC/M2": 0, // sem alertas (gráfico de comparação)
};

type AlertRow = {
  id: string;
  user_id: string;
  email: string;
  name: string;
  symbol: SymbolId;
  interval: Interval;
  condition: Condition;
  frequency: "once" | "every";
  last_bar_time: string | null; // bigint chega como texto
};

type Lines = { closes: number[]; ema: Map<number, (number | null)[]>; rsi: (number | null)[]; rsiMa: (number | null)[] };

function computeLines(candles: RawCandle[]): Lines {
  const closes = candles.map((c) => c.close);
  const r = rsi(closes, 14);
  return { closes, ema: new Map(), rsi: r, rsiMa: sma(r, 14) };
}

function valueAt(lines: Lines, t: Target, i: number): number | null {
  switch (t.kind) {
    case "price":
      return lines.closes[i] ?? null;
    case "value":
      return t.value;
    case "rsi":
      return lines.rsi[i] ?? null;
    case "rsiMa":
      return lines.rsiMa[i] ?? null;
    case "ema": {
      if (!lines.ema.has(t.period)) lines.ema.set(t.period, ema(lines.closes, t.period));
      return lines.ema.get(t.period)![i] ?? null;
    }
  }
}

/** Cruzou entre o candle i-1 e o candle i? */
export function crossed(lines: Lines, c: Condition, i: number): boolean {
  if (i < 1) return false;
  const a0 = valueAt(lines, c.a, i - 1);
  const b0 = valueAt(lines, c.b, i - 1);
  const a1 = valueAt(lines, c.a, i);
  const b1 = valueAt(lines, c.b, i);
  if (a0 == null || b0 == null || a1 == null || b1 == null) return false;
  const before = a0 - b0;
  const now = a1 - b1;
  const up = before <= 0 && now > 0;
  const down = before >= 0 && now < 0;
  return c.direction === "up" ? up : c.direction === "down" ? down : up || down;
}

/** Último candle fechado (e com dado confiável) para o ativo/timeframe, agora. */
export function lastClosedBarStart(symbol: SymbolId, interval: Interval, nowSec = Date.now() / 1000): number {
  // início do candle em formação (com folga) e, dele, o candle anterior, que já fechou
  const current = barStart(interval, nowSec - SETTLE_SEC[symbol]);
  return barStart(interval, current - 1);
}

function fmtLine(lines: Lines, l: Line | Target, i: number, symbol: SymbolId): string {
  const v = valueAt(lines, l, i);
  if (v == null) return "—";
  return l.kind === "rsi" || l.kind === "rsiMa" ? v.toFixed(2).replace(".", ",") : formatValue(v, SYMBOLS[symbol]);
}

export type CheckResult = { alerts: number; groups: number; fired: number; errors: string[] };

export async function checkAlerts(): Promise<CheckResult> {
  const rows = await sql<AlertRow[]>`
    select a.id, a.user_id, u.email, u.name, a.symbol, a.interval, a.condition, a.frequency, a.last_bar_time
    from alerts a join users u on u.id = a.user_id
    where a.active
  `;
  const result: CheckResult = { alerts: rows.length, groups: 0, fired: 0, errors: [] };

  // Agrupa por ativo+timeframe: um download de candles serve vários alertas.
  const groups = new Map<string, AlertRow[]>();
  for (const r of rows) {
    const k = `${r.symbol}|${r.interval}`;
    groups.set(k, [...(groups.get(k) ?? []), r]);
  }
  result.groups = groups.size;

  for (const [key, alerts] of groups) {
    const { symbol, interval } = alerts[0];
    try {
      const target = lastClosedBarStart(symbol, interval);
      if (alerts.every((a) => a.last_bar_time !== null && Number(a.last_bar_time) >= target)) continue; // nada novo
      const candles = await candlesFor(symbol, interval);
      const i = candles.findIndex((c) => c.time === target);
      if (i < 0) continue; // candle ainda não chegou da fonte; tenta no próximo minuto
      const lines = computeLines(candles.slice(0, i + 1));

      for (const a of alerts) {
        if (a.last_bar_time !== null && Number(a.last_bar_time) >= target) continue;
        // "Reserva" o candle antes de avaliar: se duas checagens rodarem juntas, só uma dispara.
        const claimed = await sql`
          update alerts set last_bar_time = ${target}
          where id = ${a.id} and active and (last_bar_time is null or last_bar_time < ${target})
          returning id
        `;
        if (!claimed.length || !crossed(lines, a.condition, i)) continue;
        await fire(a, lines, i, target);
        result.fired++;
      }
    } catch (err) {
      result.errors.push(`${key}: ${err instanceof Error ? err.message : String(err)}`);
    }
  }
  return result;
}

async function fire(a: AlertRow, lines: Lines, i: number, start: number) {
  const info = SYMBOLS[a.symbol];
  const desc = describeCondition(a.condition, a.symbol);
  const when = new Date(nextBarStart(a.interval, start) * 1000).toLocaleString("pt-BR", {
    timeZone: "America/Sao_Paulo",
    day: "2-digit",
    month: "2-digit",
    hour: "2-digit",
    minute: "2-digit",
  });
  const message = `${describeAlert(a)} · fechamento ${formatValue(lines.closes[i], info)}`;
  const subject = `Alerta ${a.symbol} ${INTERVAL_LABEL[a.interval]}: ${desc}`;
  const details = [
    `${info.title} · ${INTERVAL_LABEL[a.interval]}`,
    `Candle fechado às ${when} (horário de Brasília)`,
    `Fechamento: ${formatValue(lines.closes[i], info)}`,
    `${fmtLabel(a.condition.a)}: ${fmtLine(lines, a.condition.a, i, a.symbol)}` +
      (a.condition.b.kind !== "value" ? ` · ${fmtLabel(a.condition.b)}: ${fmtLine(lines, a.condition.b, i, a.symbol)}` : ""),
    a.frequency === "once" ? "Este alerta foi desativado (disparo único)." : "Este alerta continua ativo.",
  ];
  const text = [desc, ...details].join("\n");

  const status = await sendEmail(a.email, subject, text, alertEmailHtml(desc, details));
  await sql`
    insert into alert_events (alert_id, user_id, message, email_status)
    values (${a.id}, ${a.user_id}, ${message}, ${status})
  `;
  await sql`
    update alerts set last_triggered_at = now(), active = ${a.frequency === "every"}
    where id = ${a.id}
  `;
}

function fmtLabel(l: Target): string {
  return l.kind === "price" ? "Preço" : l.kind === "ema" ? `EMA ${l.period}` : l.kind === "rsi" ? "RSI 14" : l.kind === "rsiMa" ? "Média do RSI" : "Nível";
}
