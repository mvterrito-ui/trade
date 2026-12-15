import { barStart, type Interval } from "@/lib/binance";

// Candle no servidor: tempo em segundos UTC (o navegador ajusta para o fuso local).
export type RawCandle = { time: number; open: number; high: number; low: number; close: number; volume: number };

/** Agrupa candles menores em maiores (ex.: 1h -> 4h, diário -> mês), alinhados em UTC. */
export function aggregate(rows: RawCandle[], interval: Interval): RawCandle[] {
  const out: RawCandle[] = [];
  for (const c of rows) {
    const start = barStart(interval, c.time);
    const last = out[out.length - 1];
    if (last && last.time === start) {
      last.high = Math.max(last.high, c.high);
      last.low = Math.min(last.low, c.low);
      last.close = c.close;
      last.volume += c.volume;
    } else {
      out.push({ ...c, time: start });
    }
  }
  return out;
}

/** Série de pontos (ex.: dominância a cada hora) -> candles: abre no fechamento anterior. */
export function pointsToCandles(points: { time: number; value: number }[], interval: Interval): RawCandle[] {
  const out: RawCandle[] = [];
  let prev: number | null = null;
  for (const p of points) {
    const start = barStart(interval, p.time);
    const last = out[out.length - 1];
    if (last && last.time === start) {
      last.high = Math.max(last.high, p.value);
      last.low = Math.min(last.low, p.value);
      last.close = p.value;
    } else {
      const open = prev ?? p.value;
      out.push({ time: start, open, high: Math.max(open, p.value), low: Math.min(open, p.value), close: p.value, volume: 0 });
    }
    prev = p.value;
  }
  return out;
}
