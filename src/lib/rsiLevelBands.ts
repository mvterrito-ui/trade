import type {
  IChartApi,
  IPrimitivePaneRenderer,
  IPrimitivePaneView,
  ISeriesApi,
  ISeriesPrimitive,
  Logical,
  SeriesAttachedParameter,
  Time,
} from "lightweight-charts";

type RenderTarget = Parameters<IPrimitivePaneRenderer["draw"]>[0];

export type BandPalette = "duo" | "classic";

// Rampas do nível mais perto do preço (suave) ao mais extremo (forte).
const RAMPS: Record<BandPalette, Record<"dark" | "light", { up: string[]; down: string[]; fillUp: string; fillDown: string }>> = {
  duo: {
    dark: {
      up: ["#f8a5a5", "#f58585", "#f06464", "#e84848", "#dc2f3a", "#c21f2f", "#9c1626"],
      down: ["#8fe0cf", "#68d3bd", "#45c3aa", "#27ad95", "#18937f", "#117868", "#0c5f53"],
      fillUp: "rgba(242,54,69,0.045)",
      fillDown: "rgba(34,171,148,0.045)",
    },
    light: {
      up: ["#f3a0a6", "#ec7c85", "#e45864", "#d93a48", "#c42636", "#a51b2a", "#83131f"],
      down: ["#7fd3c1", "#55c2ab", "#2eaf94", "#16987e", "#0d7f69", "#096756", "#065044"],
      fillUp: "rgba(229,41,58,0.03)",
      fillDown: "rgba(8,153,129,0.03)",
    },
  },
  classic: {
    dark: {
      up: ["#c9cdd6", "#d8c94a", "#d9a93a", "#e0812f", "#e35a2b", "#d7262b", "#8e1a22"],
      down: ["#c9cdd6", "#d8c94a", "#d9a93a", "#e0812f", "#e35a2b", "#d7262b", "#8e1a22"],
      fillUp: "rgba(120,28,48,0.08)",
      fillDown: "rgba(120,28,48,0.08)",
    },
    light: {
      up: ["#8a93a3", "#b8a31a", "#c4891a", "#d46a17", "#d64a1d", "#c41f25", "#7d151c"],
      down: ["#8a93a3", "#b8a31a", "#c4891a", "#d46a17", "#d64a1d", "#c41f25", "#7d151c"],
      fillUp: "rgba(196,31,37,0.05)",
      fillDown: "rgba(196,31,37,0.05)",
    },
  },
};

export type BandStyle = { up: string[]; down: string[]; fillUp: string; fillDown: string };

/** Cores para `count` linhas: espalha a rampa de 7 tons pelo número de linhas. */
export function bandStyle(palette: BandPalette, theme: "dark" | "light", count: number): BandStyle {
  const r = RAMPS[palette][theme];
  const pick = (ramp: string[]) =>
    Array.from({ length: count }, (_, k) => ramp[Math.round((count <= 1 ? 0 : k / (count - 1)) * (ramp.length - 1))]);
  return { up: pick(r.up), down: pick(r.down), fillUp: r.fillUp, fillDown: r.fillDown };
}

export type BandSet = {
  /** valores por nível, do mais perto do preço ao mais extremo */
  upper: (number | null)[][];
  lower: (number | null)[][];
};

/**
 * "RSI Levels" no gráfico de preço: faixas que mostram, candle a candle, em que preço
 * o RSI entraria em cada nível de sobrecompra (acima) e sobrevenda (abaixo).
 * Não interfere na escala automática do preço.
 */
export class RsiLevelBandsPrimitive implements ISeriesPrimitive<Time> {
  private bands: BandSet = { upper: [], lower: [] };
  private style: BandStyle = { up: [], down: [], fillUp: "transparent", fillDown: "transparent" };
  private visible = true;
  private chart: IChartApi | null = null;
  private series: ISeriesApi<"Candlestick"> | null = null;
  private requestUpdate: (() => void) | null = null;

  set(bands: BandSet, visible: boolean, style?: BandStyle) {
    this.bands = bands;
    if (style) this.style = style;
    this.visible = visible;
    this.requestUpdate?.();
  }

  attached({ chart, series, requestUpdate }: SeriesAttachedParameter<Time>) {
    this.chart = chart as IChartApi;
    this.series = series as ISeriesApi<"Candlestick">;
    this.requestUpdate = requestUpdate;
  }

  detached() {
    this.chart = null;
    this.series = null;
    this.requestUpdate = null;
  }

  paneViews(): readonly IPrimitivePaneView[] {
    return [
      {
        zOrder: () => "bottom",
        renderer: () => ({
          draw: (target: RenderTarget) =>
            target.useMediaCoordinateSpace(({ context: ctx }) => {
              const chart = this.chart;
              const series = this.series;
              if (!this.visible || !chart || !series) return;
              const range = chart.timeScale().getVisibleLogicalRange();
              if (!range) return;
              const len = this.bands.upper[0]?.length ?? this.bands.lower[0]?.length ?? 0;
              const from = Math.max(0, Math.floor(range.from) - 1);
              const to = Math.min(len - 1, Math.ceil(range.to) + 1);
              if (to <= from) return;

              const pts = (vals: (number | null)[]) => {
                const out: ([number, number] | null)[] = [];
                for (let i = from; i <= to; i++) {
                  const v = vals[i];
                  const x = chart.timeScale().logicalToCoordinate(i as Logical);
                  const y = v == null ? null : series.priceToCoordinate(v);
                  out.push(x == null || y == null ? null : [x, y]);
                }
                return out;
              };

              ctx.save();
              ctx.lineJoin = "round";
              const sides = [
                { vals: this.bands.upper, colors: this.style.up, fill: this.style.fillUp },
                { vals: this.bands.lower, colors: this.style.down, fill: this.style.fillDown },
              ];
              for (const { vals: side, colors, fill } of sides) {
                if (!side.length) continue;
                const lines = side.map(pts);
                // preenchimento suave entre a linha mais perto e a mais extrema
                const inner = lines[0];
                const outer = lines[lines.length - 1];
                if (lines.length > 1) {
                  ctx.beginPath();
                  let started = false;
                  for (const p of outer) if (p) { if (started) ctx.lineTo(p[0], p[1]); else { ctx.moveTo(p[0], p[1]); started = true; } }
                  for (let j = inner.length - 1; j >= 0; j--) { const p = inner[j]; if (p) ctx.lineTo(p[0], p[1]); }
                  ctx.closePath();
                  ctx.fillStyle = fill;
                  ctx.fill();
                }
                lines.forEach((line, k) => {
                  ctx.strokeStyle = colors[k] ?? colors[colors.length - 1];
                  ctx.globalAlpha = 0.55 + (0.35 * k) / Math.max(lines.length - 1, 1);
                  ctx.lineWidth = k === lines.length - 1 && lines.length > 1 ? 1.5 : 1;
                  ctx.beginPath();
                  let pen = false;
                  for (const p of line) {
                    if (!p) { pen = false; continue; }
                    if (pen) ctx.lineTo(p[0], p[1]);
                    else { ctx.moveTo(p[0], p[1]); pen = true; }
                  }
                  ctx.stroke();
                });
                ctx.globalAlpha = 1;
              }
              ctx.restore();
            }),
        }),
      },
    ];
  }
}
