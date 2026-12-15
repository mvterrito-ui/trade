import type {
  IChartApi,
  IPrimitivePaneRenderer,
  IPrimitivePaneView,
  ISeriesApi,
  ISeriesPrimitive,
  ISeriesPrimitiveAxisView,
  Logical,
  SeriesAttachedParameter,
  Time,
} from "lightweight-charts";
import type { Candle } from "@/lib/binance";
import type { DrawingStore } from "./store";
import { DEFAULT_COLOR, FIB_LEVELS, POINTS_NEEDED, type Anchor, type Drawing, type ToolId } from "./types";

type RenderTarget = Parameters<IPrimitivePaneRenderer["draw"]>[0];
type XY = { x: number; y: number };
type Hit = { id: string; handle: number | null };

type Callbacks = {
  onToolDone: () => void;
  onSelect: (d: Drawing | null) => void;
  /** Pede um texto ao usuário (campo no próprio gráfico). `done(null)` = cancelou. */
  onEditText: (req: { x: number; y: number; initial: string }, done: (text: string | null) => void) => void;
};

const HIT = 6; // tolerância de clique em px
const HANDLE_R = 4.5;
// Cores das etiquetas dos desenhos: seguem o tema (o gráfico é recriado ao trocar de tema).
let BG = "#0c0f15";
let LABEL_TEXT = "#e9ebf0";
/** A cor "clara" padrão (texto e linhas brancas) vira a cor de texto do tema, para não sumir no claro. */
const ink = (color: string) => (color.toLowerCase() === "#e6e8ee" ? LABEL_TEXT : color);
export function setDrawingTheme(bg: string, text: string) {
  BG = bg;
  LABEL_TEXT = text;
}
const FONT = "12px Inter, system-ui, sans-serif";

const fmtPrice = (n: number) => n.toLocaleString("pt-BR", { minimumFractionDigits: 2, maximumFractionDigits: 2 });

function fmtDuration(sec: number): string {
  const m = Math.round(Math.abs(sec) / 60);
  const d = Math.floor(m / 1440);
  const h = Math.floor((m % 1440) / 60);
  const min = m % 60;
  const parts = [];
  if (d) parts.push(`${d}d`);
  if (h) parts.push(`${h}h`);
  if (min && !d) parts.push(`${min}min`);
  return parts.join(" ") || "0min";
}

function distToSegment(p: XY, a: XY, b: XY): number {
  const dx = b.x - a.x;
  const dy = b.y - a.y;
  const len2 = dx * dx + dy * dy;
  const t = len2 === 0 ? 0 : Math.max(0, Math.min(1, ((p.x - a.x) * dx + (p.y - a.y) * dy) / len2));
  return Math.hypot(p.x - (a.x + t * dx), p.y - (a.y + t * dy));
}

function distToLine(p: XY, a: XY, b: XY): number {
  const dx = b.x - a.x;
  const dy = b.y - a.y;
  const len = Math.hypot(dx, dy);
  if (len === 0) return Math.hypot(p.x - a.x, p.y - a.y);
  return Math.abs(dy * p.x - dx * p.y + b.x * a.y - b.y * a.x) / len;
}

/** Pontos onde a reta que passa por a e b corta as bordas esquerda/direita da área. */
function extendLine(a: XY, b: XY, w: number, h: number): [XY, XY] {
  if (Math.abs(b.x - a.x) < 1e-9) return [{ x: a.x, y: 0 }, { x: a.x, y: h }];
  const m = (b.y - a.y) / (b.x - a.x);
  return [
    { x: 0, y: a.y - m * a.x },
    { x: w, y: a.y + m * (w - a.x) },
  ];
}

/** Alinha ao meio do pixel para linhas horizontais de 1px ficarem nítidas. */
const crisp = (v: number) => Math.round(v) + 0.5;

const uid = () => Math.random().toString(36).slice(2, 10) + Date.now().toString(36);

export class DrawingController implements ISeriesPrimitive<Time> {
  private drawings: Drawing[] = [];
  private pending: Drawing | null = null;
  private tool: ToolId = "cursor";
  private magnet = false;
  private selectedId: string | null = null;
  private hoverId: string | null = null;
  private drag: { id: string; handle: number | null; start: XY; orig: Anchor[] } | null = null;
  private down: XY | null = null;
  private textBoxes = new Map<string, { x: number; y: number; w: number; h: number }>();
  private requestUpdate: (() => void) | null = null;
  private symbol: string;

