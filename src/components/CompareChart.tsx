"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import {
  ColorType,
  CrosshairMode,
  LineSeries,
  PriceScaleMode,
  createChart,
  type IChartApi,
  type ISeriesApi,
  type UTCTimestamp,
} from "lightweight-charts";
import { INTERVAL_LABEL, type Interval } from "@/lib/binance";
import { compact, type SymbolInfo } from "@/lib/symbols";
import { chartPalette, type Theme } from "@/lib/theme";
import { Icon } from "./Icons";

// Bitcoin x M2 global (sem China), em dois modos:
//  - "Linha do M2 em US$" (padrão): o M2, adiantado ~70 dias, é ajustado ao preço do BTC num período em que
//    os dois andaram juntos; a distância é BTC ÷ linha − 1 (ex.: "BTC 79% abaixo da linha do M2").
//  - "Base 100": as duas linhas valem 100 no primeiro candle visível (desempenho relativo).

type M2Point = { time: number; total: number; us: number; eu: number; jp: number; uk: number };
type Payload = { btc: { time: number; close: number }[]; m2: M2Point[] };

const BTC_COLOR = "#f7931a";
const M2 = { dark: "#5eead4", light: "#0d9488" };
const LEADS = [0, 70, 90, 120]; // M2 adiantado em dias (efeito costuma aparecer ~2 a 3 meses depois)
const LEAD_KEY = "trade:m2lead";
const DAY = 86400;

const fmtDate = (t: number, iv: Interval) =>
  new Date(t * 1000).toLocaleDateString("pt-BR", iv === "1M" ? { month: "short", year: "numeric", timeZone: "UTC" } : { day: "2-digit", month: "2-digit", year: "numeric", timeZone: "UTC" });
const money = (n: number) => n.toLocaleString("pt-BR", { maximumFractionDigits: 0 });

/** M2 (mensal) levado para os tempos do gráfico, por interpolação linear; `lead` adianta o M2 em segundos. */
function m2OnTimes(m2: M2Point[], times: number[], lead: number): (number | null)[] {
  let j = 0;
  return times.map((t) => {
    const x = t - lead;
    if (!m2.length || x < m2[0].time || x > m2[m2.length - 1].time) return null;
    while (j + 1 < m2.length && m2[j + 1].time <= x) j++;
    while (j > 0 && m2[j].time > x) j--;
    const a = m2[j];
    const b = m2[j + 1];
    if (!b || a.time === x) return a.total;
    return a.total + ((b.total - a.total) * (x - a.time)) / (b.time - a.time);
  });
}

type View = { times: number[]; btc: (number | null)[]; m2: (number | null)[] };

/** Tempos do Bitcoin + (se o M2 estiver adiantado) períodos futuros até onde o M2 alcança. */
function buildView(data: Payload, leadDays: number, interval: Interval): View {
  const leadSec = leadDays * DAY;
  const times = data.btc.map((c) => c.time);
  const lastM2 = data.m2[data.m2.length - 1]?.time ?? 0;
  if (leadSec > 0 && times.length) {
    const step = interval === "1d" ? DAY : interval === "1w" ? 7 * DAY : 30 * DAY;
    for (let t = times[times.length - 1] + step; t <= lastM2 + leadSec; t += step) times.push(t);
  }
  return { times, btc: times.map((_, i) => data.btc[i]?.close ?? null), m2: m2OnTimes(data.m2, times, leadSec) };
}
type Readout = { i: number; base: number };

type Mode = "fit" | "base100";
const MODE_KEY = "trade:m2mode";
const CAL_KEY = "trade:m2cal";
// Período em que as duas linhas "andaram juntas": é nele que a linha do M2 é ajustada ao preço do BTC.
const CALS = {
  "2023": { label: "2023 a out/2025", from: Date.UTC(2023, 0, 1) / 1000, to: Date.UTC(2025, 9, 1) / 1000 },
  "2020": { label: "2020 a out/2025", from: Date.UTC(2020, 0, 1) / 1000, to: Date.UTC(2025, 9, 1) / 1000 },
  all: { label: "Todo o histórico", from: 0, to: Infinity },
} as const;
type Cal = keyof typeof CALS;

/**
 * "M2 escalado ao BTC": regressão em escala log, ln(BTC) = a + b·ln(M2), no período de calibração.
 * A linha do M2 vira um preço em US$ (o "valor justo" do BTC segundo o M2).
 */
