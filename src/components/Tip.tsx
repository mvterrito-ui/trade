import type { ReactNode } from "react";

/** Legenda que aparece ao passar o mouse (ou focar com Tab). */
export default function Tip({ label, hint, side = "right", children }: { label: string; hint?: string; side?: "right" | "bottom"; children: ReactNode }) {
  const pos = side === "right" ? "left-full top-1/2 ml-2.5 -translate-y-1/2" : "left-1/2 top-full mt-2 -translate-x-1/2";
  return (
    <span className="group/tip relative inline-flex">
      {children}
      <span
        role="tooltip"
        className={`glass-strong pointer-events-none absolute z-50 whitespace-nowrap rounded-lg px-2.5 py-1.5 text-xs font-medium text-fg opacity-0 transition-opacity delay-200 duration-150 group-hover/tip:opacity-100 group-focus-within/tip:opacity-100 group-has-[[aria-expanded=true]]/tip:hidden ${pos}`}
      >
        {label}
        {hint && <span className="mt-0.5 block text-[11px] font-normal text-fg-3">{hint}</span>}
      </span>
    </span>
  );
}