  constructor(
    private chart: IChartApi,
    private series: ISeriesApi<"Candlestick">,
    private el: HTMLElement,
    private getCandles: () => Candle[],
    private store: DrawingStore,
    symbol: string,
    private cb: Callbacks,
  ) {
    this.symbol = symbol;
    series.attachPrimitive(this);
    el.addEventListener("pointerdown", this.onPointerDown, true);
    el.addEventListener("pointermove", this.onHover);
    el.addEventListener("dblclick", this.onDblClick);
    window.addEventListener("pointermove", this.onPointerMove);
    window.addEventListener("pointerup", this.onPointerUp);
    window.addEventListener("keydown", this.onKey);
    store
      .load(symbol)
      .then((ds) => {
        // Se algo foi desenhado enquanto carregava, mantém os dois.
        const fresh = this.drawings.filter((d) => !ds.some((x) => x.id === d.id));
        this.drawings = [...ds, ...fresh];
        if (fresh.length) this.persist();
        else this.update();
      })
      .catch((err) => console.error(err));
  }

  destroy() {
    this.el.removeEventListener("pointerdown", this.onPointerDown, true);
    this.el.removeEventListener("pointermove", this.onHover);
    this.el.removeEventListener("dblclick", this.onDblClick);
    window.removeEventListener("pointermove", this.onPointerMove);
    window.removeEventListener("pointerup", this.onPointerUp);
    window.removeEventListener("keydown", this.onKey);
    this.series.detachPrimitive(this);
  }

  // ---------- API pública ----------

  setTool(tool: ToolId) {
    this.tool = tool;
    this.pending = null;
    this.setCursorClass(tool === "cursor" ? null : "drawing-place");
    this.update();
  }

  setMagnet(on: boolean) {
    this.magnet = on;
  }

  clearAll() {
    this.drawings = [];
    this.select(null);
    this.persist();
  }

  deleteSelected() {
    if (!this.selectedId) return;
    this.drawings = this.drawings.filter((d) => d.id !== this.selectedId);
    this.select(null);
    this.persist();
  }

  setSelectedColor(color: string) {
    const d = this.selected();
    if (!d) return;
    d.color = color;
    this.cb.onSelect({ ...d });
    this.persist();
  }

  // ---------- integração com a biblioteca (primitive) ----------

  attached({ requestUpdate }: SeriesAttachedParameter<Time>) {
    this.requestUpdate = requestUpdate;
  }

  detached() {
    this.requestUpdate = null;
  }

  paneViews(): readonly IPrimitivePaneView[] {
    return [
      {
        zOrder: () => "top",
        renderer: () => ({
          draw: (target: RenderTarget) =>
            target.useMediaCoordinateSpace(({ context, mediaSize }) => this.render(context, mediaSize.width, mediaSize.height)),
        }),
      },
    ];
  }

  // Etiqueta de preço no eixo para linhas horizontais e pontos do desenho selecionado.
  priceAxisViews(): readonly ISeriesPrimitiveAxisView[] {
    const views: ISeriesPrimitiveAxisView[] = [];
    const add = (price: number, color: string) => {
      const y = this.series.priceToCoordinate(price);
      if (y === null) return;
      views.push({ coordinate: () => y, text: () => fmtPrice(price), textColor: () => BG, backColor: () => color });
    };
    for (const d of this.drawings) {
      if (d.type === "horizontal" || d.type === "hray") add(d.points[0].price, ink(d.color));
      else if (d.id === this.selectedId && d.type !== "text") d.points.forEach((p) => add(p.price, ink(d.color)));
    }
    return views;
  }

  // ---------- conversões tempo/preço <-> pixels ----------

  private step(): number {
    const c = this.getCandles();
    return c.length > 1 ? c[c.length - 1].time - c[c.length - 2].time : 60;
  }

