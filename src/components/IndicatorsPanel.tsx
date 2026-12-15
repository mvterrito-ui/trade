"use client";

import { useState, type ReactNode } from "react";
import { DEFAULT_BANDS, bandLevels, type RsiBands, type RsiSettings } from "@/lib/settings";
import { bandStyle } from "@/lib/rsiLevelBands";
import { EMAS, chartPalette, emaColor } from "@/lib/theme";
import { useTheme } from "@/lib/useTheme";
import { Icon } from "./Icons";
import { CloseButton, Eyebrow, btn, inputCls, useDismiss } from "./ui";

type Props = {
  rsi: RsiSettings;
  onChange: (rsi: RsiSettings) => void;
  onClose: () => void;
};

const parseLevel = (s: string) => {
  const v = Number(s.replace(",", "."));
  return Number.isFinite(v) && v > 0 && v < 100 ? v : null;
};
const br = (n: number) => String(n).replace(".", ",");

/** Campo numérico que só confirma ao sair (ou Enter); valor inválido volta ao anterior. */
function NumField({ label, value, ok, onCommit, width = "w-[84px]" }: { label: string; value: number; ok: (v: number) => boolean; onCommit: (v: number) => void; width?: string }) {
  return (
    <label className="flex flex-col gap-1.5 text-xs font-medium text-fg-3">
      {label}
      <input
        className={`${inputCls} ${width}`}
        inputMode="decimal"
        defaultValue={br(value)}
        key={value}
        onKeyDown={(e) => e.key === "Enter" && e.currentTarget.blur()}
        onBlur={(e) => {
          const v = Number(e.target.value.replace(",", "."));
          if (Number.isFinite(v) && ok(v)) onCommit(v);
          else e.target.value = br(value);
        }}
      />
    </label>
  );
}

function Switch({ checked, onChange, label }: { checked: boolean; onChange: (v: boolean) => void; label: string }) {
  return (
    <button
      type="button"
      role="switch"
      aria-checked={checked}
      aria-label={label}
      onClick={() => onChange(!checked)}
      className={`relative h-5 w-9 shrink-0 rounded-full transition-colors ${checked ? "bg-accent" : "bg-line-strong"}`}
    >
      <span className={`absolute left-0 top-0.5 h-4 w-4 rounded-full bg-white shadow transition-transform ${checked ? "translate-x-[18px]" : "translate-x-0.5"}`} />
    </button>
  );
}

function Section({ children }: { children: ReactNode }) {
  return <section className="rounded-xl border border-line bg-raised p-3.5">{children}</section>;
}

/** Painel "Indicadores": o que está ativo, RSI Levels e níveis do painel do RSI. */
export default function IndicatorsPanel({ rsi, onChange, onClose }: Props) {
  const ref = useDismiss(true, onClose);
  const [theme] = useTheme();
  const pal = chartPalette(theme);
  const [newLevel, setNewLevel] = useState("");

  const addLevel = () => {
    const v = parseLevel(newLevel);
    if (v === null || rsi.extra.includes(v)) return;
    onChange({ ...rsi, extra: [...rsi.extra, v].sort((a, b) => b - a) });
    setNewLevel("");
  };

  return (
    <div
      ref={ref}
      role="dialog"
      aria-label="Indicadores"
      className="glass-strong absolute left-0 top-full z-40 mt-2 flex max-h-[calc(100vh-90px)] w-[380px] flex-col overflow-hidden rounded-2xl"
    >
      <div className="flex h-12 shrink-0 items-center justify-between border-b border-line pl-4 pr-2.5">
        <h2 className="text-sm font-semibold text-fg">Indicadores</h2>
        <CloseButton onClick={onClose} />
      </div>

      <div className="flex flex-col gap-3 overflow-y-auto p-3.5">
        <div>
          <Eyebrow className="mb-2">No gráfico</Eyebrow>
          <ul className="flex flex-wrap gap-1.5">
            {EMAS.map((e) => (
              <li key={e.period} className="inline-flex h-7 items-center gap-1.5 rounded-md border border-line px-2 text-xs font-medium text-fg-2">
                <span className="h-2 w-2 rounded-full" style={{ background: emaColor(e, theme) }} /> EMA {e.period}
              </li>
            ))}
            <li className="inline-flex h-7 items-center gap-1.5 rounded-md border border-line px-2 text-xs font-medium text-fg-2">
              <span className="h-2 w-2 rounded-full bg-fg-3" /> Volume
            </li>
            <li className="inline-flex h-7 items-center gap-1.5 rounded-md border border-line px-2 text-xs font-medium text-fg-2">
              <span className="h-2 w-2 rounded-full" style={{ background: pal.rsi }} /> RSI 14 + MA 14
            </li>
          </ul>
        </div>

        <RsiLevelsSection bands={rsi.bands} theme={theme} onChange={(bands) => onChange({ ...rsi, bands })} />

        <Section>
          <Eyebrow className="mb-3">Linhas do painel do RSI</Eyebrow>
          <div className="mb-3 flex gap-3">
            <NumField label="Sobrecompra" value={rsi.overbought} ok={(v) => v > rsi.oversold && v < 100} onCommit={(v) => onChange({ ...rsi, overbought: v })} />
            <NumField label="Sobrevenda" value={rsi.oversold} ok={(v) => v > 0 && v < rsi.overbought} onCommit={(v) => onChange({ ...rsi, oversold: v })} />
          </div>

          <p className="mb-1.5 text-xs font-medium text-fg-3">Níveis extras</p>
          <ul className="mb-2.5 flex min-h-7 flex-wrap gap-1.5">
            {rsi.extra.length === 0 && <li className="self-center text-xs text-fg-4">Nenhum</li>}
            {rsi.extra.map((lv) => (
              <li key={lv} className="inline-flex h-7 items-center gap-1 rounded-md border border-line bg-raised pl-2 pr-0.5 text-xs font-medium tabular-nums text-fg">
                {br(lv)}
                <button
                  type="button"
                  aria-label={`Remover nível ${br(lv)}`}
                  onClick={() => onChange({ ...rsi, extra: rsi.extra.filter((x) => x !== lv) })}
                  className="flex h-6 w-6 items-center justify-center rounded text-fg-3 hover:bg-hover hover:text-down"
                >
                  <Icon.close size={13} />
                </button>
              </li>
            ))}
          </ul>
          <form
            className="mb-3 flex gap-2"
            onSubmit={(e) => {
              e.preventDefault();
              addLevel();
            }}
          >
            <label className="sr-only" htmlFor="rsi-new-level">Novo nível</label>
            <input id="rsi-new-level" className={`${inputCls} w-[84px]`} inputMode="decimal" placeholder="80" value={newLevel} onChange={(e) => setNewLevel(e.target.value)} />
            <button type="submit" className={btn.secondary}>
              <Icon.plus size={15} /> Adicionar
            </button>
          </form>
          <div className="flex flex-wrap items-center gap-1.5">
            {[
              [80, 20],
              [60, 40],
            ].map(([a, b]) => (
              <button
                key={a}
                type="button"
                onClick={() => onChange({ ...rsi, extra: [...new Set([...rsi.extra, a, b])].sort((x, y) => y - x) })}
                className={btn.small}
              >
                <Icon.plus size={12} /> {a} / {b}
              </button>
            ))}
            <button type="button" onClick={() => onChange({ ...rsi, overbought: 70, oversold: 30, extra: [] })} className="ml-auto text-xs font-medium text-fg-3 hover:text-fg">
              Restaurar padrão
            </button>
          </div>
        </Section>

        <p className="px-1 text-[11px] text-fg-4">Salvo no seu usuário. Vale para todos os gráficos.</p>
      </div>
    </div>
  );
}

