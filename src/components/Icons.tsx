// Ícones em traço (SVG inline), desenhados numa grade de 24 px.
type P = { size?: number; className?: string };

const svg = ({ size = 18, className }: P) => ({
  width: size, height: size, viewBox: "0 0 24 24", fill: "none", stroke: "currentColor",
  strokeWidth: 1.6, strokeLinecap: "round" as const, strokeLinejoin: "round" as const, "aria-hidden": true, className,
});

export const Icon = {
  cursor: (p: P = {}) => <svg {...svg(p)}><path d="M5.5 3.5l13 7.2-5.6 1.7-1.8 5.9z" /></svg>,
  trend: (p: P = {}) => <svg {...svg(p)}><path d="M5 19L19 5" /><circle cx="5" cy="19" r="1.7" /><circle cx="19" cy="5" r="1.7" /></svg>,
  extended: (p: P = {}) => <svg {...svg(p)}><path d="M2.5 21.5l19-19" /><circle cx="8.5" cy="15.5" r="1.7" /><circle cx="15.5" cy="8.5" r="1.7" /></svg>,
  horizontal: (p: P = {}) => <svg {...svg(p)}><path d="M3 12h18" /><circle cx="12" cy="12" r="1.7" /></svg>,
  ray: (p: P = {}) => <svg {...svg(p)}><path d="M6.5 12H21" /><circle cx="5" cy="12" r="1.7" /></svg>,
  fib: (p: P = {}) => <svg {...svg(p)}><path d="M3 5h18M3 9.5h18M3 14h18M3 19h18" strokeOpacity=".55" /><path d="M6 19L18 5" /></svg>,
  ruler: (p: P = {}) => <svg {...svg(p)}><rect x="3.5" y="5.5" width="17" height="13" rx="2" /><path d="M12 15V9M9.5 11.5L12 9l2.5 2.5" /></svg>,
  text: (p: P = {}) => <svg {...svg(p)}><path d="M5 6.5V5h14v1.5M12 5v14M9.5 19h5" /></svg>,
  magnet: (p: P = {}) => <svg {...svg(p)}><path d="M6 4v7.5a6 6 0 0 0 12 0V4" /><path d="M6 8h3.5M14.5 8H18" /></svg>,
  trash: (p: P = {}) => <svg {...svg(p)}><path d="M4.5 7h15M9.5 7V4.5h5V7M6.5 7l.9 12.5h9.2L17.5 7" /><path d="M10.5 11v5M13.5 11v5" /></svg>,
  search: (p: P = {}) => <svg {...svg(p)}><circle cx="11" cy="11" r="6.5" /><path d="M20 20l-4.2-4.2" /></svg>,
  indicators: (p: P = {}) => <svg {...svg(p)}><path d="M3 17.5l5.2-6 4 4L21 5.5" /><path d="M16 5.5h5v5" /></svg>,
  bell: (p: P = {}) => <svg {...svg(p)}><path d="M6 16.5V11a6 6 0 0 1 12 0v5.5l1.5 1.5h-15z" /><path d="M10 20.5a2.2 2.2 0 0 0 4 0" /></svg>,
  bellOff: (p: P = {}) => <svg {...svg(p)}><path d="M8.5 5.6A6 6 0 0 1 18 11v4M6 11v5.5L4.5 18H16" /><path d="M10 20.5a2.2 2.2 0 0 0 4 0M3 3l18 18" /></svg>,
  plus: (p: P = {}) => <svg {...svg(p)}><path d="M12 5v14M5 12h14" /></svg>,
  close: (p: P = {}) => <svg {...svg(p)}><path d="M6 6l12 12M18 6L6 18" /></svg>,
  chevronDown: (p: P = {}) => <svg {...svg(p)}><path d="M6 9.5l6 6 6-6" /></svg>,
  check: (p: P = {}) => <svg {...svg(p)}><path d="M5 12.5l4.5 4.5L19 7.5" /></svg>,
  sun: (p: P = {}) => <svg {...svg(p)}><circle cx="12" cy="12" r="4" /><path d="M12 2.5v2M12 19.5v2M2.5 12h2M19.5 12h2M5.3 5.3l1.4 1.4M17.3 17.3l1.4 1.4M5.3 18.7l1.4-1.4M17.3 6.7l1.4-1.4" /></svg>,
  moon: (p: P = {}) => <svg {...svg(p)}><path d="M20 14.5A8 8 0 0 1 9.5 4a8 8 0 1 0 10.5 10.5z" /></svg>,
  logout: (p: P = {}) => <svg {...svg(p)}><path d="M14 4.5h4.5a1.5 1.5 0 0 1 1.5 1.5v12a1.5 1.5 0 0 1-1.5 1.5H14" /><path d="M10 8l-4 4 4 4M6 12h10" /></svg>,
  warning: (p: P = {}) => <svg {...svg(p)}><path d="M12 4l9 15.5H3z" /><path d="M12 10v4M12 17v.01" /></svg>,
  mail: (p: P = {}) => <svg {...svg(p)}><rect x="3.5" y="5.5" width="17" height="13" rx="2" /><path d="M4 7l8 6 8-6" /></svg>,
  pause: (p: P = {}) => <svg {...svg(p)}><path d="M9 6v12M15 6v12" /></svg>,
  play: (p: P = {}) => <svg {...svg(p)}><path d="M8 5.5v13l10-6.5z" /></svg>,
  sliders: (p: P = {}) => <svg {...svg(p)}><path d="M4 7h10M18 7h2M4 17h4M12 17h8" /><circle cx="16" cy="7" r="2" /><circle cx="10" cy="17" r="2" /></svg>,
  clock: (p: P = {}) => <svg {...svg(p)}><circle cx="12" cy="12" r="8.5" /><path d="M12 7.5V12l3 2" /></svg>,
  eye: (p: P = {}) => <svg {...svg(p)}><path d="M2.5 12S6 5.5 12 5.5 21.5 12 21.5 12 18 18.5 12 18.5 2.5 12 2.5 12z" /><circle cx="12" cy="12" r="2.8" /></svg>,
  eyeOff: (p: P = {}) => <svg {...svg(p)}><path d="M4 4l16 16M10 5.7A9.7 9.7 0 0 1 12 5.5c6 0 9.5 6.5 9.5 6.5a17 17 0 0 1-3 3.7M6.5 7.6A16.6 16.6 0 0 0 2.5 12S6 18.5 12 18.5a9.3 9.3 0 0 0 4-.9" /><path d="M9.9 10a2.8 2.8 0 0 0 4 4" /></svg>,
  lock: (p: P = {}) => <svg {...svg(p)}><rect x="5" y="10.5" width="14" height="10" rx="2" /><path d="M8 10.5V8a4 4 0 0 1 8 0v2.5" /></svg>,
  user: (p: P = {}) => <svg {...svg(p)}><circle cx="12" cy="8.5" r="3.5" /><path d="M5 20a7 7 0 0 1 14 0" /></svg>,
  logo: ({ size = 22 }: P = {}) => (
    <svg width={size} height={size} viewBox="0 0 24 24" fill="none" aria-hidden="true">
      <rect x="2" y="2" width="20" height="20" rx="6" fill="var(--t-accent)" />
      <path d="M8 6.5v2.5M8 15v2.5M16 6.5v1.5M16 13.5v4" stroke="#fff" strokeWidth="1.6" strokeLinecap="round" />
      <rect x="6.25" y="9" width="3.5" height="6" rx="1" fill="#fff" />
      <rect x="14.25" y="8" width="3.5" height="5.5" rx="1" fill="#fff" fillOpacity=".7" />
    </svg>
  ),
};
