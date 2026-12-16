import "server-only";
import { cached } from "./cache";
import { isComposite, type Interval } from "@/lib/binance";
import { aggregate, pointsToCandles, type RawCandle } from "./types";

const UA = { "User-Agent": "Trade/1.0 (uso pessoal)" };
const MAX_BARS = 1000;
const last = <T>(xs: T[], n = MAX_BARS) => xs.slice(-n);

// ---------------------------------------------------------------------------
// Binance (BTCUSDT) — usado pelo servidor na razão BTC ÷ NQ.
// ---------------------------------------------------------------------------

type RawKline = [number, string, string, string, string, string, ...unknown[]];

export async function binanceKlines(symbol: string, interval: Interval): Promise<RawCandle[]> {
  // 3/6/12 meses não existem na Binance: monta a partir do mensal.
  if (isComposite(interval)) return aggregate(await binanceKlines(symbol, "1M"), interval);
  return cached(`binance:${symbol}:${interval}`, 30_000, async () => {
    const res = await fetch(
      `https://data-api.binance.vision/api/v3/klines?symbol=${symbol}&interval=${interval}&limit=${MAX_BARS}`,
      { cache: "no-store" },
    );
    if (!res.ok) throw new Error(`Binance ${res.status}`);
    const rows = (await res.json()) as RawKline[];
    return rows.map((k) => ({ time: k[0] / 1000, open: +k[1], high: +k[2], low: +k[3], close: +k[4], volume: +k[5] }));
  });
}

export function binanceTicker(symbol: string): Promise<{ price: number; changePct: number }> {
  return cached(`binance:ticker-day:${symbol}`, 10_000, async () => {
    // Dia de negociação em UTC (como o TradingView), não as últimas 24 horas.
    const res = await fetch(`https://data-api.binance.vision/api/v3/ticker/tradingDay?symbol=${symbol}&timeZone=0`, {
      cache: "no-store",
    });
    if (!res.ok) throw new Error(`Binance ${res.status}`);
    const t = (await res.json()) as { lastPrice: string; priceChangePercent: string };
    return { price: +t.lastPrice, changePct: +t.priceChangePercent };
  });
}

// ---------------------------------------------------------------------------
// Bitstamp (BTCUSD): o maior histórico grátis do Bitcoin, com candles diários desde set/2011.
// Diário e semanal trazem o histórico inteiro; os demais tempos, os últimos 1000 candles.
// ---------------------------------------------------------------------------

const BITSTAMP = "https://www.bitstamp.net/api/v2/ohlc/btcusd/";
const BITSTAMP_FIRST = 1314000000; // fim de ago/2011, antes do primeiro candle diário
const BITSTAMP_STEP: Partial<Record<Interval, number>> = { "1m": 60, "5m": 300, "15m": 900, "1h": 3600, "2h": 7200, "4h": 14400, "12h": 43200 };

type BitstampRow = { timestamp: string; open: string; high: string; low: string; close: string; volume: string };

async function bitstampOhlc(step: number, limit: number, start?: number): Promise<RawCandle[]> {
  const url = `${BITSTAMP}?step=${step}&limit=${limit}${start !== undefined ? `&start=${start}` : ""}`;
  const res = await fetch(url, { headers: UA, cache: "no-store" });
  if (!res.ok) throw new Error(`Bitstamp ${res.status}`);
  const body = (await res.json()) as { data?: { ohlc?: BitstampRow[] } };
  return (body.data?.ohlc ?? []).map((r) => ({
    time: +r.timestamp, open: +r.open, high: +r.high, low: +r.low, close: +r.close, volume: +r.volume,
  }));
}

/** Histórico diário completo (não muda: guardado por 6 horas), em páginas de 1000 dias. */
function bitstampDailyHistory(): Promise<RawCandle[]> {
  return cached("bitstamp:daily:hist", 6 * 3600_000, async () => {
    const out: RawCandle[] = [];
    let start = BITSTAMP_FIRST;
    for (let page = 0; page < 20; page++) {
      const rows = await bitstampOhlc(86400, 1000, start);
      out.push(...rows);
      if (rows.length < 1000) break;
      start = rows[rows.length - 1].time + 86400;
    }
    return out;
  });
}

