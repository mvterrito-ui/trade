import { INTERVAL_LABEL, INTERVALS, type Interval } from "./binance";
import { isSymbolId, SYMBOLS, formatValue, type SymbolId } from "./symbols";

// Modelo dos alertas: compartilhado entre a tela e o servidor.
//
// Todo alerta é um "cruzamento" avaliado no FECHAMENTO do candle:
//   linha A cruza (para cima / para baixo / qualquer) a linha B ou um valor fixo.
// Isso cobre: preço x valor, preço x EMA, EMA x EMA, RSI x nível, RSI x média do RSI.

export type Line = { kind: "price" } | { kind: "ema"; period: number } | { kind: "rsi" } | { kind: "rsiMa" };
export type Target = Line | { kind: "value"; value: number };
export type Direction = "up" | "down" | "any";
export type Frequency = "once" | "every";

export type Condition = { a: Line; b: Target; direction: Direction };

export type AlertInput = {
  symbol: SymbolId;
  interval: Interval;
  condition: Condition;
  frequency: Frequency;
};

export type Alert = AlertInput & {
  id: string;
  active: boolean;
  createdAt: string;
  lastTriggeredAt: string | null;
};

export type AlertEvent = {
  id: number;
  alertId: string | null;
  firedAt: string;
  message: string;
  emailStatus: string;
};

export const EMA_PERIODS = [12, 26, 50, 200] as const;

export function lineLabel(l: Target, symbol?: SymbolId): string {
  switch (l.kind) {
    case "price":
      return "Preço";
    case "ema":
      return `EMA ${l.period}`;
    case "rsi":
      return "RSI 14";
    case "rsiMa":
      return "Média do RSI";
    case "value":
      return symbol ? formatValue(l.value, SYMBOLS[symbol]) : String(l.value);
  }
}

const DIR_TEXT: Record<Direction, string> = {
  up: "cruza para cima",
  down: "cruza para baixo",
  any: "cruza",
};

export function describeCondition(c: Condition, symbol: SymbolId): string {
  const b = c.b.kind === "value" && (c.a.kind === "rsi" || c.a.kind === "rsiMa") ? String(c.b.value).replace(".", ",") : lineLabel(c.b, symbol);
  return `${lineLabel(c.a, symbol)} ${DIR_TEXT[c.direction]} ${b}`;
}

export function describeAlert(a: AlertInput): string {
  return `${a.symbol} · ${INTERVAL_LABEL[a.interval]}: ${describeCondition(a.condition, a.symbol)}`;
}

// ---------- validação (o servidor nunca confia no que vem do navegador) ----------

function parseLine(x: unknown): Line | null {
  const o = x as { kind?: string; period?: number };
  if (o?.kind === "price" || o?.kind === "rsi" || o?.kind === "rsiMa") return { kind: o.kind };
  if (o?.kind === "ema" && (EMA_PERIODS as readonly number[]).includes(Number(o.period))) return { kind: "ema", period: Number(o.period) };
  return null;
}

function parseTarget(x: unknown): Target | null {
  const o = x as { kind?: string; value?: number };
  if (o?.kind === "value") {
    const v = Number(o.value);
    return Number.isFinite(v) && v >= 0 ? { kind: "value", value: v } : null;
  }
  return parseLine(x);
}

/** RSI só se compara com RSI/média/nível; preço e EMA só com preço/EMA/valor. */
function compatible(a: Line, b: Target): boolean {
  const osc = (l: Target) => l.kind === "rsi" || l.kind === "rsiMa";
  if (b.kind === "value") return true;
  if (JSON.stringify(a) === JSON.stringify(b)) return false;
  return osc(a) === osc(b);
}

export function parseAlertInput(raw: unknown): AlertInput | string {
  const r = raw as Partial<Record<keyof AlertInput, unknown>>;
  const symbol = String(r?.symbol ?? "");
  if (!isSymbolId(symbol)) return "ativo inválido";
  const interval = String(r?.interval ?? "") as Interval;
  if (SYMBOLS[symbol].kind === "compare") return "este gráfico não tem alertas";
  if (!INTERVALS.includes(interval) || !SYMBOLS[symbol].intervals.includes(interval)) return "timeframe inválido para este ativo";
  const c = r?.condition as Partial<Condition> | undefined;
  const a = parseLine(c?.a);
  const b = parseTarget(c?.b);
  if (!a || !b) return "condição inválida";
  if (!compatible(a, b)) return "essas duas linhas não podem ser comparadas";
  if ((a.kind === "rsi" || a.kind === "rsiMa") && b.kind === "value" && b.value > 100) return "nível do RSI vai de 0 a 100";
  const direction = c?.direction;
  if (direction !== "up" && direction !== "down" && direction !== "any") return "direção inválida";
  const frequency = r?.frequency === "every" ? "every" : "once";
  return { symbol, interval, condition: { a, b, direction }, frequency };
}
