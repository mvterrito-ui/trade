// Indicadores calculados no cliente a partir dos candles.
// Fórmulas iguais às do TradingView (EMA com semente SMA, RSI de Wilder).

export type Point = { time: number; value: number };

/** EMA com semente = SMA dos primeiros `period` valores (igual ao ta.ema do TradingView). */
export function ema(values: number[], period: number): (number | null)[] {
  const out: (number | null)[] = new Array(values.length).fill(null);
  if (values.length < period) return out;
  const k = 2 / (period + 1);
  let sum = 0;
  for (let i = 0; i < period; i++) sum += values[i];
  let prev = sum / period;
  out[period - 1] = prev;
  for (let i = period; i < values.length; i++) {
    prev = values[i] * k + prev * (1 - k);
    out[i] = prev;
  }
  return out;
}

export function sma(values: (number | null)[], period: number): (number | null)[] {
  const out: (number | null)[] = new Array(values.length).fill(null);
  let sum = 0;
  let count = 0;
  for (let i = 0; i < values.length; i++) {
    const v = values[i];
    if (v === null) {
      sum = 0;
      count = 0;
      continue;
    }
    sum += v;
    count++;
    if (count > period) {
      sum -= values[i - period] as number;
      count = period;
    }
    if (count === period) out[i] = sum / period;
  }
  return out;
}

/** RSI de Wilder (RMA), igual ao ta.rsi do TradingView. */
export function rsi(closes: number[], period = 14): (number | null)[] {
  const out: (number | null)[] = new Array(closes.length).fill(null);
  if (closes.length <= period) return out;
  let gain = 0;
  let loss = 0;
  for (let i = 1; i <= period; i++) {
    const d = closes[i] - closes[i - 1];
    if (d > 0) gain += d;
    else loss -= d;
  }
  let avgGain = gain / period;
  let avgLoss = loss / period;
  const calc = () => (avgLoss === 0 ? 100 : 100 - 100 / (1 + avgGain / avgLoss));
  out[period] = calc();
  for (let i = period + 1; i < closes.length; i++) {
    const d = closes[i] - closes[i - 1];
    avgGain = (avgGain * (period - 1) + Math.max(d, 0)) / period;
    avgLoss = (avgLoss * (period - 1) + Math.max(-d, 0)) / period;
    out[i] = calc();
  }
  return out;
}

export function toPoints(times: number[], values: (number | null)[]): Point[] {
  const pts: Point[] = [];
  for (let i = 0; i < times.length; i++) {
    const v = values[i];
    if (v !== null) pts.push({ time: times[i], value: v });
  }
  return pts;
}

/**
 * RSI Levels ("RSI reverso"): para cada candle, o preço de fechamento em que o RSI 14
 * atingiria cada nível. Usa as médias de Wilder até o candle anterior, então o valor
 * do candle atual fica fixo enquanto ele se forma e as linhas viram "faixas" ao longo do tempo.
 *   RSI = 100 - 100/(1+RS)  =>  RS alvo = L/(100-L)
 *   subindo  (perda 0): x = (RS*AL - AG)*(n-1)   preço = anterior + x
 *   caindo   (ganho 0): y = (AG/RS - AL)*(n-1)   preço = anterior - y
 * Devolve uma lista de valores por nível (null onde ainda não dá para calcular).
 */
export function rsiLevelBands(closes: number[], levels: number[], period = 14): (number | null)[][] {
  const n = closes.length;
  const out = levels.map(() => new Array<number | null>(n).fill(null));
  if (n < period + 2) return out;
  const rsTarget = levels.map((l) => l / (100 - l));
  let ag = 0;
  let al = 0;
  for (let i = 1; i <= period; i++) {
    const d = closes[i] - closes[i - 1];
    if (d > 0) ag += d;
    else al -= d;
  }
  ag /= period;
  al /= period;
  for (let i = period + 1; i < n; i++) {
    // médias valem até o candle i-1: calcula as linhas do candle i
    const prev = closes[i - 1];
    const curRs = al === 0 ? Infinity : ag / al;
    for (let k = 0; k < levels.length; k++) {
      const rs = rsTarget[k];
      const price = rs >= curRs ? prev + (rs * al - ag) * (period - 1) : prev - (ag / rs - al) * (period - 1);
      out[k][i] = Number.isFinite(price) && price > 0 ? price : null;
    }
    const d = closes[i] - closes[i - 1];
    ag = (ag * (period - 1) + Math.max(d, 0)) / period;
    al = (al * (period - 1) + Math.max(-d, 0)) / period;
  }
  return out;
}
