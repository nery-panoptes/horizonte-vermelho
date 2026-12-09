/**
 * Ambiente mínimo de navegador para renderizar telas React em node com `react-dom/server`.
 * Só armazenamento e endereço: efeitos não rodam na renderização estática.
 */
class MemoryStorage {
  private map = new Map<string, string>();
  get length() { return this.map.size; }
  getItem(key: string) { return this.map.has(key) ? this.map.get(key)! : null; }
  setItem(key: string, value: string) { this.map.set(key, String(value)); }
  removeItem(key: string) { this.map.delete(key); }
  clear() { this.map.clear(); }
  key(index: number) { return [...this.map.keys()][index] ?? null; }
}

export const memoryLocal = new MemoryStorage();
export const memorySession = new MemoryStorage();
const fakeLocation = { pathname: "/" };

Object.defineProperty(globalThis, "localStorage", { value: memoryLocal, configurable: true, writable: true });
Object.defineProperty(globalThis, "sessionStorage", { value: memorySession, configurable: true, writable: true });
if (typeof (globalThis as { window?: unknown }).window === "undefined") {
  Object.defineProperty(globalThis, "window", { value: globalThis, configurable: true, writable: true });
}
Object.defineProperty(globalThis, "location", { value: fakeLocation, configurable: true, writable: true });

export function setPath(pathname: string) {
  fakeLocation.pathname = pathname;
}
