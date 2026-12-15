"use client";

import dynamic from "next/dynamic";
import { useCallback, useEffect, useRef, useState } from "react";
import type { Interval } from "@/lib/binance";
import type { DrawingController } from "@/lib/drawings/controller";
import { SWATCHES, type Drawing, type ToolId } from "@/lib/drawings/types";
import { DEFAULT_SETTINGS, type RsiSettings, type Settings } from "@/lib/settings";
import { SYMBOLS, formatValue, isSymbolId, type SymbolId } from "@/lib/symbols";
import { Icon } from "./Icons";
import { IntervalPicker, SymbolPicker } from "./Pickers";
import { IconButton } from "./ui";
import { useTheme } from "@/lib/useTheme";
import AlertDialog from "./AlertDialog";
import AlertsPanel from "./AlertsPanel";
import IndicatorsPanel from "./IndicatorsPanel";
import Tip from "./Tip";
import Watchlist from "./Watchlist";

// O gráfico usa canvas e APIs do navegador: carrega só no cliente.
const Chart = dynamic(() => import("./Chart"), { ssr: false });
const CompareChart = dynamic(() => import("./CompareChart"), { ssr: false });

type ToolButton = { id: ToolId; label: string; hint: string; icon: (p: { size?: number }) => React.ReactElement; key?: string };

const TOOL_GROUPS: ToolButton[][] = [
  [{ id: "cursor", label: "Cursor", hint: "Selecionar e mover desenhos (Esc)", icon: Icon.cursor, key: "Esc" }],
  [
    { id: "trend", label: "Linha de tendência", hint: "2 cliques: início e fim", icon: Icon.trend },
    { id: "extended", label: "Linha estendida", hint: "Infinita para os dois lados (2 cliques)", icon: Icon.extended },
    { id: "horizontal", label: "Linha horizontal", hint: "1 clique no preço", icon: Icon.horizontal },
    { id: "hray", label: "Raio horizontal", hint: "Sai do ponto para a direita (1 clique)", icon: Icon.ray },
  ],
  [
    { id: "fib", label: "Retração de Fibonacci", hint: "Clique no fundo e depois no topo", icon: Icon.fib },
    { id: "ruler", label: "Régua: preço e %", hint: "Mede variação, barras e tempo (2 cliques)", icon: Icon.ruler },
  ],
  [{ id: "text", label: "Texto", hint: "1 clique; duplo clique para editar", icon: Icon.text }],
];

const LAST_VIEW = "trade:view"; // último ativo/timeframe aberto, neste navegador

function initialView(): { symbol: SymbolId; interval: Interval } {
  try {
    const v = JSON.parse(localStorage.getItem(LAST_VIEW) ?? "{}") as { symbol?: string; interval?: Interval };
    if (v.symbol && isSymbolId(v.symbol) && v.interval && SYMBOLS[v.symbol].intervals.includes(v.interval)) {
      return { symbol: v.symbol, interval: v.interval };
    }
  } catch {}
  return { symbol: "BTCUSDT", interval: "1h" };
}