  /** Tempo -> índice lógico (fracionário), extrapolando antes/depois dos dados. */
  private timeToLogical(t: number): number {
    const c = this.getCandles();
    if (!c.length) return 0;
    const step = this.step();
    if (t <= c[0].time) return (t - c[0].time) / step;
    const last = c.length - 1;
    if (t >= c[last].time) return last + (t - c[last].time) / step;
    let lo = 0;
    let hi = last;
    while (hi - lo > 1) {
      const mid = (lo + hi) >> 1;
      if (c[mid].time <= t) lo = mid;
      else hi = mid;
    }
    return lo + (t - c[lo].time) / (c[hi].time - c[lo].time);
  }

  private logicalToTime(l: number): number {
    const c = this.getCandles();
    if (!c.length) return 0;
    const step = this.step();
    const last = c.length - 1;
    if (l <= 0) return c[0].time + l * step;
    if (l >= last) return c[last].time + (l - last) * step;
    const i = Math.floor(l);
    return c[i].time + (l - i) * (c[i + 1].time - c[i].time);
  }

  private toXY(a: Anchor): XY | null {
    const x = this.chart.timeScale().logicalToCoordinate(this.timeToLogical(a.time) as Logical);
    const y = this.series.priceToCoordinate(a.price);
    return x === null || y === null ? null : { x, y };
  }

  /** Pixel -> ponto, encaixando no candle mais próximo (e no OHLC se o ímã estiver ligado). */
  private fromXY(p: XY, snap = true): Anchor | null {
    const l = this.chart.timeScale().coordinateToLogical(p.x);
    const raw = this.series.coordinateToPrice(p.y);
    if (l === null || raw === null) return null;
    let price: number = raw;
    const li = snap ? Math.round(l) : l;
    const candle = this.getCandles()[li];
    if (snap && this.magnet && candle) {
      const opts = [candle.open, candle.high, candle.low, candle.close];
      price = opts.reduce((best, v) => (Math.abs(v - raw) < Math.abs(best - raw) ? v : best));
    }
    return { time: this.logicalToTime(li), price };
  }

  private local(e: PointerEvent | MouseEvent): XY {
    const r = this.el.getBoundingClientRect();
    return { x: e.clientX - r.left, y: e.clientY - r.top };
  }

  private inMainPane(p: XY): boolean {
    const pane = this.chart.panes()[0];
    return p.x >= 0 && p.y >= 0 && p.x <= this.chart.timeScale().width() && p.y <= pane.getHeight();
  }

  // ---------- desenho ----------

  private render(ctx: CanvasRenderingContext2D, w: number, h: number) {
    ctx.save();
    ctx.font = FONT;
    ctx.lineCap = "round";
    const all = this.pending ? [...this.drawings, this.pending] : this.drawings;
    for (const d of all) {
      const pts = d.points.map((a) => this.toXY(a));
      if (pts.some((p) => p === null)) continue;
      const xy = pts as XY[];
      const active = d.id === this.selectedId || d.id === this.hoverId || d === this.pending;
      ctx.lineWidth = active ? 1.5 : 1;
      ctx.strokeStyle = ink(d.color);
      ctx.fillStyle = ink(d.color);
      ctx.setLineDash([]);
      this.renderOne(ctx, d, xy, w, h);
      if (d.id === this.selectedId || d === this.pending) this.renderHandles(ctx, d, xy);
    }
    ctx.restore();
  }

  private renderOne(ctx: CanvasRenderingContext2D, d: Drawing, p: XY[], w: number, h: number) {
    const line = (a: XY, b: XY) => {
      ctx.beginPath();
      ctx.moveTo(a.x, a.y);
      ctx.lineTo(b.x, b.y);
      ctx.stroke();
    };
    switch (d.type) {
      case "trend":
        line(p[0], p[1]);
        break;
      case "extended": {
        const [a, b] = extendLine(p[0], p[1], w, h);
        line(a, b);
        break;
      }
      case "horizontal": {
        const y = crisp(p[0].y);
        line({ x: 0, y }, { x: w, y });
        break;
      }
      case "hray": {
        const y = crisp(p[0].y);
        line({ x: p[0].x, y }, { x: w, y });
        break;
      }
      case "fib":
        this.renderFib(ctx, d, p);
        break;
      case "ruler":
        this.renderRuler(ctx, d, p);
        break;
      case "text": {
        ctx.font = "13px Inter, system-ui, sans-serif";
        const text = d.text ?? "";
        const tw = ctx.measureText(text).width;
        ctx.textBaseline = "middle";
        ctx.fillText(text, p[0].x, p[0].y);
        this.textBoxes.set(d.id, { x: p[0].x - 2, y: p[0].y - 10, w: tw + 4, h: 20 });
        if (d.id === this.selectedId || d.id === this.hoverId) {
          ctx.lineWidth = 1;
          ctx.strokeRect(p[0].x - 4, p[0].y - 11, tw + 8, 22);
        }
        ctx.font = FONT;
        break;
      }
    }
  }