/** RSI Levels: faixas no gráfico de preço onde o RSI entraria em sobrecompra/sobrevenda. */
function RsiLevelsSection({ bands, theme, onChange }: { bands: RsiBands; theme: "dark" | "light"; onChange: (b: RsiBands) => void }) {
  const { upper, lower } = bandLevels(bands);
  const style = bandStyle(bands.palette, theme, upper.length);
  return (
    <Section>
      <div className="mb-1.5 flex items-center justify-between">
        <Eyebrow>RSI Levels no preço</Eyebrow>
        <Switch checked={bands.show} onChange={(show) => onChange({ ...bands, show })} label="Mostrar RSI Levels" />
      </div>
      <p className="mb-3 text-xs leading-relaxed text-fg-3">
        Cada linha mostra, candle a candle, o preço em que o RSI 14 entraria naquele nível. Acima, sobrecompra; abaixo, sobrevenda.
      </p>
      <div className={`flex flex-col gap-3 transition-opacity ${bands.show ? "" : "pointer-events-none opacity-45"}`}>
        <div className="flex gap-3">
          <NumField label="Começa em" value={bands.start} ok={(v) => v >= 51 && v <= 95} onCommit={(start) => onChange({ ...bands, start })} width="w-[76px]" />
          <NumField label="Passo" value={bands.step} ok={(v) => v >= 0.5 && v <= 20} onCommit={(step) => onChange({ ...bands, step })} width="w-[76px]" />
          <NumField label="Linhas" value={bands.count} ok={(v) => v >= 1 && v <= 10} onCommit={(v) => onChange({ ...bands, count: Math.round(v) })} width="w-[76px]" />
        </div>

        <div>
          <p className="mb-1.5 text-xs font-medium text-fg-3">Cores</p>
          <div role="radiogroup" aria-label="Cores do RSI Levels" className="grid grid-cols-2 gap-1 rounded-lg border border-line p-1">
            {(
              [
                ["duo", "Vermelho e verde"],
                ["classic", "Clássico"],
              ] as const
            ).map(([id, label]) => {
              const s = bandStyle(id, theme, 5);
              const on = bands.palette === id;
              return (
                <button
                  key={id}
                  type="button"
                  role="radio"
                  aria-checked={on}
                  onClick={() => onChange({ ...bands, palette: id })}
                  className={`flex h-8 items-center justify-center gap-2 rounded-md text-xs font-medium transition-colors ${on ? "bg-active text-fg" : "text-fg-3 hover:bg-hover hover:text-fg"}`}
                >
                  <span className="flex">
                    {[...s.up.slice(0, 3), ...s.down.slice(1, 3)].map((c, k) => (
                      <span key={k} className="-ml-0.5 h-2.5 w-2.5 rounded-full ring-2 ring-[var(--glass-strong)] first:ml-0" style={{ background: c }} />
                    ))}
                  </span>
                  {label}
                </button>
              );
            })}
          </div>
        </div>

        <div className="flex flex-wrap gap-1 text-[11px] font-medium tabular-nums">
          {upper.map((l, k) => (
            <span key={l} className="inline-flex h-6 items-center gap-1 rounded-md border border-line px-1.5 text-fg-2">
              <span className="h-1.5 w-1.5 rounded-full" style={{ background: style.up[k] }} />
              {br(l)}
              <span className="text-fg-4">/</span>
              <span className="h-1.5 w-1.5 rounded-full" style={{ background: style.down[k] }} />
              {br(lower[k])}
            </span>
          ))}
        </div>
        <button type="button" onClick={() => onChange({ ...DEFAULT_BANDS, show: bands.show })} className="self-start text-xs font-medium text-fg-3 hover:text-fg">
          Restaurar padrão (70 a 85, de 2,5 em 2,5)
        </button>
      </div>
    </Section>
  );
}
