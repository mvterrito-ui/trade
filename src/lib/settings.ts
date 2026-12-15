// Preferências do usuário, salvas no banco (tabela user_settings).

/** RSI Levels no gráfico de preço: faixas a partir de `start`, de `step` em `step`, `count` linhas por lado. */
export type RsiBands = { show: boolean; start: number; step: number; count: number; palette: "duo" | "classic" };

export type RsiSettings = {
  overbought: number; // linha de cima do painel do RSI (padrão 70)
  oversold: number; // linha de baixo (padrão 30)
  extra: number[]; // níveis extras no painel do RSI
  bands: RsiBands;
};

export type Settings = { rsi: RsiSettings };

export const DEFAULT_BANDS: RsiBands = { show: true, start: 70, step: 2.5, count: 7, palette: "duo" };

export const DEFAULT_SETTINGS: Settings = {
  rsi: { overbought: 70, oversold: 30, extra: [], bands: DEFAULT_BANDS },
};

/** Níveis das faixas: acima (sobrecompra) e o espelho abaixo (sobrevenda), do mais perto ao mais extremo. */
export function bandLevels(b: RsiBands): { upper: number[]; lower: number[] } {
  const upper: number[] = [];
  for (let k = 0; k < b.count; k++) {
    const l = Math.round((b.start + k * b.step) * 100) / 100;
    if (l >= 99.5) break;
    upper.push(l);
  }
  return { upper, lower: upper.map((l) => Math.round((100 - l) * 100) / 100) };
}

const clampLevel = (n: unknown, fallback: number) => {
  const v = Number(n);
  return Number.isFinite(v) && v > 0 && v < 100 ? Math.round(v * 100) / 100 : fallback;
};

const clampNum = (n: unknown, min: number, max: number, fallback: number) => {
  const v = Number(n);
  return Number.isFinite(v) ? Math.min(max, Math.max(min, Math.round(v * 100) / 100)) : fallback;
};

/** Aceita qualquer JSON e devolve configurações válidas (o que vier errado volta ao padrão). */
export function normalizeSettings(raw: unknown): Settings {
  const r = (raw ?? {}) as { rsi?: Partial<RsiSettings> & { bands?: Partial<RsiBands> } };
  const ob = clampLevel(r.rsi?.overbought, 70);
  const os = clampLevel(r.rsi?.oversold, 30);
  const extra = Array.isArray(r.rsi?.extra)
    ? [...new Set(r.rsi.extra.map((x) => clampLevel(x, NaN)).filter((x) => !Number.isNaN(x)))].sort((a, b) => b - a).slice(0, 8)
    : [];
  const b: Partial<RsiBands> = r.rsi?.bands ?? {};
  const bands: RsiBands = {
    show: typeof b.show === "boolean" ? b.show : DEFAULT_BANDS.show,
    start: clampNum(b.start, 51, 95, DEFAULT_BANDS.start),
    step: clampNum(b.step, 0.5, 20, DEFAULT_BANDS.step),
    count: Math.round(clampNum(b.count, 1, 10, DEFAULT_BANDS.count)),
    palette: b.palette === "classic" ? "classic" : "duo",
  };
  return { rsi: { overbought: Math.max(ob, os), oversold: Math.min(ob, os), extra, bands } };
}
