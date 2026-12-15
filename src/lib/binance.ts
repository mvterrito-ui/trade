// Dados públicos da Binance (sem chave). Os endpoints *.binance.vision servem só
// dados de mercado e funcionam em regiões onde api.binance.com é bloqueada.

export type Candle = {
  time: number; // segundos, já ajustado ao fuso local para exibição
  open: number;
  high: number;
  low: number;
  close: number;
  volume: number;
};

export const INTERVALS = ["1m", "5m", "15m", "1h", "2h", "4h", "12h", "1d", "1w", "1M", "3M", "6M", "12M"] as const;
export type Interval = (typeof INTERVALS)[number];

/** Rótulo curto (legenda, alertas). */
export const INTERVAL_LABEL: Record<Interval, string> = {
  "1m": "1m",
  "5m": "5m",
  "15m": "15m",
  "1h": "1h",
  "2h": "2h",
  "4h": "4h",
  "12h": "12h",
  "1d": "1D",
  "1w": "1S",
  "1M": "1 mês",
  "3M": "3 meses",
  "6M": "6 meses",
  "12M": "1 ano",
};

/** Nome por extenso e grupo, para o seletor de tempo gráfico. */
export const INTERVAL_NAME: Record<Interval, string> = {
  "1m": "1 minuto",
  "5m": "5 minutos",
  "15m": "15 minutos",
  "1h": "1 hora",
  "2h": "2 horas",
  "4h": "4 horas",
  "12h": "12 horas",
  "1d": "1 dia",
  "1w": "1 semana",
  "1M": "1 mês",
  "3M": "3 meses",
  "6M": "6 meses",
  "12M": "1 ano",
};
export const INTERVAL_GROUPS: { label: string; items: Interval[] }[] = [
  { label: "Minutos", items: ["1m", "5m", "15m"] },
  { label: "Horas", items: ["1h", "2h", "4h", "12h"] },
  { label: "Dias e semanas", items: ["1d", "1w"] },
  { label: "Meses e anos", items: ["1M", "3M", "6M", "12M"] },
];

/** Duração fixa em segundos (até a semana). Meses seguem o calendário: ver barStart. */
export const FIXED_SEC: Partial<Record<Interval, number>> = {
  "1m": 60, "5m": 300, "15m": 900, "1h": 3600, "2h": 7200, "4h": 14400, "12h": 43200, "1d": 86400, "1w": 604800,
};
export const MONTHS: Partial<Record<Interval, number>> = { "1M": 1, "3M": 3, "6M": 6, "12M": 12 };

const MONDAY_OFFSET = 4 * 86400; // 1/1/1970 foi quinta-feira; semanas começam na segunda

/** Início (segundos UTC) do candle que contém o instante t. Meses: 1º dia do mês/trimestre/semestre/ano. */
export function barStart(iv: Interval, t: number): number {
  const m = MONTHS[iv];
  if (m) {
    const d = new Date(t * 1000);
    const idx = d.getUTCFullYear() * 12 + d.getUTCMonth();
    const b = Math.floor(idx / m) * m;
    return Date.UTC(Math.floor(b / 12), b % 12, 1) / 1000;
  }
  const step = FIXED_SEC[iv]!;
  return iv === "1w" ? Math.floor((t - MONDAY_OFFSET) / step) * step + MONDAY_OFFSET : Math.floor(t / step) * step;
}

/** Início do candle seguinte. */
export function nextBarStart(iv: Interval, start: number): number {
  const m = MONTHS[iv];
  if (!m) return start + FIXED_SEC[iv]!;
  const d = new Date(start * 1000);
  return Date.UTC(d.getUTCFullYear(), d.getUTCMonth() + m, 1) / 1000;
}

/** Diário ou maior: o candle representa uma data, não um horário. */
export const isDateInterval = (iv: Interval) => !!MONTHS[iv] || iv === "1d" || iv === "1w";

/** 3, 6 e 12 meses: nenhuma fonte entrega pronto, o servidor monta a partir do mensal. */
export const isComposite = (iv: Interval) => iv === "3M" || iv === "6M" || iv === "12M";

const REST = "https://data-api.binance.vision/api/v3";
const WS = "wss://data-stream.binance.vision/ws";

// A biblioteca de gráficos trabalha em UTC; deslocamos para o horário local.
// Do diário para cima não há deslocamento: o candle é uma data (o de 14/12 fica em 14/12).
const tzOffsetSec = (ms: number) => -new Date(ms).getTimezoneOffset() * 60;
export const toLocalSec = (ms: number, iv?: Interval) => Math.floor(ms / 1000) + (iv && isDateInterval(iv) ? 0 : tzOffsetSec(ms));

type RawKline = [number, string, string, string, string, string, ...unknown[]];

export async function fetchKlines(symbol: string, interval: Interval, limit = 1000): Promise<Candle[]> {
  const url = `${REST}/klines?symbol=${symbol}&interval=${interval}&limit=${limit}`;
  const res = await fetch(url);
  if (!res.ok) throw new Error(`Binance respondeu ${res.status}`);
  const rows = (await res.json()) as RawKline[];
  return rows.map((k) => ({
    time: toLocalSec(k[0], interval),
    open: +k[1],
    high: +k[2],
    low: +k[3],
    close: +k[4],
    volume: +k[5],
  }));
}

type KlineMsg = { k: { t: number; o: string; h: string; l: string; c: string; v: string } };

/** Assina os candles em tempo real. Reconecta sozinho se a conexão cair. Retorna a função para fechar. */
export function subscribeKlines(symbol: string, interval: Interval, onCandle: (c: Candle) => void): () => void {
  let ws: WebSocket | null = null;
  let closed = false;
  let retry: ReturnType<typeof setTimeout> | undefined;

  const connect = () => {
    ws = new WebSocket(`${WS}/${symbol.toLowerCase()}@kline_${interval}`);
    ws.onmessage = (ev) => {
      const { k } = JSON.parse(ev.data) as KlineMsg;
      onCandle({ time: toLocalSec(k.t, interval), open: +k.o, high: +k.h, low: +k.l, close: +k.c, volume: +k.v });
    };
    ws.onclose = () => {
      if (!closed) retry = setTimeout(connect, 2000);
    };
  };
  connect();

  return () => {
    closed = true;
    clearTimeout(retry);
    ws?.close();
  };
}
