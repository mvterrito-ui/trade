import type { IPrimitivePaneRenderer, IPrimitivePaneView, ISeriesApi, ISeriesPrimitive, SeriesAttachedParameter, Time } from "lightweight-charts";

type RenderTarget = Parameters<IPrimitivePaneRenderer["draw"]>[0];

export type RsiZoneColors = { tint: string; hot: string; cold: string; band: string };

/**
 * Fundo do painel do RSI: zona de sobrecompra (acima do nível de cima) levemente avermelhada,
 * zona de sobrevenda (abaixo do nível de baixo) levemente esverdeada e faixa neutra no meio.
 */
export class BandPrimitive implements ISeriesPrimitive<Time> {
  private series: ISeriesApi<"Line"> | null = null;
  private requestUpdate: (() => void) | null = null;

  constructor(
    private top: number,
    private bottom: number,
    private colors: RsiZoneColors,
  ) {}

  setLevels(top: number, bottom: number) {
    this.top = top;
    this.bottom = bottom;
    this.requestUpdate?.();
  }

  attached({ series, requestUpdate }: SeriesAttachedParameter<Time>) {
    this.series = series as ISeriesApi<"Line">;
    this.requestUpdate = requestUpdate;
  }

  detached() {
    this.series = null;
    this.requestUpdate = null;
  }

  paneViews(): readonly IPrimitivePaneView[] {
    return [
      {
        zOrder: () => "bottom",
        renderer: () => ({
          draw: (target: RenderTarget) =>
            target.useMediaCoordinateSpace(({ context: ctx, mediaSize }) => {
              const w = mediaSize.width;
              ctx.fillStyle = this.colors.tint;
              ctx.fillRect(0, 0, w, mediaSize.height);
              const s = this.series;
              if (!s) return;
              const y100 = s.priceToCoordinate(100);
              const yTop = s.priceToCoordinate(this.top);
              const yBot = s.priceToCoordinate(this.bottom);
              const y0 = s.priceToCoordinate(0);
              if (y100 == null || yTop == null || yBot == null || y0 == null) return;
              ctx.fillStyle = this.colors.hot;
              ctx.fillRect(0, y100, w, yTop - y100);
              ctx.fillStyle = this.colors.band;
              ctx.fillRect(0, yTop, w, yBot - yTop);
              ctx.fillStyle = this.colors.cold;
              ctx.fillRect(0, yBot, w, y0 - yBot);
            }),
        }),
      },
    ];
  }
}
