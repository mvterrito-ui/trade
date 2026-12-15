import type { Interval } from "./binance";

// Ativos disponíveis no Trade. Vale para o navegador e para o servidor.

export const SYMBOL_IDS = ["BTCUSDT", "BTCUSD", "NQ1!", "BTC/NQ", "BTC.D", "USDT.D", "TOTAL", "BTC/M2"] as const;
export type SymbolId = (typeof SYMBOL_IDS)[number];

export type SymbolInfo = {
  id: SymbolId;
  title: string; // legenda do gráfico
  name: string; // descrição na lista
  source: string; // de onde vêm os dados
  intervals: readonly Interval[];
  precision: number; // casas decimais
  suffix?: string; // ex.: "%"
  compact?: boolean; // números grandes abreviados: 1,70 T
  volume: boolean;
  live: "stream" | "poll"; // WebSocket (Binance) ou consulta periódica ao servidor
  pollMs?: number;
  note?: string; // aviso exibido na legenda (ex.: atraso)
  kind?: "compare"; // gráfico de comparação (duas linhas), sem candles, desenhos ou alertas
};

const ALL: readonly Interval[] = ["1m", "5m", "15m", "1h", "2h", "4h", "12h", "1d", "1w", "1M", "3M", "6M", "12M"];
const HOURLY_UP: readonly Interval[] = ["1h", "2h", "4h", "12h", "1d", "1w", "1M", "3M", "6M", "12M"];

export const SYMBOLS: Record<SymbolId, SymbolInfo> = {
  BTCUSDT: {
    id: "BTCUSDT",
    title: "Bitcoin / TetherUS",
    name: "Bitcoin · Binance",
    source: "Binance",
    intervals: ALL,
    precision: 2,
    volume: true,
    live: "stream",
  },
  BTCUSD: {
    id: "BTCUSD",
    title: "Bitcoin / Dólar",
    name: "Bitcoin · Bitstamp (desde 2011)",
    source: "Bitstamp",
    intervals: ALL,
    precision: 2,
    volume: true,
    live: "poll",
    pollMs: 15_000,
    note: "atualiza a cada 15 s",
  },
  "NQ1!": {
    id: "NQ1!",
    title: "Nasdaq 100 · Futuros",
    name: "Nasdaq 100 · Futuros (CME)",
    source: "CME",
    intervals: ALL,
    precision: 2,
    volume: true,
    live: "poll",
    pollMs: 60_000,
    note: "atraso ~10 min",
  },
  "BTC/NQ": {
    id: "BTC/NQ",
    title: "Bitcoin ÷ Nasdaq 100",
    name: "Razão Bitcoin ÷ Nasdaq",
    source: "Binance ÷ CME",
    intervals: ALL,
    precision: 4,
    volume: false,
    live: "poll",
    pollMs: 60_000,
    note: "Nasdaq com atraso ~10 min",
  },
  "BTC.D": {
    id: "BTC.D",
    title: "Dominância do Bitcoin",
    name: "Dominância do Bitcoin",
    source: "CoinMarketCap",
    intervals: HOURLY_UP,
    precision: 2,
    suffix: "%",
    volume: false,
    live: "poll",
    pollMs: 300_000,
    note: "atualiza a cada hora",
  },
  "USDT.D": {
    id: "USDT.D",
    title: "Dominância do USDT",
    name: "Dominância do dólar (USDT)",
    source: "CoinMarketCap",
    intervals: HOURLY_UP,
    precision: 2,
    suffix: "%",
    volume: false,
    live: "poll",
    pollMs: 300_000,
    note: "atualiza a cada hora",
  },
  TOTAL: {
    id: "TOTAL",
    title: "Capitalização total cripto",
    name: "TOTAL · mercado cripto",
    source: "CoinMarketCap",
    intervals: HOURLY_UP,
    precision: 2,
    compact: true,
    volume: false,
    live: "poll",
    pollMs: 300_000,
    note: "atualiza a cada hora",
  },
  "BTC/M2": {
    id: "BTC/M2",
    title: "Bitcoin x M2 global (sem China)",
    name: "Bitcoin x M2 global",
    source: "Bitstamp · bancos centrais",
    intervals: ["1d", "1w", "1M"],
    precision: 2,
    compact: true,
    volume: false,
    live: "poll",
    pollMs: 300_000,
    note: "M2 mensal",
    kind: "compare",
  },
};

export function isSymbolId(s: string): s is SymbolId {
  return (SYMBOL_IDS as readonly string[]).includes(s);
}

export function formatValue(n: number | null | undefined, info: SymbolInfo, decimals = info.precision): string {
  if (n == null || Number.isNaN(n)) return "—";
  if (info.compact) return compact(n);
  const s = n.toLocaleString("pt-BR", { minimumFractionDigits: decimals, maximumFractionDigits: decimals });
  return info.suffix ? `${s}${info.suffix}` : s;
}

/** 1.703.904.350.778 -> "1,70 T" (como o TradingView mostra o TOTAL). */
export function compact(n: number): string {
  const units: [number, string][] = [
    [1e12, " T"],
    [1e9, " B"],
    [1e6, " M"],
  ];
  for (const [v, u] of units) {
    if (Math.abs(n) >= v) return (n / v).toLocaleString("pt-BR", { minimumFractionDigits: 2, maximumFractionDigits: 2 }) + u;
  }
  return n.toLocaleString("pt-BR", { maximumFractionDigits: 0 });
}
