import type { Drawing } from "./types";

// Onde os desenhos ficam salvos: no banco (Neon/Postgres), por usuário,
// através de /api/drawings. O resto do app só conhece load/save.
export interface DrawingStore {
  load(symbol: string): Promise<Drawing[]>;
  save(symbol: string, drawings: Drawing[]): Promise<void>;
}

// Chave antiga, de quando os desenhos ficavam só no navegador.
const legacyKey = (symbol: string) => `trade:drawings:${symbol}`;

function readLegacy(symbol: string): Drawing[] {
  try {
    const raw = localStorage.getItem(legacyKey(symbol));
    return raw ? (JSON.parse(raw) as Drawing[]) : [];
  } catch {
    return [];
  }
}

function goToLogin(res: Response) {
  // Sessão expirou: recarrega a página e o proxy leva para o login.
  if (res.status === 401) window.location.reload();
}

// Salvamentos em fila: o último sempre chega por último ao servidor.
let queue: Promise<void> = Promise.resolve();

export const apiDrawingStore: DrawingStore = {
  async load(symbol) {
    const res = await fetch(`/api/drawings?symbol=${encodeURIComponent(symbol)}`, { cache: "no-store" });
    if (!res.ok) {
      goToLogin(res);
      throw new Error(`Falha ao carregar desenhos (${res.status})`);
    }
    const drawings = (await res.json()) as Drawing[];

    // Primeira vez no servidor: traz o que estava salvo neste navegador.
    const legacy = readLegacy(symbol);
    if (drawings.length === 0 && legacy.length > 0) {
      await this.save(symbol, legacy);
      localStorage.removeItem(legacyKey(symbol));
      return legacy;
    }
    return drawings;
  },

  save(symbol, drawings) {
    const body = JSON.stringify(drawings);
    queue = queue.then(async () => {
      const res = await fetch(`/api/drawings?symbol=${encodeURIComponent(symbol)}`, {
        method: "PUT",
        headers: { "Content-Type": "application/json" },
        body,
      });
      if (!res.ok) {
        goToLogin(res);
        console.error("Falha ao salvar desenhos", res.status);
      }
    });
    return queue;
  },
};