  private renderFib(ctx: CanvasRenderingContext2D, d: Drawing, p: XY[]) {
    // Padrão do TradingView: 1 no primeiro ponto, 0 no segundo.
    const [a1, a2] = d.points;
    const x0 = Math.min(p[0].x, p[1].x);
    const x1 = Math.max(p[0].x, p[1].x);
    const levels = FIB_LEVELS.map((f) => {
      const price = a2.price + (a1.price - a2.price) * f.level;
      return { ...f, price, y: this.series.priceToCoordinate(price) };
    }).filter((l) => l.y !== null) as { level: number; color: string; price: number; y: number }[];

    for (let i = 0; i < levels.length - 1; i++) {
      ctx.globalAlpha = 0.07;
      ctx.fillStyle = levels[i + 1].color;
      ctx.fillRect(x0, levels[i].y, x1 - x0, levels[i + 1].y - levels[i].y);
    }
    ctx.globalAlpha = 1;
    ctx.textBaseline = "bottom";
    for (const l of levels) {
      ctx.strokeStyle = l.color;
      ctx.lineWidth = 1;
      ctx.beginPath();
      ctx.moveTo(x0, crisp(l.y));
      ctx.lineTo(x1, crisp(l.y));
      ctx.stroke();
      ctx.fillStyle = l.color;
      ctx.fillText(`${String(l.level).replace(".", ",")} (${fmtPrice(l.price)})`, x0 + 4, l.y - 2);
    }
    // diagonal tracejada ligando os dois pontos
    ctx.strokeStyle = ink(d.color);
    ctx.setLineDash([4, 4]);
    ctx.beginPath();
    ctx.moveTo(p[0].x, p[0].y);
    ctx.lineTo(p[1].x, p[1].y);
    ctx.stroke();
    ctx.setLineDash([]);
  }

  private renderRuler(ctx: CanvasRenderingContext2D, d: Drawing, p: XY[]) {
    const [a1, a2] = d.points;
    const up = a2.price >= a1.price;
    const color = up ? "#4FA3FF" : "#EF5350";
    const x0 = Math.min(p[0].x, p[1].x);
    const y0 = Math.min(p[0].y, p[1].y);
    const w = Math.abs(p[1].x - p[0].x);
    const h = Math.abs(p[1].y - p[0].y);

    ctx.globalAlpha = 0.15;
    ctx.fillStyle = color;
    ctx.fillRect(x0, y0, w, h);
    ctx.globalAlpha = 1;
    ctx.strokeStyle = color;
    ctx.lineWidth = 1;
    // setas no meio, indicando a direção
    const mx = x0 + w / 2;
    const my = y0 + h / 2;
    ctx.beginPath();
    ctx.moveTo(mx, p[0].y);
    ctx.lineTo(mx, p[1].y);
    ctx.moveTo(p[0].x, my);
    ctx.lineTo(p[1].x, my);
    const ay = p[1].y;
    const dir = up ? 1 : -1;
    ctx.moveTo(mx - 4, ay + 5 * dir);
    ctx.lineTo(mx, ay);
    ctx.lineTo(mx + 4, ay + 5 * dir);
    ctx.stroke();

    const diff = a2.price - a1.price;
    const pct = (diff / a1.price) * 100;
    const bars = Math.round(this.timeToLogical(a2.time) - this.timeToLogical(a1.time));
    const sign = diff >= 0 ? "+" : "−";
    const l1 = `${sign}${fmtPrice(Math.abs(diff))} (${sign}${Math.abs(pct).toFixed(2).replace(".", ",")}%)`;
    const l2 = `${Math.abs(bars)} barras · ${fmtDuration(a2.time - a1.time)}`;
    const tw = Math.max(ctx.measureText(l1).width, ctx.measureText(l2).width) + 16;
    const boxH = 38;
    const by = up ? y0 - boxH - 6 : y0 + h + 6;
    ctx.fillStyle = color;
    ctx.beginPath();
    ctx.roundRect(mx - tw / 2, by, tw, boxH, 4);
    ctx.fill();
    ctx.fillStyle = "#fff";
    ctx.textAlign = "center";
    ctx.textBaseline = "middle";
    ctx.fillText(l1, mx, by + 12);
    ctx.fillText(l2, mx, by + 27);
    ctx.textAlign = "left";
  }

