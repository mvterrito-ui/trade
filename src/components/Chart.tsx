"use client";

import { useEffect, useRef, useState, type RefObject } from "react";
import {
  CandlestickSeries,
  ColorType,
  CrosshairMode,
  HistogramSeries,
  LineSeries,
  LineStyle,
  createChart,
  type AutoscaleInfo,
  type IChartApi,
  type IPriceLine,
  type ISeriesApi,
  type UTCTimestamp,
} from "lightweight-charts";
import { INTERVAL_LABEL, isDateInterval, type Candle, type Interval } from "@/lib/binance";
import { fetchCandles, subscribeCandles } from "@/lib/datafeed";
import { ema, rsi, rsiLevelBands, sma, toPoints } from "@/lib/indicators";
import { EMAS, chartPalette, emaColor, type ChartPalette, type Theme } from "@/lib/theme";
import { formatValue, type SymbolInfo } from "@/lib/symbols";
import { bandLevels, type RsiSettings } from "@/lib/settings";
import { DrawingController } from "@/lib/drawings/controller";
import { Icon } from "./Icons";
import { apiDrawingStore } from "@/lib/drawings/store";
import { BandPrimitive } from "@/lib/rsiBand";
import { RsiLevelBandsPrimitive, bandStyle } from "@/lib/rsiLevelBands";
import { CountdownPrimitive, currentBar, formatRemaining } from "@/lib/countdown";
import { setDrawingTheme } from "@/lib/drawings/controller";
import type { Drawing, ToolId } from "@/lib/drawings/types";

type Props = {
  info: SymbolInfo;
  interval: Interval;
  theme: Theme;
  tool: ToolId;
  magnet: boolean;
  rsiLevels: RsiSettings;
  onPrice?: (price: number) => void;
  onToolDone: () => void;
  onSelect: (d: Drawing | null) => void;
  /** Dá ao componente pai acesso a ações como apagar e mudar cor. */
  controllerRef: RefObject<DrawingController | null>;
  onOpenRsiLevels: () => void;
};

type Legend = {
  o: number; h: number; l: number; c: number; v: number;
  emas: (number | null)[];
  rsi: number | null;
  rsiMa: number | null;
};

const fmt2 = (n: number | null | undefined, d = 2) =>
  n == null ? "—" : n.toLocaleString("pt-BR", { minimumFractionDigits: d, maximumFractionDigits: d });

type SavedView = { time?: { from: number; to: number }; price?: { from: number; to: number } };
const PANES_KEY = "trade:panes";
const RSI_SCALE_KEY = "trade:rsi-scale"; // esticar/encolher o eixo do RSI (vale para todos os gráficos)

/** Texto preto ou branco, o que for mais legível sobre a cor de fundo (#rrggbb). */
function contrastText(bg: string): string {
  const n = parseInt(bg.replace("#", "").slice(0, 6), 16);
  if (Number.isNaN(n)) return "#ffffff";
  const [r, g, b] = [(n >> 16) & 255, (n >> 8) & 255, n & 255];
  return 0.299 * r + 0.587 * g + 0.114 * b > 160 ? "#0b0c0e" : "#ffffff";
}

function readJson<T>(key: string): T | null {
  try {
    const raw = localStorage.getItem(key);
    return raw ? (JSON.parse(raw) as T) : null;
  } catch {
    return null;
  }
}

type RsiHandles = { series: ISeriesApi<"Line">; band: BandPrimitive; lines: IPriceLine[]; pal: ChartPalette };

/** Desenha as linhas de nível do RSI (sobrecompra, sobrevenda, extras e 50). */
function applyRsiLevels(h: RsiHandles, levels: RsiSettings) {
  h.lines.forEach((l) => h.series.removePriceLine(l));
  h.lines = [];
  const { pal } = h;
  // 70/30: sem etiqueta no eixo (as faixas coloridas já marcam), para não encavalar com a escala
  const main = {
    color: pal.rsiLevel, lineWidth: 1 as const, lineStyle: LineStyle.Dashed,
    axisLabelVisible: false, axisLabelColor: pal.bg, axisLabelTextColor: pal.text,
  };
  h.lines.push(h.series.createPriceLine({ ...main, price: levels.overbought }));
  h.lines.push(h.series.createPriceLine({ ...main, price: levels.oversold }));
  h.lines.push(h.series.createPriceLine({ price: 50, color: pal.rsiMid, lineWidth: 1, lineStyle: LineStyle.Dotted, axisLabelVisible: false }));
  for (const p of levels.extra) {
    if (p === levels.overbought || p === levels.oversold) continue;
    h.lines.push(
      h.series.createPriceLine({
        price: p, color: pal.rsiExtra, lineWidth: 1, lineStyle: LineStyle.SparseDotted,
        axisLabelVisible: true, axisLabelColor: pal.bg, axisLabelTextColor: pal.rsiMa,
      }),
    );
  }
  h.band.setLevels(levels.overbought, levels.oversold);
}

