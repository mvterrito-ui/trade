import type { ISeriesApi, ISeriesPrimitive, ISeriesPrimitiveAxisView, SeriesAttachedParameter, SeriesType, Time } from "lightweight-charts";
import { barStart, nextBarStart, toLocalSec, type Interval } from "./binance";

// Relógio do candle: quanto falta para o candle atual fechar, numa etiqueta no eixo de preço
// logo abaixo da etiqueta do último preço (como no TradingView).

const pad = (n: number) => String(n).padStart(2, "0");

export function formatRemaining(sec: number): string {
  const s = Math.max(0, Math.floor(sec));
  const d = Math.floor(s / 86400);
  const h = Math.floor((s % 86400) / 3600);
  const m = Math.floor((s % 3600) / 60);
  if (d > 0) return `${d}d ${pad(h)}h`;
  if (h > 0) return `${pad(h)}:${pad(m)}:${pad(s % 60)}`;
  return `${pad(m)}:${pad(s % 60)}`;
}

// ---------- horário de Nova York (sessão da CME: 18h às 17h) ----------

const nyFmt = new Intl.DateTimeFormat("en-US", {
  timeZone: "America/New_York",
  hourCycle: "h23",
  year: "numeric",
  month: "2-digit",
  day: "2-digit",
  hour: "2-digit",
});
function nyOffset(t: number): number {
  const k = Math.floor(t / 3600) * 3600;
  const p = Object.fromEntries(nyFmt.formatToParts(new Date(k * 1000)).map((x) => [x.type, x.value]));
  return Date.UTC(+p.year, +p.month - 1, +p.day, +p.hour) / 1000 - k;
}
/** Próximo fechamento da sessão (17h em Nova York) depois do instante t. */
function nextSessionClose(t: number): number {
  const local = t + nyOffset(t);
  let close = Math.floor(local / 86400) * 86400 + 17 * 3600;
  if (close <= local) close += 86400;
  return close - nyOffset(t);
}

/**
 * Início (como o gráfico marca, já no fuso local) e fim (segundos UTC) do candle em formação.
 * Nasdaq: o diário é a sessão da CME, marcada no dia em que termina; os intradiários param às 17h.
 */
export function currentBar(symbol: string, iv: Interval, now: number): { label: number; end: number } | null {
  if (symbol === "NQ1!") {
    if (iv === "1d") {
      const end = nextSessionClose(now);
      return { label: Math.floor((now + nyOffset(now) + 7 * 3600) / 86400) * 86400, end };
    }
    if (!["1m", "5m", "15m", "1h", "2h", "4h", "12h"].includes(iv)) return null;
    const start = barStart(iv, now);
    return { label: toLocalSec(start * 1000, iv), end: Math.min(nextBarStart(iv, start), nextSessionClose(now)) };
  }
  const start = barStart(iv, now);
  return { label: toLocalSec(start * 1000, iv), end: nextBarStart(iv, start) };
}

type State = { price: number; text: string; color: string; textColor: string } | null;

export class CountdownPrimitive implements ISeriesPrimitive<Time> {
  private series: ISeriesApi<SeriesType> | null = null;
  private requestUpdate: (() => void) | null = null;
  private state: State = null;

  /** offset: distância (px) abaixo da etiqueta do último preço. */
  constructor(private offset: number) {}

  set(state: State) {
    if (state?.text === this.state?.text && state?.price === this.state?.price && state?.color === this.state?.color) return;
    this.state = state;
    this.requestUpdate?.();
  }

  attached({ series, requestUpdate }: SeriesAttachedParameter<Time>) {
    this.series = series;
    this.requestUpdate = requestUpdate;
  }

  detached() {
    this.series = null;
    this.requestUpdate = null;
  }

  priceAxisViews(): readonly ISeriesPrimitiveAxisView[] {
    const st = this.state;
    const y = st && this.series ? this.series.priceToCoordinate(st.price) : null;
    if (!st || y === null) return [];
    return [
      {
        coordinate: () => y + this.offset,
        text: () => st.text,
        textColor: () => st.textColor,
        backColor: () => st.color,
        tickVisible: () => false,
      },
    ];
  }
}
