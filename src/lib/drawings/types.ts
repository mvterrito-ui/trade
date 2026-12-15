// Um ponto de desenho: tempo (segundos, mesmo eixo dos candles) + preço.
// Guardar tempo (e não índice de barra) faz o desenho valer em qualquer timeframe.
export type Anchor = { time: number; price: number };

export type ToolId = "cursor" | "trend" | "extended" | "horizontal" | "hray" | "fib" | "ruler" | "text";

export type DrawingType = Exclude<ToolId, "cursor">;

export type Drawing = {
  id: string;
  type: DrawingType;
  points: Anchor[]; // 1 ponto (horizontal, hray, text) ou 2 (demais)
  color: string;
  text?: string;
};

/** Quantos cliques cada ferramenta precisa. */
export const POINTS_NEEDED: Record<DrawingType, 1 | 2> = {
  trend: 2,
  extended: 2,
  horizontal: 1,
  hray: 1,
  fib: 2,
  ruler: 2,
  text: 1,
};

export const DEFAULT_COLOR: Record<DrawingType, string> = {
  trend: "#4FA3FF",
  extended: "#4FA3FF",
  horizontal: "#F5C542",
  hray: "#F5C542",
  fib: "#8B93A3",
  ruler: "#4FA3FF",
  text: "#E6E8EE",
};

export const SWATCHES = ["#4FA3FF", "#F5C542", "#26A69A", "#EF5350", "#C77DFF", "#E6E8EE"];

export const FIB_LEVELS: { level: number; color: string }[] = [
  { level: 0, color: "#8B93A3" },
  { level: 0.236, color: "#EF5350" },
  { level: 0.382, color: "#FF8A3D" },
  { level: 0.5, color: "#26A69A" },
  { level: 0.618, color: "#4FA3FF" },
  { level: 0.786, color: "#C77DFF" },
  { level: 1, color: "#8B93A3" },
];