export async function bitstampCandles(interval: Interval): Promise<RawCandle[]> {
  const step = BITSTAMP_STEP[interval];
  if (!step) {
    // diário, semanal e meses: histórico diário inteiro, agrupado
    const [hist, recent] = await Promise.all([
      bitstampDailyHistory(),
      cached("bitstamp:86400:tail", 15_000, () => bitstampOhlc(86400, 5)),
    ]);
    const daily = dedupeSort([...hist, ...recent]);
    return interval === "1d" ? daily : aggregate(daily, interval);
  }
  return cached(`bitstamp:${step}:tail`, 15_000, () => bitstampOhlc(step, MAX_BARS));
}

// ---------------------------------------------------------------------------
// Yahoo Finance (NQ=F, futuros contínuos da Nasdaq 100 na CME). Atraso ~10 min.
// API não oficial: o cache garante no máximo 1 consulta por minuto por timeframe.
// ---------------------------------------------------------------------------

// Cada timeframe usa um intervalo da Yahoo e é sempre reagrupado (alinha os horários).
const YAHOO_PLAN: Record<Interval, { yi: string; range: string }> = {
  "1m": { yi: "1m", range: "5d" },
  "5m": { yi: "5m", range: "60d" },
  "15m": { yi: "15m", range: "60d" },
  "1h": { yi: "1h", range: "730d" },
  "2h": { yi: "1h", range: "730d" },
  "4h": { yi: "1h", range: "730d" },
  "12h": { yi: "1h", range: "730d" },
  "1d": { yi: "1d", range: "10y" },
  "1w": { yi: "1wk", range: "20y" },
  "1M": { yi: "1mo", range: "max" },
  "3M": { yi: "1mo", range: "max" },
  "6M": { yi: "1mo", range: "max" },
  "12M": { yi: "1mo", range: "max" },
};

type YahooChart = {
  chart: {
    result?: {
      timestamp?: number[];
      indicators: { quote: { open: (number | null)[]; high: (number | null)[]; low: (number | null)[]; close: (number | null)[]; volume: (number | null)[] }[] };
    }[];
    error?: { description?: string } | null;
  };
};

async function yahooRaw(ticker: string, yi: string, range: string): Promise<RawCandle[]> {
  const ttl = yi === "1d" || yi === "1wk" || yi === "1mo" ? 300_000 : 60_000;
  return cached(`yahoo:${ticker}:${yi}:${range}`, ttl, async () => {
    const url = `https://query1.finance.yahoo.com/v8/finance/chart/${encodeURIComponent(ticker)}?interval=${yi}&range=${range}`;
    const res = await fetch(url, { headers: UA, cache: "no-store" });
    if (!res.ok) throw new Error(`Yahoo ${res.status}`);
    const body = (await res.json()) as YahooChart;
    const r = body.chart.result?.[0];
    if (!r?.timestamp) throw new Error(`Yahoo sem dados: ${body.chart.error?.description ?? "?"}`);
    const q = r.indicators.quote[0];
    const out: RawCandle[] = [];
    r.timestamp.forEach((t, i) => {
      const [o, h, l, c] = [q.open[i], q.high[i], q.low[i], q.close[i]];
      if (o == null || h == null || l == null || c == null) return;
      out.push({ time: t, open: o, high: h, low: l, close: c, volume: q.volume[i] ?? 0 });
    });
    return out;
  });
}

export async function nasdaqFutures(interval: Interval): Promise<RawCandle[]> {
  const plan = YAHOO_PLAN[interval];
  if (!plan) throw new Error("timeframe não suportado");
  if (interval === "1d") return last(await nasdaqDaily());
  const rows = await yahooRaw("NQ=F", plan.yi, plan.range);
  // A Yahoo marca o candle em formação com o horário atual (ex.: 18:50 num gráfico de 1h).
  // Alinhar ao início do período evita um candle a mais.
  return last(aggregate(rows, interval));
}