function fitLine(v: View, cal: Cal): { line: (number | null)[]; b: number } | null {
  const { from, to } = CALS[cal];
  let n = 0, sx = 0, sy = 0, sxx = 0, sxy = 0;
  v.times.forEach((t, i) => {
    const y = v.btc[i];
    const x = v.m2[i];
    if (y == null || x == null || t < from || t > to) return;
    const lx = Math.log(x);
    const ly = Math.log(y);
    n++; sx += lx; sy += ly; sxx += lx * lx; sxy += lx * ly;
  });
  if (n < 10) return null;
  const b = (n * sxy - sx * sy) / (n * sxx - sx * sx);
  const a = (sy - b * sx) / n;
  return { line: v.m2.map((x) => (x == null ? null : Math.exp(a + b * Math.log(x)))), b };
}

const readStore = <T extends string>(key: string, ok: readonly T[], fallback: T): T => {
  const v = localStorage.getItem(key) as T | null;
  return v && ok.includes(v) ? v : fallback;
};

export default function CompareChart({ info, interval, theme, onPrice }: { info: SymbolInfo; interval: Interval; theme: Theme; onPrice?: (p: number) => void }) {
  const box = useRef<HTMLDivElement>(null);
  const [data, setData] = useState<Payload | null>(null);
  const [status, setStatus] = useState<"loading" | "live" | "error">("loading");
  const [lead, setLead] = useState<number>(() => {
    const raw = localStorage.getItem(LEAD_KEY);
    const v = Number(raw);
    return raw !== null && LEADS.includes(v) ? v : 70;
  });
  const [mode, setMode] = useState<Mode>(() => readStore(MODE_KEY, ["fit", "base100"] as const, "fit"));
  const [cal, setCal] = useState<Cal>(() => readStore(CAL_KEY, ["2023", "2020", "all"] as const, "2023"));
  const [read, setRead] = useState<Readout | null>(null);
  const onPriceRef = useRef(onPrice);
  useEffect(() => {
    onPriceRef.current = onPrice;
  }, [onPrice]);
  // dados: Bitcoin + M2 (o M2 muda uma vez por mês; o Bitcoin é recarregado a cada 5 min)
  useEffect(() => {
    let alive = true;
    const load = () =>
      fetch(`/api/compare?interval=${interval}`, { cache: "no-store" })
        .then(async (r) => {
          if (r.status === 401) window.location.reload();
          if (!r.ok) throw new Error(String(r.status));
          const d = (await r.json()) as Payload;
          if (!alive) return;
          setData(d);
          setStatus("live");
          const last = d.btc[d.btc.length - 1];
          if (last) onPriceRef.current?.(last.close);
        })
        .catch(() => alive && setStatus("error"));
    load(); // ao trocar de tempo o componente é recriado (key), então começa em "carregando"
    const id = setInterval(load, info.pollMs ?? 300_000);
    return () => {
      alive = false;
      clearInterval(id);
    };
  }, [interval, info.pollMs]);

  useEffect(() => {
    localStorage.setItem(LEAD_KEY, String(lead));
    localStorage.setItem(MODE_KEY, mode);
    localStorage.setItem(CAL_KEY, cal);
  }, [lead, mode, cal]);

  const view = useMemo(() => (data?.btc.length ? buildView(data, lead, interval) : null), [data, lead, interval]);
  const fit = useMemo(() => (view ? fitLine(view, cal) : null), [view, cal]);
  const useFit = mode === "fit" && fit !== null;

  // gráfico
  useEffect(() => {
    const el = box.current;
    if (!el || !view) return;
    const pal = chartPalette(theme);
    const chart: IChartApi = createChart(el, {
      autoSize: true,
      layout: {
        background: { type: ColorType.Solid, color: pal.bg },
        textColor: pal.text,
        fontFamily: "Inter, system-ui, sans-serif",
        fontSize: 11,
        attributionLogo: true, // exigido pela licença da Lightweight Charts
      },
      grid: { vertLines: { color: pal.grid }, horzLines: { color: pal.grid } },
      crosshair: {
        mode: CrosshairMode.Normal,
        vertLine: { color: pal.crosshair, labelBackgroundColor: theme === "light" ? "#334155" : "#2a2b30" },
        horzLine: { color: pal.crosshair, labelBackgroundColor: theme === "light" ? "#334155" : "#2a2b30" },
      },
      rightPriceScale: { borderColor: pal.border, mode: useFit ? PriceScaleMode.Normal : PriceScaleMode.IndexedTo100, scaleMargins: { top: 0.16, bottom: 0.08 } },
      timeScale: { borderColor: pal.border, timeVisible: false, rightOffset: 6 },
      localization: { locale: "pt-BR" },
    });

    const { times, btc } = view;
    // linha do M2: em US$ (ajustada ao BTC) ou o M2 bruto (o eixo em base 100 normaliza)
    const m2 = useFit ? fit.line : view.m2;

    const fmt = {
      type: "custom" as const,
      minMove: 0.01,
      formatter: (p: number) => (useFit ? (p >= 1000 ? `${(p / 1000).toLocaleString("pt-BR", { maximumFractionDigits: 1 })}K` : p.toFixed(0)) : p.toLocaleString("pt-BR", { maximumFractionDigits: 0 })),
    };
    const btcSeries: ISeriesApi<"Line"> = chart.addSeries(LineSeries, { color: BTC_COLOR, lineWidth: 2, priceLineVisible: false, priceFormat: fmt, title: "BTC" });
    const m2Series: ISeriesApi<"Line"> = chart.addSeries(LineSeries, { color: M2[theme], lineWidth: 2, priceLineVisible: false, priceFormat: fmt, title: useFit ? "Linha do M2" : "M2" });
    const pts = (vals: (number | null)[]) =>
      times.flatMap((t, i) => (vals[i] == null ? [] : [{ time: t as UTCTimestamp, value: vals[i] as number }]));
    btcSeries.setData(pts(btc));
    m2Series.setData(pts(m2));

    // visão inicial: últimos ~4 anos no diário; tudo no semanal e mensal
    const n = times.length;
    if (interval === "1d") chart.timeScale().setVisibleLogicalRange({ from: Math.max(0, n - 1460), to: n + 6 });
    else chart.timeScale().fitContent();

    // base 100 = primeiro ponto visível em que as duas linhas existem
    const firstBoth = (from: number) => {
      for (let i = Math.max(0, Math.ceil(from)); i < n; i++) if (btc[i] != null && m2[i] != null) return i;
      return -1;
    };
    const lastBoth = () => {
      for (let i = n - 1; i >= 0; i--) if (btc[i] != null && m2[i] != null) return i;
      return -1;
    };
    let hoverI: number | null = null;
    const refresh = () => {
      const r = chart.timeScale().getVisibleLogicalRange();
      const base = firstBoth(r?.from ?? 0);
      const i = hoverI ?? lastBoth();
      setRead(base >= 0 && i >= 0 ? { i, base } : null);
    };
    chart.timeScale().subscribeVisibleLogicalRangeChange(refresh);
    chart.subscribeCrosshairMove((p) => {
      const i = p.logical !== undefined ? Math.round(p.logical) : null;
      hoverI = i !== null && i >= 0 && i < n && btc[i] != null && m2[i] != null ? i : null;
      refresh();
    });
    const first = requestAnimationFrame(refresh);

    return () => {
      cancelAnimationFrame(first);
      chart.remove();
    };
  }, [view, fit, useFit, theme, interval]);

  const v = view;
  const r = read && v ? read : null;
  const lineAt = (i: number) => (useFit ? fit.line[i] : v?.m2[i] ?? null);
  let info2: { btcIdx: number; m2Idx: number; dist: number; date: string; baseDate: string; btcPrice: number; m2Abs: number; lineUsd: number | null } | null = null;
  if (r && v && v.btc[r.i] != null && lineAt(r.i) != null && v.btc[r.base] != null && lineAt(r.base) != null) {
    const btcIdx = ((v.btc[r.i] as number) / (v.btc[r.base] as number)) * 100;
    const m2Idx = ((v.m2[r.i] as number) / (v.m2[r.base] as number)) * 100;
    const lineUsd = useFit ? (fit.line[r.i] as number) : null;
    info2 = {
      btcIdx,
      m2Idx,
      // linha em US$: distância direta; base 100: desempenho relativo desde o 1º candle visível
      dist: lineUsd ? ((v.btc[r.i] as number) / lineUsd - 1) * 100 : (btcIdx / m2Idx - 1) * 100,
      date: fmtDate(v.times[r.i], interval),
      baseDate: fmtDate(v.times[r.base], interval),
      btcPrice: v.btc[r.i] as number,
      m2Abs: v.m2[r.i] as number,
      lineUsd,
    };
  }
  const m2Color = M2[theme];

  return (
    <div className="relative h-full w-full">
      <div ref={box} className="absolute inset-0" />

      <div className="legend-halo pointer-events-none absolute left-3 top-2.5 z-10 flex flex-col gap-1.5 text-xs tabular-nums">
        <div className="flex flex-wrap items-center gap-x-3 gap-y-1">
          <span className="text-[13px] font-semibold text-fg">
            {info.title} <span className="font-normal text-fg-3">· {INTERVAL_LABEL[interval]} · base 100</span>
          </span>
          {status === "loading" && <span className="text-fg-3">carregando</span>}
          {status === "error" && (
            <span className="inline-flex items-center gap-1 text-down">
              <Icon.warning size={13} /> erro ao carregar dados
            </span>
          )}
        </div>

        {info2 && (
          <>
            <div className="flex flex-wrap items-center gap-x-4 gap-y-1">
              <span className="text-fg-3">
                <span style={{ color: BTC_COLOR }}>Bitcoin</span>{" "}
                <span className="font-medium" style={{ color: BTC_COLOR }}>
                  US$ {money(info2.btcPrice)}
                </span>
                {!info2.lineUsd && <> · {money(info2.btcIdx)}</>}
              </span>
              <span className="text-fg-3">
                <span style={{ color: m2Color }}>{info2.lineUsd ? "Linha do M2" : "M2 sem China"}{lead ? ` (+${lead} d)` : ""}</span>{" "}
                <span className="font-medium" style={{ color: m2Color }}>
                  {info2.lineUsd ? `US$ ${money(info2.lineUsd)}` : money(info2.m2Idx)}
                </span>{" "}
                · M2 US$ {compact(info2.m2Abs * 1e12)}
              </span>
            </div>
            <div className="flex flex-wrap items-center gap-2">
              <span className={`inline-flex h-6 items-center rounded-md px-2 text-[12px] font-semibold ${info2.dist >= 0 ? "bg-up/12 text-up" : "bg-down/12 text-down"}`}>
                Bitcoin {Math.abs(info2.dist).toLocaleString("pt-BR", { maximumFractionDigits: 1, minimumFractionDigits: 1 })}%{" "}
                {info2.dist >= 0 ? "acima" : "abaixo"} {info2.lineUsd ? "da linha do M2" : "do M2"}
              </span>
              <span className="text-fg-3">{info2.lineUsd ? `em ${info2.date}` : `de ${info2.baseDate} a ${info2.date}`}</span>
            </div>
          </>
        )}

        <div className="pointer-events-auto flex flex-wrap items-center gap-x-3 gap-y-1 pt-0.5">
          <Seg label="Escala" value={mode} onChange={setMode} options={[["fit", "Linha do M2 em US$"], ["base100", "Base 100"]]} />
          <Seg label="M2 adiantado" value={String(lead)} onChange={(v) => setLead(Number(v))} options={LEADS.map((d) => [String(d), d === 0 ? "não" : `${d} dias`] as const)} />
          {mode === "fit" && <Seg label="Ajuste" value={cal} onChange={setCal} options={(Object.keys(CALS) as Cal[]).map((k) => [k, CALS[k].label] as const)} />}
        </div>
      </div>

      <p className="legend-halo pointer-events-none absolute bottom-9 left-3 z-10 max-w-[560px] text-[11px] leading-snug text-fg-4">
        {mode === "fit"
          ? `Linha do M2 = M2 ajustado ao preço do BTC no período ${CALS[cal].label} (regressão em escala log${fit ? `, BTC ≈ M2^${fit.b.toFixed(1).replace(".", ",")}` : ""}). `
          : "Base 100 = primeiro candle visível (arraste ou dê zoom para mudar). "}
        M2 = EUA + zona do euro + Japão + Reino Unido (M4), em dólar, mensal. Fontes: Bitstamp, Federal Reserve, BCE, Bank of Japan e Bank of England.
      </p>
    </div>
  );
}

/** Grupo de opções compacto da legenda. */
function Seg<T extends string>({ label, value, options, onChange }: { label: string; value: T; options: readonly (readonly [T, string])[]; onChange: (v: T) => void }) {
  return (
    <span className="flex items-center gap-0.5">
      <span className="mr-1 text-fg-3">{label}</span>
      {options.map(([v, l]) => (
        <button
          key={v}
          type="button"
          aria-pressed={value === v}
          onClick={() => onChange(v)}
          className={`h-6 rounded-md px-2 text-[11px] font-medium transition-colors ${value === v ? "bg-active text-accent" : "text-fg-3 hover:bg-hover hover:text-fg"}`}
        >
          {l}
        </button>
      ))}
    </span>
  );
}
