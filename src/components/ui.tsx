"use client";

import { useEffect, useRef, type ReactNode } from "react";
import { Icon } from "./Icons";

// Peças visuais compartilhadas: mesmo tamanho, raio e estados em toda a tela.

export const inputCls =
  "h-9 rounded-lg border border-line bg-raised px-3 text-[13px] text-fg tabular-nums outline-none transition-colors placeholder:text-fg-4 hover:border-line-strong focus:border-accent focus:ring-2 focus:ring-accent-soft";

export const btn = {
  primary:
    "inline-flex h-9 items-center justify-center gap-2 rounded-lg bg-accent px-4 text-[13px] font-semibold text-white shadow-sm transition-colors hover:bg-accent-hover disabled:opacity-60",
  secondary:
    "inline-flex h-9 items-center justify-center gap-2 rounded-lg border border-line bg-raised px-3.5 text-[13px] font-medium text-fg-2 transition-colors hover:border-line-strong hover:text-fg",
  ghost: "inline-flex h-9 items-center justify-center gap-2 rounded-lg px-3 text-[13px] font-medium text-fg-2 transition-colors hover:bg-hover hover:text-fg",
  small:
    "inline-flex h-7 items-center justify-center gap-1.5 rounded-md border border-line bg-raised px-2.5 text-xs font-medium text-fg-2 transition-colors hover:border-line-strong hover:text-fg",
};

/** Botão só de ícone (barra de ferramentas, fechar, apagar). */
export function IconButton({
  label, onClick, active, danger, size = "md", children, className = "",
}: {
  label: string; onClick?: () => void; active?: boolean; danger?: boolean; size?: "sm" | "md"; children: ReactNode; className?: string;
}) {
  const dim = size === "sm" ? "h-7 w-7 rounded-md" : "h-9 w-9 rounded-lg";
  const tone = active ? "bg-active text-accent" : `text-fg-3 hover:bg-hover ${danger ? "hover:text-down" : "hover:text-fg"}`;
  return (
    <button type="button" aria-label={label} aria-pressed={active} onClick={onClick} className={`flex items-center justify-center transition-colors ${dim} ${tone} ${className}`}>
      {children}
    </button>
  );
}

export function CloseButton({ onClick, label = "Fechar" }: { onClick: () => void; label?: string }) {
  return (
    <IconButton label={label} onClick={onClick} size="sm">
      <Icon.close size={16} />
    </IconButton>
  );
}

/** Fecha ao clicar fora ou apertar Esc. */
export function useDismiss(open: boolean, onClose: () => void) {
  const ref = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (!open) return;
    const down = (e: PointerEvent) => {
      const t = e.target as Element;
      // botões que abrem/alternam o próprio menu cuidam de si (data-keep-open)
      if (ref.current && !ref.current.contains(t) && !t.closest?.("[data-keep-open]")) onClose();
    };
    const key = (e: KeyboardEvent) => e.key === "Escape" && onClose();
    // registra no próximo ciclo para não fechar com o próprio clique que abriu
    const id = setTimeout(() => {
      document.addEventListener("pointerdown", down);
      document.addEventListener("keydown", key);
    }, 0);
    return () => {
      clearTimeout(id);
      document.removeEventListener("pointerdown", down);
      document.removeEventListener("keydown", key);
    };
  }, [open, onClose]);
  return ref;
}

/** Título de seção pequeno, em caixa alta. */
export function Eyebrow({ children, className = "" }: { children: ReactNode; className?: string }) {
  return <p className={`text-[11px] font-semibold uppercase tracking-[0.06em] text-fg-3 ${className}`}>{children}</p>;
}
