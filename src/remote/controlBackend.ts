import { canTransition, parseControlDraft, parseControlRecord, type ControlAck, type ControlCommandDraft, type ControlCommandRecord, type ControlStatus } from "./controlProtocol";

/**
 * Armazenamento da fila administrativa. A implementação em memória serve aos testes e espelha o
 * que as regras do Firebase vão impor (Checkpoint A4):
 *
 * - criar só se o id ainda não existe; repetir o id não muda nada (idempotente);
 * - todo registro nasce `pending`, sem confirmação, com carimbo do relógio do servidor;
 * - o status só avança pelas transições do protocolo;
 * - `done` e `error` exigem confirmação; `processing` não pode ter confirmação;
 * - quem pediu, o tipo e o conteúdo nunca mudam depois de criados.
 */

export type CreateOutcome = "created" | "duplicate";

export class ControlBackendError extends Error {
  constructor(public readonly code: "INVALID_DRAFT" | "INVALID_ACK", message: string) {
    super(message);
    this.name = "ControlBackendError";
  }
}

export interface ControlBackend {
  /** Cria o pedido se o id for novo. Rascunho inválido é recusado sem gravar nada. */
  create(draft: ControlCommandDraft): Promise<CreateOutcome>;
  get(id: string): Promise<ControlCommandRecord | null>;
  list(): Promise<ControlCommandRecord[]>;
  /** Recebe a fila inteira a cada mudança (e uma vez ao assinar). */
  subscribe(listener: (records: ControlCommandRecord[]) => void): () => void;
  /** Avança o status. Devolve `false` quando a transição é ilegal ou o pedido não existe. */
  transition(id: string, to: Exclude<ControlStatus, "pending">, ack?: ControlAck): Promise<boolean>;
  /** Apaga a fila (Reiniciar sessão). */
  clear(): Promise<void>;
}

export function createMemoryControlBackend(options: { now?: () => number } = {}): ControlBackend {
  const now = options.now ?? Date.now;
  const records = new Map<string, ControlCommandRecord>();
  const listeners = new Set<(records: ControlCommandRecord[]) => void>();

  const snapshot = (): ControlCommandRecord[] => [...records.values()].sort((a, b) => a.createdAt - b.createdAt || a.id.localeCompare(b.id)).map((record) => structuredClone(record));
  const notify = () => {
    if (listeners.size === 0) return;
    listeners.forEach((listener) => listener(snapshot()));
  };

  return {
    async create(draft) {
      const parsed = parseControlDraft(draft);
      if (!parsed.ok) throw new ControlBackendError("INVALID_DRAFT", parsed.message);
      if (records.has(parsed.value.id)) return "duplicate";
      records.set(parsed.value.id, { ...structuredClone(parsed.value), createdAt: now(), status: "pending" });
      notify();
      return "created";
    },
    async get(id) {
      const record = records.get(id);
      return record ? structuredClone(record) : null;
    },
    async list() {
      return snapshot();
    },
    subscribe(listener) {
      listeners.add(listener);
      listener(snapshot());
      return () => {
        listeners.delete(listener);
      };
    },
    async transition(id, to, ack) {
      const current = records.get(id);
      if (!current || !canTransition(current.status, to)) return false;
      const terminal = to === "done" || to === "error";
      if (terminal !== Boolean(ack)) return false;
      const next: ControlCommandRecord = { ...structuredClone(current), status: to };
      if (ack) next.ack = { ...ack };
      // A mesma validação de leitura garante que a confirmação tem formato e tamanho válidos.
      const checked = parseControlRecord(next);
      if (!checked.ok) throw new ControlBackendError("INVALID_ACK", checked.message);
      records.set(id, checked.value);
      notify();
      return true;
    },
    async clear() {
      records.clear();
      notify();
    },
  };
}