  private renderHandles(ctx: CanvasRenderingContext2D, d: Drawing, p: XY[]) {
    if (d.type === "text") return;
    ctx.lineWidth = 1.5;
    for (const pt of p) {
      ctx.beginPath();
      ctx.arc(pt.x, pt.y, HANDLE_R, 0, Math.PI * 2);
      ctx.fillStyle = BG;
      ctx.fill();
      ctx.strokeStyle = ink(d.color);
      ctx.stroke();
    }
  }

  // ---------- seleção / clique ----------

  private findHit(p: XY): Hit | null {
    const w = this.chart.timeScale().width();
    const h = this.chart.panes()[0].getHeight();
    // primeiro: alças do desenho selecionado
    const sel = this.selected();
    if (sel && sel.type !== "text") {
      const idx = sel.points.findIndex((a) => {
        const q = this.toXY(a);
        return q && Math.hypot(q.x - p.x, q.y - p.y) <= HANDLE_R + 3;
      });
      if (idx >= 0) return { id: sel.id, handle: idx };
    }
    for (let i = this.drawings.length - 1; i >= 0; i--) {
      const d = this.drawings[i];
      const pts = d.points.map((a) => this.toXY(a));
      if (pts.some((q) => q === null)) continue;
      const q = pts as XY[];
      let hit = false;
      switch (d.type) {
        case "trend":
          hit = distToSegment(p, q[0], q[1]) <= HIT;
          break;
        case "extended": {
          const [a, b] = extendLine(q[0], q[1], w, h);
          hit = distToLine(p, a, b) <= HIT;
          break;
        }
        case "horizontal":
          hit = Math.abs(p.y - q[0].y) <= HIT;
          break;
        case "hray":
          hit = p.x >= q[0].x - HIT && Math.abs(p.y - q[0].y) <= HIT;
          break;
        case "fib":
        case "ruler":
          hit =
            p.x >= Math.min(q[0].x, q[1].x) - HIT &&
            p.x <= Math.max(q[0].x, q[1].x) + HIT &&
            p.y >= Math.min(q[0].y, q[1].y) - HIT &&
            p.y <= Math.max(q[0].y, q[1].y) + HIT;
          break;
        case "text": {
          const b = this.textBoxes.get(d.id);
          hit = !!b && p.x >= b.x && p.x <= b.x + b.w && p.y >= b.y && p.y <= b.y + b.h;
          break;
        }
      }
      if (hit) return { id: d.id, handle: null };
    }
    return null;
  }

  private onPointerDown = (e: PointerEvent) => {
    if (e.button !== 0) return;
    const p = this.local(e);
    this.down = p;
    if (this.tool !== "cursor" || !this.inMainPane(p)) return;
    const hit = this.findHit(p);
    if (!hit) return;
    // Clicou num desenho: seleciona e prepara para arrastar (sem mover o gráfico).
    this.select(hit.id);
    const d = this.selected()!;
    this.drag = { id: d.id, handle: hit.handle, start: p, orig: d.points.map((a) => ({ ...a })) };
    this.chart.applyOptions({ handleScroll: false, handleScale: false });
    this.setCursorClass("drawing-drag");
  };

  private onPointerMove = (e: PointerEvent) => {
    const p = this.local(e);
    if (this.drag) {
      const d = this.drawings.find((x) => x.id === this.drag!.id);
      if (!d) return;
      if (this.drag.handle !== null) {
        const a = this.fromXY(p);
        if (a) d.points[this.drag.handle] = a;
      } else {
        const s = this.fromXY(this.drag.start);
        const c = this.fromXY(p);
        if (!s || !c) return;
        const dl = this.timeToLogical(c.time) - this.timeToLogical(s.time);
        const dp = (this.series.coordinateToPrice(p.y) ?? 0) - (this.series.coordinateToPrice(this.drag.start.y) ?? 0);
        d.points = this.drag.orig.map((a) => ({
          time: this.logicalToTime(Math.round(this.timeToLogical(a.time) + dl)),
          price: a.price + dp,
        }));
      }
      this.update();
      return;
    }
    if (this.pending && this.inMainPane(p)) {
      const a = this.fromXY(p);
      if (a) {
        this.pending.points[1] = a;
        this.update();
      }
    }
  };

