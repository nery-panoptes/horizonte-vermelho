import { onChildAdded, onDisconnect, onValue, push, ref, remove, runTransaction, serverTimestamp, set, update, type Unsubscribe } from "firebase/database";
import { applyCommand, createInitialSession, type GameCommand, type SessionState } from "../domain";
import { ensureAnonymousUser, getFirebaseServices } from "./client";
import { hydrateRemoteSession } from "./hydrate";

export interface CommandEnvelope {
  id: string;
  command: GameCommand;
  submittedBy: string;
  submittedAt: object;
  status: "pending" | "processing" | "done" | "error";
  error?: string;
}

function statePath(sessionId: string): string {
  return `sessions/${sessionId}/state`;
}

export { hydrateRemoteSession };

export function subscribeRemoteSession(sessionId: string, listener: (state: SessionState) => void): Unsubscribe {
  const { database } = getFirebaseServices();
  return onValue(ref(database, statePath(sessionId)), (snapshot) => {
    if (snapshot.exists()) listener(hydrateRemoteSession(snapshot.val() as SessionState));
  });
}

export async function createRemoteSession(state: SessionState): Promise<void> {
  const { auth, database } = getFirebaseServices();
  if (!auth.currentUser || auth.currentUser.uid !== state.adminUid) throw new Error("A sessão remota só pode ser criada pelo administrador autenticado.");
  await set(ref(database, statePath(state.id)), state);
}

export async function ensureRemoteAdminSession(sessionId: string): Promise<{ state: SessionState; uid: string; isOwner: boolean }> {
  const { auth, database } = getFirebaseServices();
  const user = await ensureAnonymousUser(auth);
  const result = await runTransaction(ref(database, statePath(sessionId)), (current: SessionState | null) => {
    return current ?? createInitialSession(sessionId, user.uid);
  });
  if (!result.snapshot.exists()) throw new Error("Não foi possível abrir ou criar a sessão remota.");
  const state = hydrateRemoteSession(result.snapshot.val() as SessionState);
  return { state, uid: user.uid, isOwner: state.adminUid === user.uid };
}

export async function dispatchRemoteAdminCommand(sessionId: string, command: GameCommand): Promise<SessionState> {
  const { auth, database } = getFirebaseServices();
  if (!auth.currentUser) throw new Error("Comando administrativo remoto não autorizado.");
  const result = await runTransaction(ref(database, statePath(sessionId)), (current: SessionState | null) => {
    if (!current) return;
    const hydrated = hydrateRemoteSession(current);
    if (hydrated.adminUid !== auth.currentUser?.uid) return;
    if (command.actor.kind === "team") return;
    if (command.actor.kind === "admin" && command.actor.uid !== auth.currentUser?.uid) return;
    return applyCommand(hydrated, command);
  });
  if (!result.committed || !result.snapshot.exists()) throw new Error("O comando administrativo não foi confirmado pelo servidor.");
  return result.snapshot.val() as SessionState;
}

export async function enqueueTeamCommand(sessionId: string, command: GameCommand): Promise<string> {
  if (command.actor.kind !== "team") throw new Error("A fila pública aceita somente comandos de equipe.");
  const { database } = getFirebaseServices();
  const user = await ensureAnonymousUser();
  if (command.actor.deviceId !== user.uid) throw new Error("O identificador do aparelho precisa ser o UID anônimo autenticado.");
  const commandRef = push(ref(database, `sessions/${sessionId}/commands`));
  const id = commandRef.key;
  if (!id) throw new Error("Não foi possível gerar o identificador do comando.");
  const envelope: CommandEnvelope = { id, command, submittedBy: user.uid, submittedAt: serverTimestamp(), status: "pending" };
  await set(commandRef, envelope);
  return id;
}

export function startAdminCommandProcessor(sessionId: string, onError?: (error: Error) => void): Unsubscribe {
  const { auth, database } = getFirebaseServices();
  if (!auth.currentUser) throw new Error("O processador exige administrador autenticado.");
  const commandsRef = ref(database, `sessions/${sessionId}/commands`);
  let processing = Promise.resolve();
  return onChildAdded(commandsRef, (snapshot) => {
    processing = processing.then(async () => {
    const commandRef = snapshot.ref;
    try {
      const claim = await runTransaction(commandRef, (current: CommandEnvelope | null) => {
        if (!current || current.status !== "pending") return;
        return { ...current, status: "processing" };
      });
      if (!claim.committed || !claim.snapshot.exists()) return;
      const envelope = claim.snapshot.val() as CommandEnvelope;
      await runTransaction(ref(database, statePath(sessionId)), (current: SessionState | null) => {
        if (!current) return;
        return applyCommand(hydrateRemoteSession(current), envelope.command);
      });
      await update(commandRef, { status: "done", processedAt: serverTimestamp() });
    } catch (cause) {
      const error = cause instanceof Error ? cause : new Error("Falha ao processar comando remoto.");
      await update(commandRef, { status: "error", error: error.message, processedAt: serverTimestamp() });
      onError?.(error);
    }
    });
  });
}

export async function resetRemoteSession(sessionId: string): Promise<SessionState> {
  const { auth, database } = getFirebaseServices();
  if (!auth.currentUser) throw new Error("Somente o administrador pode reiniciar a sessão remota.");
  const result = await runTransaction(ref(database, statePath(sessionId)), (current: SessionState | null) => {
    if (!current || current.adminUid !== auth.currentUser?.uid) return;
    return createInitialSession(sessionId, current.adminUid);
  });
  if (!result.committed || !result.snapshot.exists()) throw new Error("A reinicialização remota não foi confirmada.");
  await Promise.all([
    remove(ref(database, `sessions/${sessionId}/commands`)),
    remove(ref(database, `sessions/${sessionId}/presence`)),
  ]);
  return hydrateRemoteSession(result.snapshot.val() as SessionState);
}

export async function connectPresence(sessionId: string, role: "admin" | "display" | "team", sectorId?: string): Promise<() => Promise<void>> {
  const { database } = getFirebaseServices();
  const user = await ensureAnonymousUser();
  const presenceRef = ref(database, `sessions/${sessionId}/presence/${user.uid}`);
  await set(presenceRef, { role, sectorId: sectorId ?? null, online: true, lastSeen: serverTimestamp() });
  await onDisconnect(presenceRef).set({ role, sectorId: sectorId ?? null, online: false, lastSeen: serverTimestamp() });
  return async () => { await remove(presenceRef); };
}
