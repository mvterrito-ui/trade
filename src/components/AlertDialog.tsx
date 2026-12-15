"use client";

import { useState } from "react";
import { describeAlert, EMA_PERIODS, type AlertInput, type Condition, type Direction, type Frequency } from "@/lib/alerts";
import { INTERVAL_NAME, type Interval } from "@/lib/binance";
import { SYMBOLS, type SymbolId } from "@/lib/symbols";
import { Icon } from "./Icons";
import { CloseButton, btn, inputCls } from "./ui";

type Template = "price-value" | "price-ema" | "ema-ema" | "rsi-level" | "rsi-ma";

const TEMPLATES: { id: Template; label: string }[] = [
  { id: "price-value", label: "Preço chega a um valor" },
  { id: "rsi-level", label: "RSI chega a um nível" },
  { id: "ema-ema", label: "EMA cruza outra EMA" },
  { id: "price-ema", label: "Preço cruza uma EMA" },
  { id: "rsi-ma", label: "RSI cruza a média do RSI" },
];

type Props = {
  symbol: SymbolId;
  interval: Interval;
  price: number | null;
  onClose: () => void;
  onCreated: () => void;
};


export default function AlertDialog({ symbol, interval: initialInterval, price, onClose, onCreated }: Props) {
  const info = SYMBOLS[symbol];
  const [template, setTemplate] = useState<Template>("price-value");
  const [interval, setIv] = useState<Interval>(initialInterval);
  const [emaA, setEmaA] = useState(12);
  const [emaB, setEmaB] = useState(26);
  const [value, setValue] = useState(price != null ? String(+price.toPrecision(6)) : "");
  const [level, setLevel] = useState("70");
  const [direction, setDirection] = useState<Direction>("up");
  const [frequency, setFrequency] = useState<Frequency>("every");
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  // Aceita "46.750,50" (formato brasileiro) e "46750.5".
  const num = (s: string) => (s.includes(",") ? Number(s.replace(/\./g, "").replace(",", ".")) : Number(s));
  const condition: Condition = (() => {
    switch (template) {
      case "price-value":
        return { a: { kind: "price" }, b: { kind: "value", value: num(value) }, direction };
      case "price-ema":
        return { a: { kind: "price" }, b: { kind: "ema", period: emaB }, direction };
      case "ema-ema":
        return { a: { kind: "ema", period: emaA }, b: { kind: "ema", period: emaB }, direction };
      case "rsi-level":
        return { a: { kind: "rsi" }, b: { kind: "value", value: num(level) }, direction };
      case "rsi-ma":
        return { a: { kind: "rsi" }, b: { kind: "rsiMa" }, direction };
    }
  })();
  const input: AlertInput = { symbol, interval, condition, frequency };

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    setBusy(true);
    setError(null);
    const res = await fetch("/api/alerts", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(input),
    }).catch(() => null);
    setBusy(false);
    if (res?.ok) {
      onCreated();
      onClose();
      return;
    }
    const body = await res?.json().catch(() => null);
    setError(body?.error ?? "Não foi possível criar o alerta.");
  }

  const label = "flex flex-col gap-1.5 text-xs font-medium text-fg-3";
  const selectCls = `${inputCls} cursor-pointer pr-8`;

  const emaSelect = (val: number, set: (n: number) => void, text: string) => (
    <label className={label}>
      {text}
      <select className={selectCls} value={val} onChange={(e) => set(Number(e.target.value))}>
        {EMA_PERIODS.map((p) => (
          <option key={p} value={p}>
            EMA {p}
          </option>
        ))}
      </select>
    </label>
  );

  /** Grupo de opções lado a lado (direção, frequência). */
  const segmented = <T extends string>(name: string, value: T, options: readonly (readonly [T, string])[], set: (v: T) => void) => (
    <div role="radiogroup" aria-label={name} className="grid auto-cols-fr grid-flow-col gap-1 rounded-lg border border-line bg-raised p-1">
      {options.map(([v, l]) => (
        <button
          key={v}
          type="button"
          role="radio"
          aria-checked={value === v}
          onClick={() => set(v)}
          className={`h-7 rounded-md px-2.5 text-xs font-medium transition-colors ${value === v ? "bg-accent text-white shadow-sm" : "text-fg-2 hover:bg-hover hover:text-fg"}`}
        >
          {l}
        </button>
      ))}
    </div>
  );

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/40 p-4 backdrop-blur-[2px]"
      onMouseDown={(e) => e.target === e.currentTarget && onClose()}
      onKeyDown={(e) => e.key === "Escape" && onClose()}
    >
      <form role="dialog" aria-modal="true" aria-label="Criar alerta" onSubmit={submit} className="glass-strong flex w-full max-w-[440px] flex-col rounded-2xl text-[13px] text-fg-2">
        <div className="flex h-14 items-center justify-between border-b border-line pl-5 pr-3">
          <div className="flex items-center gap-2.5">
            <span className="flex h-8 w-8 items-center justify-center rounded-lg bg-accent-soft text-accent">
              <Icon.bell size={17} />
            </span>
            <div>
              <h2 className="text-sm font-semibold text-fg">Criar alerta</h2>
              <p className="text-[11.5px] text-fg-3">{info.name}</p>
            </div>
          </div>
          <CloseButton onClick={onClose} />
        </div>

        <div className="flex flex-col gap-4 p-5">
          <label className={label}>
            Condição
            <select className={selectCls} value={template} onChange={(e) => setTemplate(e.target.value as Template)} autoFocus>
              {TEMPLATES.map((t) => (
                <option key={t.id} value={t.id}>
                  {t.label}
                </option>
              ))}
            </select>
          </label>

          {template !== "rsi-ma" && (
            <div className="grid grid-cols-2 gap-3">
              {template === "ema-ema" && emaSelect(emaA, setEmaA, "EMA")}
              {(template === "ema-ema" || template === "price-ema") && emaSelect(emaB, setEmaB, template === "ema-ema" ? "Cruza a" : "EMA")}
              {template === "price-value" && (
                <label className={`${label} col-span-2`}>
                  Valor {info.suffix ? `(${info.suffix})` : ""}
                  <input className={inputCls} inputMode="decimal" value={value} onChange={(e) => setValue(e.target.value)} required />
                </label>
              )}
              {template === "rsi-level" && (
                <label className={`${label} col-span-2`}>
                  Nível do RSI (0 a 100)
                  <input className={inputCls} inputMode="decimal" value={level} onChange={(e) => setLevel(e.target.value)} required />
                </label>
              )}
            </div>
          )}

          <div className="flex flex-col gap-1.5">
            <span className="text-xs font-medium text-fg-3">Direção</span>
            {segmented("Direção", direction, [["up", "Para cima"], ["down", "Para baixo"], ["any", "Qualquer"]] as const, setDirection)}
          </div>

          <div className="grid grid-cols-2 gap-3">
            <label className={label}>
              Tempo gráfico
              <select className={selectCls} value={interval} onChange={(e) => setIv(e.target.value as Interval)}>
                {info.intervals.map((iv) => (
                  <option key={iv} value={iv}>
                    {INTERVAL_NAME[iv]}
                  </option>
                ))}
              </select>
            </label>
            <div className="flex flex-col gap-1.5">
              <span className="text-xs font-medium text-fg-3">Disparar</span>
              {segmented("Disparar", frequency, [["every", "Toda vez"], ["once", "Uma vez"]] as const, setFrequency)}
            </div>
          </div>

          <div className="flex gap-2.5 rounded-xl border border-line bg-raised p-3">
            <Icon.clock size={16} className="mt-0.5 shrink-0 text-fg-3" />
            <div>
              <p className="font-medium text-fg">{describeAlert(input)}</p>
              <p className="mt-0.5 text-[11.5px] text-fg-3">Verificado no fechamento de cada candle de {INTERVAL_NAME[interval]}. Aviso por e-mail e na tela.</p>
            </div>
          </div>

          {error && (
            <p role="alert" className="flex items-center gap-2 text-down">
              <Icon.warning size={15} /> {error}
            </p>
          )}
        </div>

        <div className="flex justify-end gap-2 border-t border-line px-5 py-3.5">
          <button type="button" onClick={onClose} className={btn.ghost}>
            Cancelar
          </button>
          <button type="submit" disabled={busy} className={btn.primary}>
            {busy ? "Criando" : "Criar alerta"}
          </button>
        </div>
      </form>
    </div>
  );
}