// Diferença (segundos) entre Nova York e UTC no instante t (−5 h no inverno, −4 h no verão).
const nyFmt = new Intl.DateTimeFormat("en-US", {
  timeZone: "America/New_York",
  hourCycle: "h23",
  year: "numeric",
  month: "2-digit",
  day: "2-digit",
  hour: "2-digit",
});
const nyOffsets = new Map<number, number>();
function nyOffset(t: number): number {
  const key = Math.floor(t / 3600);
  let off = nyOffsets.get(key);
  if (off === undefined) {
    const p = Object.fromEntries(nyFmt.formatToParts(new Date(key * 3600_000)).map((x) => [x.type, x.value]));
    off = Date.UTC(+p.year, +p.month - 1, +p.day, +p.hour) / 1000 - key * 3600;
    nyOffsets.set(key, off);
  }
  return off;
}

/**
 * Diário do NQ por sessão da CME (18h–17h de Nova York, como no TradingView), montado com os
 * candles de 1 hora. O diário pronto da Yahoo traz fechamentos errados nos futuros.
 * Cada sessão fica marcada no dia em que termina; antes dos 2 anos do horário, usa o diário da Yahoo.
 */
async function nasdaqDaily(): Promise<RawCandle[]> {
  const [hourly, daily] = await Promise.all([yahooRaw("NQ=F", "1h", "730d"), yahooRaw("NQ=F", "1d", "10y")]);
  // 17h em NY vira meia-noite do dia seguinte: a sessão cai inteira num dia "UTC".
  const shifted = hourly.map((c) => ({ ...c, time: c.time + nyOffset(c.time) + 7 * 3600 }));
  const sessions = aggregate(shifted, "1d").slice(1); // a primeira pode estar incompleta
  const first = sessions[0]?.time ?? Infinity;
  const older = aggregate(daily, "1d").filter((c) => c.time < first);
  return [...older, ...sessions];
}

// ---------------------------------------------------------------------------
// CoinMarketCap (dados públicos do site): capitalização total, dominância BTC e USDT.
// Horário: últimos 90 dias. Diário: últimos ~3 anos.
// ---------------------------------------------------------------------------

type GlobalQuote = { timestamp: string; btcDominance: number; quote: { totalMarketCap: number }[] };
type CoinQuote = { quote: { timestamp: string; marketCap: number } };

const CMC = "https://api.coinmarketcap.com/data-api/v3";
const DAY = 86400;

async function cmcJson<T>(path: string): Promise<T> {
  const res = await fetch(`${CMC}${path}`, { headers: UA, cache: "no-store" });
  if (!res.ok) throw new Error(`CoinMarketCap ${res.status}`);
  return (await res.json()) as T;
}

/** Busca em blocos de 30 dias (limite por consulta do horário). */
async function chunked<T>(days: number, chunkDays: number, fetchRange: (start: number, end: number) => Promise<T[]>): Promise<T[]> {
  const now = Math.floor(Date.now() / 1000);
  const parts: Promise<T[]>[] = [];
  for (let end = now; end > now - days * DAY; end -= chunkDays * DAY) {
    parts.push(fetchRange(Math.max(end - chunkDays * DAY, now - days * DAY), end));
  }
  return (await Promise.all(parts)).flat();
}

/**
 * Diário com o histórico inteiro: a parte antiga (não muda) fica 12 h em cache e é baixada
 * um bloco por vez; os últimos `recentDays` são atualizados no ciclo normal (5 min).
 */
async function fullDaily<T extends { time: number }>(
  key: string,
  firstSec: number,
  chunkDays: number,
  recentDays: number,
  fetchRange: (start: number, end: number) => Promise<T[]>,
): Promise<T[]> {
  const [hist, recent] = await Promise.all([
    cached(`${key}:hist`, 12 * 3600_000, async () => {
      const until = Math.floor(Date.now() / 1000) - (recentDays - 30) * DAY; // sobreposição de 30 dias
      const out: T[] = [];
      for (let start = firstSec; start < until; start += chunkDays * DAY) {
        out.push(...(await fetchRange(start, Math.min(start + chunkDays * DAY, until))));
      }
      return out;
    }),
    cached(`${key}:recent`, 300_000, () => chunked(recentDays, chunkDays, fetchRange)),
  ]);
  return dedupeSort([...hist, ...recent]);
}

const CMC_FIRST = 1367020800; // 27/04/2013: começo dos dados globais do CoinMarketCap

type GlobalPoint = { time: number; total: number; btcD: number };

