"use client";

import { useState } from "react";
import { INTERVAL_GROUPS, INTERVAL_LABEL, INTERVAL_NAME, type Interval } from "@/lib/binance";
import { SYMBOL_IDS, SYMBOLS, type SymbolId, type SymbolInfo } from "@/lib/symbols";
import { Icon } from "./Icons";
import { useDismiss } from "./ui";

const trigger =
  "flex h-8 items-center gap-1.5 rounded-lg px-2.5 text-[13px] font-semibold text-fg transition-colors hover:bg-hover aria-expanded:bg-active aria-expanded:text-accent";

/** Tempo gráfico: botão compacto com a escolha atual e um menu em grade. */
export function IntervalPicker({ value, info, onChange }: { value: Interval; info: SymbolInfo; onChange: (iv: Interval) => void }) {
  const [open, setOpen] = useState(false);
  const ref = useDismiss(open, () => setOpen(false));
  return (
    <div ref={ref} className="relative">
      <button type="button" aria-haspopup="listbox" aria-expanded={open} onClick={() => setOpen((o) => !o)} className={`${trigger} min-w-[64px] justify-between`} title="Tempo gráfico">
        <span className="tabular-nums">{INTERVAL_LABEL[value]}</span>
        <Icon.chevronDown size={14} className={`text-fg-3 transition-transform ${open ? "rotate-180" : ""}`} />
      </button>
      {open && (
        <div role="listbox" aria-label="Tempo gráfico" className="glass-strong absolute left-0 top-full z-40 mt-2 w-[248px] rounded-xl p-2">
          {INTERVAL_GROUPS.map((g) => (
            <div key={g.label} className="px-1 py-1.5">
              <p className="mb-1.5 px-1 text-[10.5px] font-semibold uppercase tracking-[0.06em] text-fg-3">{g.label}</p>
              <div className="grid grid-cols-4 gap-1">
                {g.items.map((iv) => {
                  const ok = info.intervals.includes(iv);
                  const on = iv === value;
                  return (
                    <button
                      key={iv}
                      type="button"
                      role="option"
                      aria-selected={on}
                      disabled={!ok}
                      title={ok ? INTERVAL_NAME[iv] : `${info.id} não tem dados em ${INTERVAL_NAME[iv]}`}
                      onClick={() => {
                        onChange(iv);
                        setOpen(false);
                      }}
                      className={`h-8 rounded-md text-xs font-medium tabular-nums transition-colors disabled:text-fg-4 disabled:hover:bg-transparent ${on ? "bg-accent text-white" : "text-fg-2 hover:bg-hover hover:text-fg"}`}
                    >
                      {INTERVAL_LABEL[iv].replace(" meses", "M").replace(" mês", "M").replace(" ano", "A")}
                    </button>
                  );
                })}
              </div>
            </div>
          ))}
        </div>
      )}
    </div>
  );
}

/** Ativo: busca por nome ou código. */
export function SymbolPicker({ value, onChange }: { value: SymbolId; onChange: (s: SymbolId) => void }) {
  const [open, setOpen] = useState(false);
  const [q, setQ] = useState("");
  const close = () => {
    setOpen(false);
    setQ("");
  };
  const ref = useDismiss(open, close);
  const info = SYMBOLS[value];
  const norm = (s: string) => s.toLowerCase().normalize("NFD").replace(/[̀-ͯ]/g, "");
  const list = SYMBOL_IDS.filter((id) => !q || norm(`${id} ${SYMBOLS[id].name} ${SYMBOLS[id].source}`).includes(norm(q)));
  const pick = (id: SymbolId) => {
    onChange(id);
    close();
  };
  return (
    <div ref={ref} className="relative">
      <button type="button" aria-haspopup="dialog" aria-expanded={open} onClick={() => (open ? close() : setOpen(true))} className={trigger} title="Trocar ativo">
        <Icon.search size={15} className="text-fg-3" />
        <span>{value}</span>
        <span className="hidden font-normal text-fg-3 sm:inline">{info.source}</span>
      </button>
      {open && (
        <div role="dialog" aria-label="Escolher ativo" className="glass-strong absolute left-0 top-full z-40 mt-2 w-[340px] overflow-hidden rounded-xl">
          <div className="flex items-center gap-2 border-b border-line px-3">
            <Icon.search size={16} className="text-fg-3" />
            <input
              autoFocus
              value={q}
              onChange={(e) => setQ(e.target.value)}
              onKeyDown={(e) => e.key === "Enter" && list[0] && pick(list[0])}
              placeholder="Buscar ativo"
              aria-label="Buscar ativo"
              className="h-11 flex-1 bg-transparent text-[13px] text-fg outline-none placeholder:text-fg-4 focus-visible:outline-none"
            />
          </div>
          <ul className="max-h-[340px] overflow-y-auto p-1.5">
            {list.map((id) => (
              <li key={id}>
                <button
                  type="button"
                  onClick={() => pick(id)}
                  className={`flex w-full items-center justify-between rounded-lg px-2.5 py-2 text-left transition-colors hover:bg-hover ${id === value ? "bg-active" : ""}`}
                >
                  <span className="flex flex-col">
                    <span className="text-[13px] font-semibold text-fg">{id}</span>
                    <span className="text-[11.5px] text-fg-3">{SYMBOLS[id].name}</span>
                  </span>
                  <span className="text-[11px] text-fg-3">{SYMBOLS[id].source}</span>
                </button>
              </li>
            ))}
            {list.length === 0 && <li className="px-3 py-6 text-center text-xs text-fg-3">Nenhum ativo encontrado</li>}
          </ul>
        </div>
      )}
    </div>
  );
}
