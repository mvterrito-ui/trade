import "server-only";

// Cache em memória: cada fonte externa é consultada no máximo uma vez por período,
// não importa quantas abas estejam abertas. Se a fonte falhar, devolve o último dado bom.
type Entry<T> = { value: T; at: number; pending?: Promise<T> };
const store = new Map<string, Entry<unknown>>();

export async function cached<T>(key: string, ttlMs: number, load: () => Promise<T>): Promise<T> {
  const hit = store.get(key) as Entry<T> | undefined;
  const now = Date.now();
  if (hit && now - hit.at < ttlMs) return hit.value;
  if (hit?.pending) return hit.pending;

  const pending = load()
    .then((value) => {
      store.set(key, { value, at: Date.now() });
      return value;
    })
    .catch((err) => {
      if (hit) {
        store.set(key, { value: hit.value, at: hit.at });
        return hit.value; // dado antigo é melhor que nada
      }
      store.delete(key);
      throw err;
    });
  store.set(key, { value: hit?.value as T, at: hit?.at ?? 0, pending });
  return pending;
}