export default function Chart({ info, interval, theme, tool, magnet, rsiLevels, onPrice, onToolDone, onSelect, controllerRef, onOpenRsiLevels }: Props) {
  const box = useRef<HTMLDivElement>(null);
  const [legend, setLegend] = useState<Legend | null>(null);
  const [status, setStatus] = useState<"loading" | "live" | "error">("loading");
  const [rsiTop, setRsiTop] = useState<number | null>(null);
  const [textEdit, setTextEdit] = useState<{ x: number; y: number; initial: string; done: (t: string | null) => void } | null>(null);
  const onPriceRef = useRef(onPrice);
  const cbRef = useRef({ onToolDone, onSelect });
  const toolRef = useRef({ tool, magnet });
  const rsiRef = useRef<RsiHandles | null>(null);
  const levelsRef = useRef(rsiLevels);
  const bandsRef = useRef<(() => void) | null>(null);
  useEffect(() => {
    onPriceRef.current = onPrice;
    cbRef.current = { onToolDone, onSelect };
  }, [onPrice, onToolDone, onSelect]);

  // Ferramenta e ímã escolhidos na barra lateral.
  useEffect(() => {
    toolRef.current = { tool, magnet };
    controllerRef.current?.setTool(tool);
  }, [tool, magnet, controllerRef]);
  useEffect(() => {
    controllerRef.current?.setMagnet(magnet);
  }, [magnet, controllerRef]);

  // Níveis do RSI escolhidos pelo usuário.
  useEffect(() => {
    levelsRef.current = rsiLevels;
    if (rsiRef.current) applyRsiLevels(rsiRef.current, rsiLevels);
    bandsRef.current?.();
  }, [rsiLevels]);

  useEffect(() => {
    const el = box.current;
    if (!el) return;

    const pal = chartPalette(theme);
    setDrawingTheme(pal.labelBg, pal.labelText);
    const chart: IChartApi = createChart(el, {
      autoSize: true,
      layout: {
        background: { type: ColorType.Solid, color: pal.bg },
        textColor: pal.text,
        fontFamily: "Inter, system-ui, sans-serif",
        fontSize: 11,
        panes: { separatorColor: pal.border, separatorHoverColor: pal.crosshair },
        attributionLogo: true, // exigido pela licença da Lightweight Charts
      },
      grid: { vertLines: { color: pal.grid }, horzLines: { color: pal.grid } },
      crosshair: {
        mode: CrosshairMode.Normal,
        vertLine: { color: pal.crosshair, labelBackgroundColor: theme === "light" ? "#334155" : "#2a2b30" },
        horzLine: { color: pal.crosshair, labelBackgroundColor: theme === "light" ? "#334155" : "#2a2b30" },
      },
      rightPriceScale: { borderColor: pal.border },
      timeScale: { borderColor: pal.border, timeVisible: !isDateInterval(interval), secondsVisible: false, rightOffset: 8 },
      localization: { locale: "pt-BR" },
    });

    // Preço, dominância e TOTAL nunca são negativos: abaixo de 0 o eixo fica sem rótulo.
    const minMove = 1 / 10 ** info.precision;
    const candles = chart.addSeries(CandlestickSeries, {
      upColor: pal.up, downColor: pal.down,
      borderUpColor: pal.up, borderDownColor: pal.down,
      wickUpColor: pal.up, wickDownColor: pal.down,
      priceFormat: { type: "custom", minMove, formatter: (p: number) => (p < -1e-9 ? "" : formatValue(Math.max(p, 0), info)) },
    });
    candles.priceScale().applyOptions({ scaleMargins: { top: 0.08, bottom: info.volume ? 0.22 : 0.08 } });

    const volume = chart.addSeries(HistogramSeries, {
      priceScaleId: "vol",
      priceFormat: { type: "volume" },
      lastValueVisible: false,
      priceLineVisible: false,
      visible: info.volume,
    });
    chart.priceScale("vol").applyOptions({ scaleMargins: { top: 0.82, bottom: 0 } });

    const emaSeries: ISeriesApi<"Line">[] = EMAS.map((e) =>
      chart.addSeries(LineSeries, {
        color: emaColor(e, theme), lineWidth: 1, priceLineVisible: false, lastValueVisible: false, crosshairMarkerVisible: false,
        priceFormat: { type: "custom", minMove, formatter: (p: number) => formatValue(p, info) },
      }),
    );

    // Painel 1: RSI 14 + média do RSI (SMA 14). A escala mostra de 20 a 80, onde o RSI passa a
    // maior parte do tempo, e só se abre até 0 ou 100 quando a linha visível chega lá.
    const rsiScale = (base: () => AutoscaleInfo | null): AutoscaleInfo => {
      const r = base()?.priceRange;
      return {
        priceRange: {
          minValue: Math.max(0, Math.min(20, r?.minValue ?? 20)),
          maxValue: Math.min(100, Math.max(80, r?.maxValue ?? 80)),
        },
      };
    };
    const rsiFormat = { type: "custom" as const, minMove: 0.01, formatter: (p: number) => (p < -1e-9 ? "" : fmt2(Math.max(p, 0))) };
    const rsiSeries = chart.addSeries(
      LineSeries,
      { color: pal.rsi, lineWidth: 1.5 as 1, priceLineVisible: false, autoscaleInfoProvider: rsiScale, priceFormat: rsiFormat },
      1,
    );
    const rsiMaSeries = chart.addSeries(
      LineSeries,
      {
        color: pal.rsiMa, lineWidth: 1, priceLineVisible: false, lastValueVisible: false,
        crosshairMarkerVisible: false, autoscaleInfoProvider: rsiScale, priceFormat: rsiFormat,
      },
      1,
    );
    rsiSeries.priceScale().applyOptions({ scaleMargins: { top: 0.06, bottom: 0.06 } });
    // Fundo próprio no painel do RSI, para separar bem do gráfico de preço.
    const band = new BandPrimitive(70, 30, { tint: pal.rsiTint, hot: pal.rsiHot, cold: pal.rsiCold, band: pal.rsiBand });
    rsiSeries.attachPrimitive(band);
    rsiRef.current = { series: rsiSeries, band, lines: [], pal };
    applyRsiLevels(rsiRef.current, levelsRef.current);
    // Altura dos painéis: a última que o usuário ajustou (padrão 3:1).
    const savedPanes = readJson<[number, number]>(PANES_KEY);
    chart.panes()[0].setStretchFactor(savedPanes?.[0] ?? 3);
    chart.panes()[1].setStretchFactor(savedPanes?.[1] ?? 1);

    let data: Candle[] = [];

    // RSI Levels: faixas no gráfico de preço onde o RSI entraria em sobrecompra/sobrevenda.
    const levelBands = new RsiLevelBandsPrimitive();
    candles.attachPrimitive(levelBands);
    let bandsKey = "";
    const refreshBands = (force = false) => {
      const b = levelsRef.current.bands;
      // o valor de cada candle depende só dos anteriores: recalcula quando nasce um candle novo
      const key = `${data.length}:${data[data.length - 2]?.close}:${JSON.stringify(b)}`;
      if (!force && key === bandsKey) return;
      bandsKey = key;
      if (!b.show) return levelBands.set({ upper: [], lower: [] }, false);
      const { upper, lower } = bandLevels(b);
      const closes = data.map((c) => c.close);
      levelBands.set({ upper: rsiLevelBands(closes, upper), lower: rsiLevelBands(closes, lower) }, true, bandStyle(b.palette, theme, upper.length));
    };
    bandsRef.current = () => refreshBands(true);

    // Relógio: quanto falta para o candle atual fechar, abaixo da etiqueta do preço.
    const countdown = new CountdownPrimitive(Math.round(11 * 1.55));
    candles.attachPrimitive(countdown);
    const tickCountdown = () => {
      const last = data[data.length - 1];
      const now = Date.now() / 1000;
      const cur = last ? currentBar(info.id, interval, now) : null;
      if (!last || !cur || cur.label !== last.time || cur.end <= now) return countdown.set(null);
      const color = last.close >= last.open ? pal.up : pal.down;
      countdown.set({ price: last.close, text: formatRemaining(cur.end - now), color, textColor: contrastText(color) });
    };
    const clock = setInterval(tickCountdown, 1000);

    // Desenhos (linhas, Fibonacci, régua...) por cima do painel de preço, salvos por ativo.
    const drawings = new DrawingController(chart, candles, el, () => data, apiDrawingStore, info.id, {
      onToolDone: () => cbRef.current.onToolDone(),
      onSelect: (d) => cbRef.current.onSelect(d),
      onEditText: (req, done) => setTextEdit({ ...req, done }),
    });
    drawings.setTool(toolRef.current.tool);
    drawings.setMagnet(toolRef.current.magnet);
    controllerRef.current = drawings;

    // Estado dos dados, recalculado a cada atualização (1000 candles é barato).
    let emaVals: (number | null)[][] = [];
    let rsiVals: (number | null)[] = [];
    let rsiMaVals: (number | null)[] = [];
    let indexByTime = new Map<number, number>();

    const recompute = () => {
      const closes = data.map((c) => c.close);
      emaVals = EMAS.map((e) => ema(closes, e.period));
      rsiVals = rsi(closes, 14);
      rsiMaVals = sma(rsiVals, 14);
      indexByTime = new Map(data.map((c, i) => [c.time, i]));
    };

    const legendAt = (i: number): Legend => {
      const c = data[i];
      return { o: c.open, h: c.high, l: c.low, c: c.close, v: c.volume, emas: emaVals.map((v) => v[i]), rsi: rsiVals[i], rsiMa: rsiMaVals[i] };
    };

    const volBar = (c: Candle) => ({
      time: c.time as UTCTimestamp, value: c.volume, color: c.close >= c.open ? pal.upVol : pal.downVol,
    });

    const setAll = () => {
      recompute();
      const times = data.map((c) => c.time);
      candles.setData(data.map((c) => ({ ...c, time: c.time as UTCTimestamp })));
      volume.setData(info.volume ? data.map(volBar) : []);
      emaSeries.forEach((s, k) => s.setData(toPoints(times, emaVals[k]) as { time: UTCTimestamp; value: number }[]));
      rsiSeries.setData(toPoints(times, rsiVals) as { time: UTCTimestamp; value: number }[]);
      rsiMaSeries.setData(toPoints(times, rsiMaVals) as { time: UTCTimestamp; value: number }[]);
      refreshBands(true);
      tickCountdown();
      if (data.length) {
        setLegend(legendAt(data.length - 1));
        onPriceRef.current?.(data[data.length - 1].close);
      }
    };

    const updateLast = (c: Candle) => {
      const last = data[data.length - 1];
      if (!last || c.time < last.time) return;
      if (c.time === last.time) data[data.length - 1] = c;
      else data.push(c);
      recompute();
      const i = data.length - 1;
      const t = c.time as UTCTimestamp;
      candles.update({ ...c, time: t });
      if (info.volume) volume.update(volBar(c));
      emaSeries.forEach((s, k) => { const v = emaVals[k][i]; if (v !== null) s.update({ time: t, value: v }); });
      if (rsiVals[i] !== null) rsiSeries.update({ time: t, value: rsiVals[i] as number });
      if (rsiMaVals[i] !== null) rsiMaSeries.update({ time: t, value: rsiMaVals[i] as number });
      refreshBands();
      tickCountdown();
      if (!hovering) setLegend(legendAt(i));
      onPriceRef.current?.(c.close);
    };

    let hovering = false;
    chart.subscribeCrosshairMove((param) => {
      const i = param.time !== undefined ? indexByTime.get(param.time as number) : undefined;
      hovering = i !== undefined;
      if (data.length) setLegend(legendAt(i ?? data.length - 1));
    });

    // ---------- posição do gráfico: volta onde o usuário deixou ----------
    const viewKey = `trade:pos:${info.id}:${interval}`;
    const placeRsiLegend = () => setRsiTop(chart.panes()[0].getHeight() + 1);

    const restoreView = () => {
      const saved = readJson<SavedView>(viewKey);
      if (saved?.time) chart.timeScale().setVisibleRange({ from: saved.time.from as UTCTimestamp, to: saved.time.to as UTCTimestamp });
      else chart.timeScale().setVisibleLogicalRange({ from: data.length - 150, to: data.length + 8 });
      if (saved?.price) {
        candles.priceScale().setAutoScale(false);
        candles.priceScale().setVisibleRange(saved.price);
      }
      const rsiSaved = readJson<{ from: number; to: number }>(RSI_SCALE_KEY);
      if (rsiSaved) {
        rsiSeries.priceScale().setAutoScale(false);
        rsiSeries.priceScale().setVisibleRange(rsiSaved);
      }
      requestAnimationFrame(placeRsiLegend);
    };

    let saveTimer: ReturnType<typeof setTimeout> | undefined;
    const saveView = () => {
      clearTimeout(saveTimer);
      saveTimer = setTimeout(() => {
        if (!data.length) return;
        const time = chart.timeScale().getVisibleRange();
        const ps = candles.priceScale();
        const view: SavedView = {
          time: time ? { from: time.from as number, to: time.to as number } : undefined,
          // escala de preço só é guardada se o usuário mexeu nela (saiu do automático)
          price: ps.options().autoScale ? undefined : (ps.getVisibleRange() ?? undefined),
        };
        localStorage.setItem(viewKey, JSON.stringify(view));
        // eixo do RSI: guarda se o usuário esticou/encolheu; duplo clique no eixo volta ao padrão
        const rs = rsiSeries.priceScale();
        const rsiRange = rs.options().autoScale ? null : rs.getVisibleRange();
        if (rsiRange) localStorage.setItem(RSI_SCALE_KEY, JSON.stringify({ from: rsiRange.from, to: rsiRange.to }));
        else localStorage.removeItem(RSI_SCALE_KEY);
        const panes = chart.panes();
        if (panes.length > 1) localStorage.setItem(PANES_KEY, JSON.stringify([panes[0].getHeight(), panes[1].getHeight()]));
        placeRsiLegend();
      }, 400);
    };
    chart.timeScale().subscribeVisibleLogicalRangeChange(saveView);
    // arrastar/zoom na escala de preço e no divisor dos painéis não geram evento próprio
    el.addEventListener("pointerup", saveView);
    el.addEventListener("wheel", saveView, { passive: true });
    el.addEventListener("dblclick", saveView);
    window.addEventListener("resize", saveView);

    let unsub: (() => void) | undefined;
    let cancelled = false;
    setStatus("loading");
    setLegend(null);
    fetchCandles(info, interval)
      .then((rows) => {
        if (cancelled) return;
        data = rows;
        setAll();
        restoreView();
        unsub = subscribeCandles(info, interval, updateLast);
        setStatus("live");
      })
      .catch(() => !cancelled && setStatus("error"));

    return () => {
      cancelled = true;
      clearTimeout(saveTimer);
      clearInterval(clock);
      el.removeEventListener("pointerup", saveView);
      el.removeEventListener("wheel", saveView);
      el.removeEventListener("dblclick", saveView);
      window.removeEventListener("resize", saveView);
      unsub?.();
      drawings.destroy();
      controllerRef.current = null;
      rsiRef.current = null;
      bandsRef.current = null;
      chart.remove();
    };
  }, [info, interval, theme, controllerRef]);

  const up = legend ? legend.c >= legend.o : true;
  const valColor = up ? "text-up" : "text-down";
  const v = (n: number | null | undefined) => formatValue(n, info);
  const pal = chartPalette(theme);
  const chip = "pointer-events-auto inline-flex h-5 items-center gap-1 rounded-md px-1.5 text-[11px] font-medium transition-colors";

  return (
    <div className="relative h-full w-full">
      <div ref={box} className="absolute inset-0" />

      {textEdit && (
        <TextInput
          {...textEdit}
          onClose={(t) => {
            textEdit.done(t);
            setTextEdit(null);
          }}
        />
      )}

      {/* Legenda do painel de preço */}
      <div className="legend-halo pointer-events-none absolute left-3 top-2.5 z-10 flex flex-col gap-1 text-xs tabular-nums">
        <div className="flex flex-wrap items-center gap-x-3 gap-y-1">
          <span className="text-[13px] font-semibold text-fg">
            {info.title} <span className="font-normal text-fg-3">· {INTERVAL_LABEL[interval]} · {info.source}</span>
          </span>
          <span className="flex gap-2.5 text-fg-3">
            <span>A <span className={valColor}>{v(legend?.o)}</span></span>
            <span>M <span className={valColor}>{v(legend?.h)}</span></span>
            <span>Mi <span className={valColor}>{v(legend?.l)}</span></span>
            <span>F <span className={valColor}>{v(legend?.c)}</span></span>
          </span>
          {status === "live" && (
            <span className="inline-flex items-center gap-1.5 rounded-full bg-up/10 px-2 py-0.5 text-[11px] font-medium text-up">
              <span className="relative flex h-1.5 w-1.5">
                <span className="absolute inline-flex h-full w-full animate-ping rounded-full bg-up opacity-60" />
                <span className="relative inline-flex h-1.5 w-1.5 rounded-full bg-up" />
              </span>
              {info.live === "stream" ? "ao vivo" : (info.note ?? "atualizando")}
            </span>
          )}
          {status === "loading" && <span className="text-fg-3">carregando</span>}
          {status === "error" && (
            <span className="inline-flex items-center gap-1 text-down">
              <Icon.warning size={13} /> erro ao carregar dados ({info.source})
            </span>
          )}
        </div>
        <div className="flex flex-wrap gap-x-3">
          {EMAS.map((e, k) => (
            <span key={e.period} className="text-fg-3">
              <span style={{ color: emaColor(e, theme) }}>EMA {e.period}</span>{" "}
              <span className="font-medium" style={{ color: emaColor(e, theme) }}>{v(legend?.emas[k])}</span>
            </span>
          ))}
        </div>
        <div className="flex flex-wrap items-center gap-x-3">
          {rsiLevels.bands.show && (
            <button type="button" data-keep-open onClick={onOpenRsiLevels} className={`${chip} -ml-1.5 text-fg-2 hover:bg-hover hover:text-fg`}>
              <span className="h-2 w-2 rounded-sm" style={{ background: bandStyle(rsiLevels.bands.palette, theme, 3).up[1] }} />
              RSI Levels
              <span className="font-normal text-fg-3">{bandLevels(rsiLevels.bands).upper.map((l) => String(l).replace(".", ",")).join(" · ")}</span>
            </button>
          )}
          {info.volume && (
            <span className="text-fg-3">
              Vol <span className={valColor}>{fmt2(legend?.v, 3)}</span>
            </span>
          )}
        </div>
      </div>

      {/* Legenda do painel de RSI: acompanha a altura real do painel de preço */}
      <div
        className="legend-halo pointer-events-none absolute left-3 z-10 flex items-center gap-3 text-xs tabular-nums"
        style={{ top: rsiTop != null ? rsiTop + 6 : "calc(75% + 6px)" }}
      >
        <span className="font-medium text-fg-2">RSI 14</span>
        <span style={{ color: pal.rsi }}>{fmt2(legend?.rsi)}</span>
        <span className="text-fg-3">
          MA 14 <span style={{ color: pal.rsiMa }}>{fmt2(legend?.rsiMa)}</span>
        </span>
        <button type="button" data-keep-open onClick={onOpenRsiLevels} className={`${chip} text-fg-3 hover:bg-hover hover:text-fg`} title="Níveis do RSI">
          <Icon.sliders size={13} /> Níveis
        </button>
      </div>
    </div>
  );
}

/** Campo de texto no gráfico (ferramenta Texto): Enter confirma, Esc cancela. */
function TextInput({ x, y, initial, onClose }: { x: number; y: number; initial: string; onClose: (t: string | null) => void }) {
  const closed = useRef(false);
  const finish = (t: string | null) => {
    if (closed.current) return;
    closed.current = true;
    onClose(t);
  };
  return (
    <div className="glass-strong absolute z-30 flex items-center gap-1 rounded-xl p-1.5" style={{ left: Math.max(8, x - 8), top: Math.max(8, y - 22) }}>
      <input
        autoFocus
        defaultValue={initial}
        placeholder="Digite o texto"
        aria-label="Texto do desenho"
        onKeyDown={(e) => {
          if (e.key === "Enter") finish(e.currentTarget.value.trim());
          if (e.key === "Escape") finish(null);
          e.stopPropagation();
        }}
        onBlur={(e) => finish(e.currentTarget.value.trim() || (initial ? "" : null))}
        className="h-8 w-56 rounded-lg border border-line bg-raised px-2.5 text-[13px] text-fg outline-none placeholder:text-fg-4 focus:border-accent"
      />
      <span className="pr-1.5 text-[11px] text-fg-4">Enter</span>
    </div>
  );
}
