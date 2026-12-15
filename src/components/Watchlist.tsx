"use client";

import { useEffect, useState } from "react";
import { SYMBOL_IDS, SYMBOLS, formatValue, type SymbolId } from "@/lib/symbols";

type Quote = { symbol: SymbolId; price: number | null; changePct: number | null };

type Props = {
  active: SymbolId;
  livePrice: number | null; // preço em tempo real do ativo aberto no gráfico
  onPick: (s: SymbolId) => void;
};

/** Lista de observação: cotação e variação do dia, atualizadas a cada 30 s. */
export default function Watchlist({ active, livePrice, onPick }: Props) {
  const [quotes, setQuotes] = useState<Partial<Record<SymbolId, Quote>>>({});

  useEffect(() => {
    let alive = true;
    const load = () =>
      fetch("/api/quotes", { cache: "no-store" })
        .then((r) => (r.ok ? (r.json() as Promise<Quote[]>) : []))
        .then((qs) => alive && setQuotes(Object.fromEntries(qs.map((q) => [q.symbol, q]))))
        .catch(() => {});
    load();
    const id = setInterval(load, 30_000);
    return () => {
      alive = false;
      clearInterval(id);
    };
  }, []);

  return (
    <ul className="px-1.5 pb-1.5">
      {SYMBOL_IDS.map((id) => {
        const info = SYMBOLS[id];
        const q = quotes[id];
        const isActive = id === active;
        const price = isActive && livePrice != null ? livePrice : q?.price;
        const chg = q?.changePct;
        return (
          <li key={id}>
            <button
              type="button"
              onClick={() => onPick(id)}
              aria-current={isActive}
              className={`group flex w-full items-center justify-between gap-3 rounded-lg px-2.5 py-2 text-left transition-colors ${isActive ? "bg-active" : "hover:bg-hover"}`}
            >
              <span className="flex min-w-0 flex-col">
                <span className={`text-[13px] font-semibold ${isActive ? "text-accent" : "text-fg"}`}>{id}</span>
                <span className="truncate text-[11.5px] text-fg-3">{info.name}</span>
              </span>
              <span className="flex shrink-0 flex-col items-end tabular-nums">
                <span className="text-[13px] font-medium text-fg">{price != null ? formatValue(price, info) : <span className="inline-block h-3 w-14 animate-pulse rounded bg-hover" />}</span>
                {chg != null && (
                  <span className={`text-[11.5px] font-medium ${chg >= 0 ? "text-up" : "text-down"}`}>
                    {chg >= 0 ? "+" : "−"}
                    {Math.abs(chg).toFixed(2).replace(".", ",")}%
                  </span>
                )}
              </span>
            </button>
          </li>
        );
      })}
    </ul>
  );
}
