import { fetchKlines, isComposite, subscribeKlines, toLocalSec, type Candle, type Interval } from "./binance";
import type { SymbolInfo } from "./symbols";

// Ponto único de dados para o gráfico: Binance direto (tempo real) ou o servidor do Trade.

type RawCandle = Omit<Candle, "time"> & { time: number }; // segundos UTC

async function fetchFromServer(info: SymbolInfo, interval: Interval): Promise<Candle[]> {
  const res = await fetch(`/api/market?symbol=${encodeURIComponent(info.id)}&interval=${interval}`, { cache: "no-store" });
  if (res.status === 401) window.location.reload(); // sessão expirou
  if (!res.ok) throw new Error(`Dados indisponíveis (${res.status})`);
  const rows = (await res.json()) as RawCandle[];
  return rows.map((c) => ({ ...c, time: toLocalSec(c.time * 1000, interval) }));
}

/** BTCUSDT vem direto da Binance, menos 3/6/12 meses, que o servidor monta a partir do mensal. */
const direct = (info: SymbolInfo, interval: Interval) => info.id === "BTCUSDT" && !isComposite(interval);

export function fetchCandles(info: SymbolInfo, interval: Interval): Promise<Candle[]> {
  return direct(info, interval) ? fetchKlines("BTCUSDT", interval) : fetchFromServer(info, interval);
}

/** Atualizações: WebSocket para a Binance, consulta periódica para o resto. Retorna função para parar. */
export function subscribeCandles(info: SymbolInfo, interval: Interval, onCandle: (c: Candle) => void): () => void {
  if (info.live === "stream" && direct(info, interval)) return subscribeKlines(info.id, interval, onCandle);

  let stopped = false;
  const tick = async () => {
    try {
      const rows = await fetchFromServer(info, interval);
      if (!stopped) rows.slice(-3).forEach(onCandle); // últimos candles (o atual e os recém-fechados)
    } catch {
      /* tenta de novo no próximo ciclo */
    }
  };
  const id = setInterval(tick, info.pollMs ?? 60_000);
  return () => {
    stopped = true;
    clearInterval(id);
  };
}
