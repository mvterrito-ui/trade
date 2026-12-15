// Cores usadas no canvas do gráfico (o resto da tela usa as variáveis CSS de globals.css).

export type Theme = "dark" | "light";

export const THEME_KEY = "trade:theme";

/** Executado inline no <head>: aplica o tema salvo (ou o do sistema) antes da página aparecer. */
export const THEME_SCRIPT = `try{var t=localStorage.getItem("${THEME_KEY}");if(t!=="light"&&t!=="dark")t=matchMedia("(prefers-color-scheme: light)").matches?"light":"dark";document.documentElement.dataset.theme=t}catch(e){}`;

export type ChartPalette = {
  bg: string;
  grid: string;
  border: string;
  text: string;
  textStrong: string;
  crosshair: string;
  up: string;
  down: string;
  upVol: string;
  downVol: string;
  rsi: string;
  rsiMa: string;
  rsiLevel: string; // linhas 70/30
  rsiMid: string; // linha 50
  rsiExtra: string; // níveis extras
  rsiHot: string; // faixa acima da sobrecompra
  rsiCold: string; // faixa abaixo da sobrevenda
  rsiBand: string; // faixa entre os níveis
  rsiTint: string; // fundo do painel do RSI (sutil)
  labelBg: string; // fundo das etiquetas dos desenhos
  labelText: string;
};

const DARK: ChartPalette = {
  bg: "#000000",
  grid: "#1c1d21", // sólido: visível em qualquer zoom
  border: "#2a2b30",
  text: "#8b8b93",
  textStrong: "#ececee",
  crosshair: "rgba(210,210,216,0.55)",
  up: "#22ab94",
  down: "#f23645",
  upVol: "rgba(34,171,148,0.28)",
  downVol: "rgba(242,54,69,0.28)",
  rsi: "#7b9cff",
  rsiMa: "#e6b450",
  rsiLevel: "rgba(179,185,197,0.35)",
  rsiMid: "rgba(179,185,197,0.16)",
  rsiExtra: "rgba(230,180,80,0.45)",
  rsiHot: "rgba(242,54,69,0.07)",
  rsiCold: "rgba(34,171,148,0.07)",
  rsiBand: "rgba(123,156,255,0.025)",
  rsiTint: "rgba(255,255,255,0.018)",
  labelBg: "#000000",
  labelText: "#ececee",
};

const LIGHT: ChartPalette = {
  bg: "#ffffff",
  grid: "#eceef2",
  border: "rgba(15,23,42,0.1)",
  text: "#64748b",
  textStrong: "#0f172a",
  crosshair: "rgba(51,65,85,0.4)",
  up: "#089981",
  down: "#e5293a",
  upVol: "rgba(8,153,129,0.25)",
  downVol: "rgba(229,41,58,0.25)",
  rsi: "#4f63e0",
  rsiMa: "#c98a0c",
  rsiLevel: "rgba(51,65,85,0.32)",
  rsiMid: "rgba(51,65,85,0.14)",
  rsiExtra: "rgba(201,138,12,0.5)",
  rsiHot: "rgba(229,41,58,0.06)",
  rsiCold: "rgba(8,153,129,0.06)",
  rsiBand: "rgba(79,99,224,0.025)",
  rsiTint: "rgba(15,23,42,0.018)",
  labelBg: "#ffffff",
  labelText: "#0f172a",
};

export const chartPalette = (t: Theme): ChartPalette => (t === "light" ? LIGHT : DARK);

/** EMAs: mesmas cores nos dois temas, um pouco mais escuras no claro. */
export const EMAS = [
  { period: 12, color: "#e6b450", light: "#c98a0c" },
  { period: 26, color: "#4c8dff", light: "#2563eb" },
  { period: 50, color: "#ff8a3d", light: "#e5670f" },
  { period: 200, color: "#c77dff", light: "#9333ea" },
];

export const emaColor = (e: (typeof EMAS)[number], t: Theme) => (t === "light" ? e.light : e.color);
