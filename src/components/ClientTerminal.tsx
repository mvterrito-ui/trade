"use client";

import dynamic from "next/dynamic";

// A tela usa dados do navegador (último ativo aberto, gráfico em canvas): monta só no cliente.
const Terminal = dynamic(() => import("./Terminal"), {
  ssr: false,
  loading: () => <div className="h-screen" />,
});

export default function ClientTerminal() {
  return <Terminal />;
}
