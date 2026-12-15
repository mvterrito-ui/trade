import type { Interval } from "@/lib/binance";
import "server-only";
import { isSymbolId, SYMBOLS, type SymbolId } from "@/lib/symbols";
import { binanceKlines, binanceTicker, bitstampCandles, btcOverNasdaq, cryptoMetric, nasdaqFutures } from "./sources";
import { pointsToCandles, type RawCandle } from "./types";
import { globalM2 } from "./m2";

export function candlesFor(symbol: SymbolId, interval: Interval): Promise<RawCandle[]> {
  switch (symbol) {
    case "BTCUSDT":
      return binanceKlines("BTCUSDT", interval);
    case "BTCUSD":
      return bitstampCandles(interval);
    case "NQ1!":
      return nasdaqFutures(interval);
    case "BTC/NQ":
      return btcOverNasdaq(interval);
    case "BTC.D":
    case "USDT.D":
    case "TOTAL":
      return cryptoMetric(symbol, interval);
    case "BTC/M2":
      // na lista e nas cotações: o M2 total (US$ trilhões), mês a mês
      return globalM2().then((m) => pointsToCandles(m.map((p) => ({ time: p.time, value: p.total * 1e12 })), "1M"));
  }
}

export function parseRequest(symbolRaw: string | null, interval: string | null): { symbol: SymbolId; interval: Interval } | null {
  const symbol = (symbolRaw ?? "").toUpperCase();
  if (!isSymbolId(symbol) || !interval) return null;
  if (!(SYMBOLS[symbol].intervals as readonly string[]).includes(interval)) return null;
  return { symbol, interval: interval as Interval };
}

export type Quote = { symbol: SymbolId; price: number | null; changePct: number | null };

/** Cotação atual e variação do dia (em relação ao fechamento do dia anterior). */
export async function quoteFor(symbol: SymbolId): Promise<Quote> {
  try {
    if (symbol === "BTCUSDT") {
      const t = await binanceTicker("BTCUSDT");
      return { symbol, price: t.price, changePct: t.changePct };
    }
    if (symbol === "BTC/M2") {
      const m = await candlesFor(symbol, "1M");
      const lastC = m[m.length - 1];
      const prev = m[m.length - 2];
      if (!lastC) return { symbol, price: null, changePct: null };
      return { symbol, price: lastC.close, changePct: prev ? ((lastC.close - prev.close) / prev.close) * 100 : null };
    }
    if (symbol === "NQ1!") {
      // Futuros: variação contra o fechamento do pregão anterior.
      const daily = await candlesFor(symbol, "1d");
      const lastC = daily[daily.length - 1];
      const prev = daily[daily.length - 2];
      if (!lastC) return { symbol, price: null, changePct: null };
      return { symbol, price: lastC.close, changePct: prev ? ((lastC.close - prev.close) / prev.close) * 100 : null };
    }
    // Cripto (24h): último valor da hora contra o de 24 horas antes.
    const hourly = await candlesFor(symbol, "1h");
    const lastC = hourly[hourly.length - 1];
    if (!lastC) return { symbol, price: null, changePct: null };
    const ref = [...hourly].reverse().find((c) => c.time <= lastC.time - 86400);
    return { symbol, price: lastC.close, changePct: ref ? ((lastC.close - ref.close) / ref.close) * 100 : null };
  } catch {
    return { symbol, price: null, changePct: null };
  }
}