  private onHover = (e: PointerEvent) => {
    if (this.drag || this.tool !== "cursor") return;
    const p = this.local(e);
    const hit = this.inMainPane(p) ? this.findHit(p) : null;
    const id = hit?.id ?? null;
    this.setCursorClass(hit ? (hit.handle !== null ? "drawing-handle" : "drawing-hover") : null);
    if (id !== this.hoverId) {
      this.hoverId = id;
      this.update();
    }
  };

  private onPointerUp = (e: PointerEvent) => {
    if (e.button !== 0) return;
    const p = this.local(e);
    if (this.drag) {
      this.drag = null;
      this.chart.applyOptions({ handleScroll: true, handleScale: true });
      this.setCursorClass(null);
      this.persist();
      return;
    }
    const isClick = this.down && Math.hypot(p.x - this.down.x, p.y - this.down.y) < 4;
    this.down = null;
    if (!isClick || !this.inMainPane(p)) return;

    if (this.tool === "cursor") {
      if (!this.findHit(p)) this.select(null);
      return;
    }
    this.place(p);
  };

  private place(p: XY) {
    const a = this.fromXY(p);
    if (!a || this.tool === "cursor") return;
    if (this.pending) {
      this.pending.points[1] = a;
      this.commit(this.pending);
      return;
    }
    const type = this.tool;
    const d: Drawing = { id: uid(), type, points: [a], color: DEFAULT_COLOR[type] };
    if (POINTS_NEEDED[type] === 1) {
      if (type === "text") {
        this.cb.onEditText({ x: p.x, y: p.y, initial: "" }, (text) => {
          if (!text) return;
          d.text = text;
          this.commit(d);
        });
        return;
      }
      this.commit(d);
    } else {
      d.points.push({ ...a });
      this.pending = d;
      this.update();
    }
  }

  private commit(d: Drawing) {
    this.pending = null;
    this.drawings.push(d);
    this.persist();
    this.tool = "cursor";
    this.setCursorClass(null);
    this.select(d.id);
    this.cb.onToolDone();
  }

  private onDblClick = (e: MouseEvent) => {
    const hit = this.findHit(this.local(e));
    const d = hit && this.drawings.find((x) => x.id === hit.id);
    if (d?.type !== "text") return;
    const p = this.local(e);
    this.cb.onEditText({ x: p.x, y: p.y, initial: d.text ?? "" }, (text) => {
      if (text === null) return;
      if (text === "") this.drawings = this.drawings.filter((x) => x.id !== d.id);
      else d.text = text;
      this.persist();
      this.update();
    });
  };

  private onKey = (e: KeyboardEvent) => {
    const t = e.target as HTMLElement | null;
    if (t && (t.tagName === "INPUT" || t.tagName === "TEXTAREA" || t.isContentEditable)) return;
    if (e.key === "Escape") {
      if (this.pending || this.tool !== "cursor") {
        this.setTool("cursor");
        this.cb.onToolDone();
      } else this.select(null);
    } else if ((e.key === "Delete" || e.key === "Backspace") && this.selectedId) {
      e.preventDefault();
      this.deleteSelected();
    }
  };

  // ---------- utilidades ----------

  private selected(): Drawing | null {
    return this.drawings.find((d) => d.id === this.selectedId) ?? null;
  }

  private select(id: string | null) {
    this.selectedId = id;
    const d = this.selected();
    this.cb.onSelect(d ? { ...d } : null);
    this.update();
  }

  private setCursorClass(cls: string | null) {
    this.el.classList.remove("drawing-place", "drawing-hover", "drawing-handle", "drawing-drag");
    if (cls) this.el.classList.add(cls);
    else if (this.tool !== "cursor") this.el.classList.add("drawing-place");
  }

  private update() {
    this.requestUpdate?.();
  }

  private persist() {
    this.update();
    this.store.save(this.symbol, this.drawings).catch(() => {});
  }
}
