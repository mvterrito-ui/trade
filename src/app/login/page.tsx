"use client";

import { useRouter } from "next/navigation";
import { useState } from "react";
import { Icon } from "@/components/Icons";
import { IconButton, btn } from "@/components/ui";
import { useTheme } from "@/lib/useTheme";

// Gráfico decorativo de fundo: sempre o mesmo desenho (gerador com semente fixa).
function backdrop() {
  let seed = 7;
  const rnd = () => ((seed = (seed * 16807) % 2147483647) / 2147483647);
  const candles: { x: number; o: number; c: number; h: number; l: number }[] = [];
  let p = 420;
  for (let i = 0; i < 96; i++) {
    const drift = Math.sin(i / 11) * 5 - 1.2;
    const o = p;
    const c = o + drift + (rnd() - 0.5) * 26;
    const h = Math.max(o, c) + rnd() * 12;
    const l = Math.min(o, c) - rnd() * 12;
    candles.push({ x: i * 15 + 8, o, c, h, l });
    p = c;
  }
  // média móvel simples para a linha
  const ma = candles.map((_, i) => {
    const w = candles.slice(Math.max(0, i - 9), i + 1);
    return w.reduce((s, k) => s + k.c, 0) / w.length;
  });
  return { candles, ma };
}
const BG = backdrop();

export default function LoginPage() {
  const router = useRouter();
  const [theme, setTheme] = useTheme();
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [show, setShow] = useState(false);

  async function onSubmit(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const form = new FormData(e.currentTarget);
    setBusy(true);
    setError(null);
    const res = await fetch("/api/auth/login", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ email: form.get("email"), password: form.get("password") }),
    }).catch(() => null);
    if (res?.ok) {
      router.replace("/");
      router.refresh();
      return;
    }
    const body = await res?.json().catch(() => null);
    setError(body?.error ?? "Não foi possível entrar. Tente de novo.");
    setBusy(false);
  }

  const field =
    "peer h-11 w-full rounded-xl border border-line bg-raised pl-10 pr-3 text-sm text-fg outline-none transition-colors placeholder:text-fg-4 hover:border-line-strong focus:border-accent focus:ring-4 focus:ring-accent-soft";

  return (
    <main className="relative flex h-full items-center justify-center overflow-hidden px-4">
      {/* Fundo: grade e gráfico decorativo */}
      <svg aria-hidden="true" className="absolute inset-0 h-full w-full" preserveAspectRatio="xMidYMid slice" viewBox="0 0 1440 800">
        <defs>
          <pattern id="grid" width="48" height="48" patternUnits="userSpaceOnUse">
            <path d="M48 0H0V48" fill="none" stroke="var(--t-line)" strokeWidth="1" />
          </pattern>
          <linearGradient id="fade" x1="0" x2="0" y1="0" y2="1">
            <stop offset="0" stopColor="var(--t-app)" stopOpacity="0" />
            <stop offset="1" stopColor="var(--t-app)" stopOpacity="0.9" />
          </linearGradient>
        </defs>
        <rect width="1440" height="800" fill="url(#grid)" />
        <g transform="translate(0 0)" opacity="0.55">
          {BG.candles.map((k, i) => {
            const up = k.c >= k.o;
            const color = up ? "var(--t-up)" : "var(--t-down)";
            return (
              <g key={i}>
                <line x1={k.x} x2={k.x} y1={k.h} y2={k.l} stroke={color} strokeWidth="1.2" />
                <rect x={k.x - 4.5} y={Math.min(k.o, k.c)} width="9" height={Math.max(Math.abs(k.c - k.o), 1.5)} rx="1" fill={color} />
              </g>
            );
          })}
          <polyline
            points={BG.ma.map((v, i) => `${BG.candles[i].x},${v}`).join(" ")}
            fill="none"
            stroke="var(--t-accent)"
            strokeWidth="1.6"
            strokeLinejoin="round"
          />
        </g>
        <rect width="1440" height="800" fill="url(#fade)" />
      </svg>

      <div className="absolute right-4 top-4">
        <IconButton label={theme === "dark" ? "Mudar para tema claro" : "Mudar para tema escuro"} onClick={() => setTheme(theme === "dark" ? "light" : "dark")}>
          {theme === "dark" ? <Icon.sun size={18} /> : <Icon.moon size={18} />}
        </IconButton>
      </div>

      <div className="relative w-full max-w-[380px]">
        <div className="mb-6 flex items-center justify-center gap-2.5">
          <Icon.logo size={32} />
          <span className="text-2xl font-semibold tracking-tight text-fg">Trade</span>
        </div>

        <form onSubmit={onSubmit} className="glass-strong flex flex-col gap-4 rounded-2xl p-7">
          <div className="mb-1">
            <h1 className="text-base font-semibold text-fg">Entrar</h1>
            <p className="mt-1 text-[13px] text-fg-3">Use o e-mail e a senha da sua conta.</p>
          </div>

          <label className="flex flex-col gap-1.5 text-xs font-medium text-fg-2">
            E-mail
            <span className="relative">
              <input name="email" type="email" required autoComplete="email" autoFocus placeholder="voce@exemplo.com" className={field} />
              <Icon.mail size={17} className="pointer-events-none absolute left-3.5 top-1/2 -translate-y-1/2 text-fg-3 peer-focus:text-accent" />
            </span>
          </label>

          <label className="flex flex-col gap-1.5 text-xs font-medium text-fg-2">
            Senha
            <span className="relative">
              <input name="password" type={show ? "text" : "password"} required autoComplete="current-password" className={`${field} pr-11`} />
              <Icon.lock size={17} className="pointer-events-none absolute left-3.5 top-1/2 -translate-y-1/2 text-fg-3 peer-focus:text-accent" />
              <button
                type="button"
                onClick={() => setShow((v) => !v)}
                aria-label={show ? "Esconder senha" : "Mostrar senha"}
                className="absolute right-1.5 top-1/2 flex h-8 w-8 -translate-y-1/2 items-center justify-center rounded-lg text-fg-3 hover:bg-hover hover:text-fg"
              >
                {show ? <Icon.eyeOff size={17} /> : <Icon.eye size={17} />}
              </button>
            </span>
          </label>

          {error && (
            <p role="alert" className="flex items-center gap-2 rounded-lg border border-down/25 bg-down/10 px-3 py-2 text-[13px] text-down">
              <Icon.warning size={15} className="shrink-0" /> {error}
            </p>
          )}

          <button type="submit" disabled={busy} className={`${btn.primary} mt-1 h-11 rounded-xl text-sm`}>
            {busy ? "Entrando" : "Entrar"}
          </button>
        </form>

        <p className="mt-5 text-center text-xs text-fg-3">Acesso restrito. As contas são criadas pelo administrador.</p>
      </div>
    </main>
  );
}