export default function Terminal() {
  const [view, setView] = useState(initialView);
  const { symbol, interval } = view;
  const info = SYMBOLS[symbol];
  const [price, setPrice] = useState<number | null>(null);
  const [settings, setSettings] = useState<Settings>(DEFAULT_SETTINGS);
  const [panel, setPanel] = useState(false);
  const [alertOpen, setAlertOpen] = useState(false);
  const [alertsVersion, setAlertsVersion] = useState(0);
  const [tool, setTool] = useState<ToolId>("cursor");
  const [magnet, setMagnet] = useState(false);
  const [selected, setSelected] = useState<Drawing | null>(null);
  const controller = useRef<DrawingController | null>(null);
  const [me, setMe] = useState<{ name: string; email: string } | null>(null);
  const [theme, setTheme] = useTheme();

  useEffect(() => {
    fetch("/api/me")
      .then((r) => (r.ok ? r.json() : null))
      .then(setMe)
      .catch(() => {});
  }, []);

  // Preferências do usuário (níveis do RSI) vêm do banco.
  useEffect(() => {
    fetch("/api/settings")
      .then((r) => (r.ok ? (r.json() as Promise<Settings>) : null))
      .then((s) => s && setSettings(s))
      .catch(() => {});
  }, []);

  const saveTimer = useRef<ReturnType<typeof setTimeout> | undefined>(undefined);
  const changeRsi = (rsi: RsiSettings) => {
    const next = { ...settings, rsi };
    setSettings(next);
    clearTimeout(saveTimer.current);
    saveTimer.current = setTimeout(() => {
      fetch("/api/settings", { method: "PUT", headers: { "Content-Type": "application/json" }, body: JSON.stringify(next) }).catch(() => {});
    }, 400);
  };

  useEffect(() => {
    localStorage.setItem(LAST_VIEW, JSON.stringify(view));
  }, [view]);

  const pickSymbol = (s: SymbolId) => {
    if (s === symbol) return;
    const ivs = SYMBOLS[s].intervals;
    setPrice(null);
    setSelected(null);
    setView({ symbol: s, interval: ivs.includes(interval) ? interval : ivs.includes("1h") ? "1h" : ivs[0] });
  };
  const setTf = (iv: Interval) => setView((v) => ({ ...v, interval: iv }));

  const logout = async () => {
    await fetch("/api/auth/logout", { method: "POST" }).catch(() => {});
    window.location.reload();
  };

  const onPrice = useCallback(
    (p: number) => {
      setPrice(p);
      document.title = `${info.id} ${formatValue(p, info)} · Trade`;
    },
    [info],
  );
  const onToolDone = useCallback(() => setTool("cursor"), []);
  const onSelect = useCallback((d: Drawing | null) => setSelected(d), []);

  const clearAll = () => {
    if (window.confirm("Apagar todos os desenhos deste gráfico?")) controller.current?.clearAll();
  };

  const isCompare = info.kind === "compare";
  const divider = <span aria-hidden="true" className="mx-1 h-5 w-px bg-line" />;
  const toolBtn = (on: boolean) =>
    `flex h-9 w-9 items-center justify-center rounded-lg transition-colors ${on ? "bg-active text-accent" : "text-fg-3 hover:bg-hover hover:text-fg"}`;

  return (
    <div className="flex h-screen flex-col gap-1.5 p-1.5 text-[13px] text-fg-2">
      {/* Barra superior */}
      <header className="glass relative z-30 flex h-12 shrink-0 items-center gap-0.5 rounded-xl px-2">
        <div className="flex items-center gap-2 pl-1 pr-2">
          <Icon.logo size={24} />
          <span className="text-[15px] font-semibold tracking-tight text-fg">Trade</span>
        </div>
        {divider}
        <SymbolPicker value={symbol} onChange={pickSymbol} />
        {divider}
        <IntervalPicker value={interval} info={info} onChange={setTf} />
        {divider}
        <div className="relative">
          <Tip label="Indicadores" hint="EMAs, volume, RSI e RSI Levels" side="bottom">
            <button
              type="button"
              onClick={() => setPanel((p) => !p)}
              aria-expanded={panel}
              data-keep-open
              className={`flex h-8 items-center gap-2 rounded-lg px-2.5 font-medium transition-colors ${panel ? "bg-active text-accent" : "text-fg-2 hover:bg-hover hover:text-fg"}`}
            >
              <Icon.indicators size={17} /> <span className="hidden md:inline">Indicadores</span>
            </button>
          </Tip>
          {panel && <IndicatorsPanel rsi={settings.rsi} onChange={changeRsi} onClose={() => setPanel(false)} />}
        </div>
        <Tip label="Criar alerta" hint={isCompare ? "Este gráfico não tem alertas" : `Para ${symbol}, com aviso por e-mail`} side="bottom">
          <button
            type="button"
            onClick={() => setAlertOpen(true)}
            disabled={isCompare}
            className="flex h-8 items-center gap-2 rounded-lg px-2.5 font-medium text-fg-2 transition-colors hover:bg-hover hover:text-fg disabled:text-fg-4 disabled:hover:bg-transparent"
          >
            <Icon.bell size={17} /> <span className="hidden md:inline">Alerta</span>
          </button>
        </Tip>
        <div className="flex-1" />
        <Tip label={theme === "dark" ? "Tema claro" : "Tema escuro"} side="bottom">
          <IconButton label={theme === "dark" ? "Mudar para tema claro" : "Mudar para tema escuro"} onClick={() => setTheme(theme === "dark" ? "light" : "dark")}>
            {theme === "dark" ? <Icon.sun size={18} /> : <Icon.moon size={18} />}
          </IconButton>
        </Tip>
        {me && (
          <>
            {divider}
            <div className="flex items-center gap-2 pl-1">
              <span
                className="flex h-7 w-7 items-center justify-center rounded-full bg-accent-soft text-xs font-semibold text-accent ring-1 ring-inset ring-accent/25"
                title={me.email}
                aria-hidden="true"
              >
                {me.name.charAt(0).toUpperCase()}
              </span>
              <span className="hidden text-[13px] font-medium text-fg md:inline">{me.name}</span>
              <Tip label="Sair" side="bottom">
                <IconButton label="Sair" onClick={logout}>
                  <Icon.logout size={18} />
                </IconButton>
              </Tip>
            </div>
          </>
        )}
      </header>

      <div className="flex min-h-0 flex-1 gap-1.5">
        {/* Ferramentas de desenho */}
        <nav
          aria-label="Ferramentas de desenho"
          inert={isCompare}
          title={isCompare ? "Desenhos não disponíveis no gráfico de comparação" : undefined}
          className={`glass relative z-20 flex w-12 shrink-0 flex-col items-center gap-0.5 rounded-xl py-1.5 ${isCompare ? "pointer-events-none opacity-35" : ""}`}
        >
          {TOOL_GROUPS.map((group, gi) => (
            <div key={gi} className="flex flex-col items-center gap-0.5">
              {gi > 0 && <div className="my-1 h-px w-6 bg-line" />}
              {group.map((t) => (
                <Tip key={t.id} label={t.label} hint={t.hint}>
                  <button
                    type="button"
                    aria-label={t.label}
                    aria-pressed={tool === t.id}
                    onClick={() => setTool(tool === t.id ? "cursor" : t.id)}
                    className={toolBtn(tool === t.id)}
                  >
                    <t.icon size={19} />
                  </button>
                </Tip>
              ))}
            </div>
          ))}
          <div className="my-1 h-px w-6 bg-line" />
          <Tip label={`Ímã ${magnet ? "(ligado)" : "(desligado)"}`} hint="Pontos grudam na máxima, mínima, abertura ou fechamento">
            <button type="button" aria-label="Ímã" aria-pressed={magnet} onClick={() => setMagnet((m) => !m)} className={toolBtn(magnet)}>
              <Icon.magnet size={19} />
            </button>
          </Tip>
          <Tip label="Apagar todos os desenhos" hint={`Só deste gráfico (${symbol}); pede confirmação`}>
            <button
              type="button"
              aria-label="Apagar todos os desenhos"
              onClick={clearAll}
              className="flex h-9 w-9 items-center justify-center rounded-lg text-fg-3 transition-colors hover:bg-hover hover:text-down"
            >
              <Icon.trash size={19} />
            </button>
          </Tip>
        </nav>

        {/* Gráfico */}
        <main className="relative min-w-0 flex-1 overflow-hidden rounded-xl border border-line bg-canvas">
          {isCompare ? (
            <CompareChart key={`${symbol}:${interval}`} info={info} interval={interval} theme={theme} onPrice={onPrice} />
          ) : (
          <Chart
            info={info}
            interval={interval}
            theme={theme}
            rsiLevels={settings.rsi}
            tool={tool}
            magnet={magnet}
            onPrice={onPrice}
            onToolDone={onToolDone}
            onSelect={onSelect}
            controllerRef={controller}
            onOpenRsiLevels={() => setPanel(true)}
          />
          )}

          {/* Barra flutuante do desenho selecionado */}
          {selected && (
            <div className="glass-strong absolute right-[84px] top-2.5 z-20 flex items-center gap-1 rounded-xl p-1.5">
              {selected.type !== "fib" && selected.type !== "ruler" &&
                SWATCHES.map((c) => (
                  <button
                    key={c}
                    type="button"
                    aria-label={`Cor ${c}`}
                    aria-pressed={selected.color === c}
                    onClick={() => controller.current?.setSelectedColor(c)}
                    className={`h-6 w-6 rounded-md ring-offset-2 ring-offset-canvas transition-shadow ${selected.color === c ? "ring-2 ring-accent" : "ring-1 ring-inset ring-black/10 hover:ring-line-strong"}`}
                    style={{ background: theme === "light" && c.toLowerCase() === "#e6e8ee" ? "#0f172a" : c }}
                  />
                ))}
              <span aria-hidden="true" className="mx-1 h-5 w-px bg-line" />
              <IconButton label="Apagar desenho (Delete)" onClick={() => controller.current?.deleteSelected()} danger size="sm">
                <Icon.trash size={16} />
              </IconButton>
            </div>
          )}
        </main>

        {/* Painel lateral */}
        <aside className="glass hidden w-[296px] shrink-0 flex-col overflow-hidden rounded-xl lg:flex">
          <div className="flex h-11 shrink-0 items-center justify-between px-4">
            <h2 className="text-[13px] font-semibold text-fg">Lista de observação</h2>
          </div>
          <div className="min-h-0 flex-1 overflow-y-auto">
            <Watchlist active={symbol} livePrice={price} onPick={pickSymbol} />
            <AlertsPanel refreshKey={alertsVersion} onNew={() => setAlertOpen(true)} />
          </div>
        </aside>
      </div>

      {alertOpen && (
        <AlertDialog
          symbol={symbol}
          interval={interval}
          price={price}
          onClose={() => setAlertOpen(false)}
          onCreated={() => setAlertsVersion((v) => v + 1)}
        />
      )}
    </div>
  );
}