function cmcGlobal(granularity: "1h" | "1d"): Promise<GlobalPoint[]> {
  const fetchRange = async (start: number, end: number): Promise<GlobalPoint[]> => {
    const r = await cmcJson<{ data: { quotes: GlobalQuote[] } }>(
      `/global-metrics/quotes/historical?format=chart&interval=${granularity}&timeStart=${start}&timeEnd=${end}`,
    );
    return (r.data?.quotes ?? []).map((q) => ({
      time: Math.round(Date.parse(q.timestamp) / 1000 / 3600) * 3600, // arredonda para a hora
      total: q.quote[0].totalMarketCap,
      btcD: q.btcDominance,
    }));
  };
  if (granularity === "1d") return fullDaily("cmc:global:1d", CMC_FIRST, 1000, 400, fetchRange);
  return cached("cmc:global:1h", 300_000, async () => dedupeSort(await chunked(90, 30, fetchRange)));
}

async function cmcUsdtCap(granularity: "1h" | "1d"): Promise<Map<number, number>> {
  const step = granularity === "1h" ? 3600 : DAY;
  const fetchRange = async (start: number, end: number) => {
    const r = await cmcJson<{ data: { quotes: CoinQuote[] } }>(
      `/cryptocurrency/historical?id=825&convertId=2781&timeStart=${start}&timeEnd=${end}&interval=${granularity}`,
    );
    return (r.data?.quotes ?? []).map((q) => ({ time: Math.round(Date.parse(q.quote.timestamp) / 1000 / step) * step, cap: q.quote.marketCap }));
  };
  const rows =
    granularity === "1d"
      ? await fullDaily("cmc:usdt:1d", USDT_FIRST, 365, 400, fetchRange)
      : await cached("cmc:usdt:1h:rows", 300_000, () => chunked(90, 30, fetchRange));
  return new Map(rows.map((r) => [r.time, r.cap]));
}

const USDT_FIRST = 1424736000; // 24/02/2015: início do USDT no CoinMarketCap

function dedupeSort<T extends { time: number }>(xs: T[]): T[] {
  const m = new Map<number, T>();
  for (const x of xs) m.set(x.time, x);
  return [...m.values()].sort((a, b) => a.time - b.time);
}

export type CryptoMetric = "TOTAL" | "BTC.D" | "USDT.D";

export async function cryptoMetric(metric: CryptoMetric, interval: Interval): Promise<RawCandle[]> {
  const granularity = ["1h", "2h", "4h", "12h"].includes(interval) ? "1h" : "1d";
  const global = await cmcGlobal(granularity);
  let points: { time: number; value: number }[];

  if (metric === "TOTAL") points = global.map((g) => ({ time: g.time, value: g.total }));
  else if (metric === "BTC.D") points = global.map((g) => ({ time: g.time, value: g.btcD }));
  else {
    const usdt = await cmcUsdtCap(granularity);
    const step = granularity === "1h" ? 3600 : DAY;
    points = [];
    for (const g of global) {
      const cap = usdt.get(Math.round(g.time / step) * step);
      if (cap && g.total) points.push({ time: g.time, value: (cap / g.total) * 100 });
    }
  }
  const candles = pointsToCandles(points, interval);
  return granularity === "1d" ? candles : last(candles); // diário e semanal: histórico inteiro
}

// ---------------------------------------------------------------------------
// Razão BTC ÷ NQ: cada candle do BTC dividido pela cotação da Nasdaq no mesmo momento.
// Fora do pregão (fim de semana), usa o último valor da Nasdaq.
// ---------------------------------------------------------------------------

export async function btcOverNasdaq(interval: Interval): Promise<RawCandle[]> {
  const [btc, nq] = await Promise.all([binanceKlines("BTCUSDT", interval), nasdaqFutures(interval)]);
  if (!nq.length) return [];
  const out: RawCandle[] = [];
  let j = 0;
  for (const b of btc) {
    while (j + 1 < nq.length && nq[j + 1].time <= b.time) j++;
    if (nq[j].time > b.time) continue; // antes do primeiro dado da Nasdaq
    const n = nq[j].close;
    out.push({ time: b.time, open: b.open / n, high: b.high / n, low: b.low / n, close: b.close / n, volume: 0 });
  }
  return out;
}
