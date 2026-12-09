import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState, type ReactNode } from "react";
import { applyCommand, createInitialSession, type GameCommand, type SessionState } from "../domain";
import { ADMIN_UID, getDeviceId, sessionIdFromPath } from "./config";
import { dueSystemCommands, dutiesFor, type SessionRole } from "../remote/stationDuties";
import { ensureAnonymousUser, firebaseIsConfigured, getFirebaseServices } from "../firebase/client";
import { createStationGateway, startStationRuntime, type AudioSignal, type StationGateway } from "../firebase/stationGateway";
import { controlCommandFromGameCommand, newControlCommandId, parseControlRecord, type ControlCommandRecord, type ControlCommandType } from "../remote/controlProtocol";
import { newPairingNonce, readPairingFragment, stationPairingView, withoutFragment, type ControlPairingView, type StationPairingView } from "../remote/pairing";
import type { SessionSnapshot } from "../remote/sessionStore";
import type { DisplayAudioStatus } from "../audio/audioLink";
import { executeStationAudio } from "../audio/stationAudioBridge";

interface SessionContextValue {
  state: SessionState;
  dispatch: (command: GameCommand) => SessionState;
  reset: () => void;
  isLocalPrototype: boolean;
  deviceId: string;
  connectionError: string | null;
  role: SessionRole;
  controlPairing: ControlPairingView | null;
  stationPairing: StationPairingView | null;
  controlCommands: ControlCommandRecord[];
  stationAudioStatus: DisplayAudioStatus | null;
  openControlPairing: () => Promise<void>;
  confirmControlPairing: () => Promise<void>;
  refuseControlPairing: () => Promise<void>;
  revokeControl: () => Promise<void>;
  submitStationControl: (type: ControlCommandType, payload?: Record<string, unknown>) => Promise<string>;
  publishStationAudioStatus: (status: DisplayAudioStatus) => Promise<void>;
  stationEmergency: (action: "pause" | "resume" | "mute" | "release") => Promise<void>;
}

const SessionContext = createContext<SessionContextValue | null>(null);

function storageKey(sessionId: string): string {
  return `hv:session:${sessionId}`;
}

function loadInitial(sessionId: string): SessionState {
  try {
    const stored = localStorage.getItem(storageKey(sessionId));
    if (stored) return JSON.parse(stored) as SessionState;
  } catch {
    // Dados locais inválidos não devem impedir o início da oficina.
  }
  return createInitialSession(sessionId, ADMIN_UID);
}

function roleFromPath(): SessionRole {
  const first = window.location.pathname.split("/").filter(Boolean)[0];
  if (first === "station") return "station";
  if (first === "control") return "control";
  if (first === "admin") return "admin";
  if (first === "team") return "team";
  return "display";
}

function sectorIdFromPath(): string | undefined {
  const parts = window.location.pathname.split("/").filter(Boolean);
  return parts[0] === "team" ? parts[2] : undefined;
}

function hasSessionRoute(): boolean {
  const first = window.location.pathname.split("/").filter(Boolean)[0];
  return ["station", "control", "admin", "display", "team", "audio"].includes(first);
}

function sortedControlRecords(raw: Record<string, unknown>): ControlCommandRecord[] {
  return Object.values(raw)
    .map((value) => parseControlRecord(value))
    .filter((result): result is { ok: true; value: ControlCommandRecord } => result.ok)
    .map((result) => result.value)
    .sort((a, b) => b.createdAt - a.createdAt || b.id.localeCompare(a.id));
}

function audioSignalFromStatus(status: DisplayAudioStatus): AudioSignal {
  return {
    unlocked: status.status === "running",
    status: status.status,
    silentByChoice: status.silentByChoice,
    mix: status.mix,
    paused: status.paused,
    halted: status.halted,
    finished: status.finished,
    missingAssets: status.missingAssets,
  };
}

export function SessionProvider({ children }: { children: ReactNode }) {
  const sessionId = useMemo(() => sessionIdFromPath(), []);
  const role = useMemo(roleFromPath, []);
  const routeSectorId = useMemo(sectorIdFromPath, []);
  // A página inicial é um lançador, não uma tela da sessão `demo`. Sem esta distinção o Provider
  // tentava conectar antes de renderizar o botão “Abrir Estação” e deixava o usuário preso.
  const remoteMode = import.meta.env.MODE !== "test" && import.meta.env.VITE_DATA_MODE === "firebase" && hasSessionRoute();
  const [state, setState] = useState<SessionState>(() => loadInitial(sessionId));
  const [ready, setReady] = useState(!remoteMode);
  const [deviceId, setDeviceId] = useState(() => remoteMode ? "remote-pending" : getDeviceId());
  const [connectionError, setConnectionError] = useState<string | null>(null);
  const [stationSnapshot, setStationSnapshot] = useState<SessionSnapshot | null>(null);
  const [pairingNow, setPairingNow] = useState(() => Date.now());
  const [controlPairing, setControlPairing] = useState<ControlPairingView | null>(remoteMode && (role === "control" || role === "admin") ? { kind: "unpaired" } : null);
  const [controlCommands, setControlCommands] = useState<ControlCommandRecord[]>([]);
  const [stationAudioStatus, setStationAudioStatus] = useState<DisplayAudioStatus | null>(null);
  const stateRef = useRef(state);
  const channelRef = useRef<BroadcastChannel | null>(null);
  const gatewayRef = useRef<StationGateway | null>(null);
  const stationEpochRef = useRef<number | null>(null);
  const stationRunRef = useRef<string | null>(null);
  const teamQueueRef = useRef(Promise.resolve());

  const acceptState = useCallback((incoming: SessionState, force = false) => {
    if (!force && incoming.version <= stateRef.current.version) return;
    stateRef.current = incoming;
    setState(incoming);
  }, []);

  useEffect(() => {
    if (remoteMode) return;
    const channel = new BroadcastChannel(`hv:session:${sessionId}`);
    channelRef.current = channel;
    channel.onmessage = (event: MessageEvent<{ state: SessionState; force?: boolean }>) => {
      if (event.data?.state) acceptState(event.data.state, event.data.force);
    };
    const onStorage = (event: StorageEvent) => {
      if (event.key !== storageKey(sessionId) || !event.newValue) return;
      try {
        acceptState(JSON.parse(event.newValue) as SessionState);
      } catch {
        // Ignora escrita externa incompleta.
      }
    };
    window.addEventListener("storage", onStorage);
    return () => {
      channel.close();
      channelRef.current = null;
      window.removeEventListener("storage", onStorage);
    };
  }, [acceptState, remoteMode, sessionId]);

  useEffect(() => {
    if (!remoteMode) return;
    let cancelled = false;
    let unsubscribeState: (() => void) | undefined;
    let unsubscribeSession: (() => void) | undefined;
    let unsubscribeControl: (() => void) | undefined;
    let unsubscribeAudio: (() => void) | undefined;
    let disconnectPresence: (() => Promise<void>) | undefined;
    let runtimeStop: (() => void) | undefined;
    let pairingClock: number | undefined;
    let waitingClock: number | undefined;

    const fail = (cause: unknown) => {
      if (cancelled) return;
      setConnectionError(cause instanceof Error ? cause.message : "Falha ao conectar a sessão remota.");
    };

    const connect = async () => {
      try {
        if (!firebaseIsConfigured()) throw new Error("Modo Firebase ativo, mas as variáveis VITE_FIREBASE_* não foram configuradas.");
        const services = getFirebaseServices();
        const user = await ensureAnonymousUser(services.auth);
        if (cancelled) return;
        setDeviceId(user.uid);
        const gateway = createStationGateway({ db: services.database, sessionId, uid: user.uid });
        gatewayRef.current = gateway;

        if (role === "station") {
          let snapshot: SessionSnapshot;
          try {
            snapshot = await gateway.read();
          } catch {
            const created = await gateway.createSession();
            if (!created.ok) throw new Error("Não foi possível criar a sessão da Estação.");
            snapshot = await gateway.read();
          }
          if (snapshot.station.ownerUid !== user.uid) throw new Error("Esta sessão pertence a outra Estação. Use a recuperação explícita ou escolha outro identificador.");
          acceptState(snapshot.state, true);
          stationEpochRef.current = snapshot.station.epoch;
          stationRunRef.current = snapshot.run;
          setStationSnapshot(snapshot);
          unsubscribeSession = gateway.subscribeSession((incoming) => {
            setStationSnapshot(incoming);
            // `subscribeSession` também dispara quando mudam heartbeat, presença e áudio.
            // Reaplicar o mesmo estado nessas atualizações fazia a TV publicar outro status de
            // áudio, receber a própria publicação e entrar num ciclo de renderizações. A versão
            // só muda em comandos do jogo; o `run` cobre a exceção do reinício, cuja versão volta
            // a 1 e portanto pode ser menor que a anterior.
            const runChanged = stationRunRef.current !== incoming.run;
            stationRunRef.current = incoming.run;
            if (runChanged || incoming.state.version !== stateRef.current.version) acceptState(incoming.state, true);
            setConnectionError(null);
          }, fail);
          // Libera a tela para montar o motor de áudio antes de esvaziar uma fila que possa conter
          // comandos de som. Sem isso, a Estação esperaria um motor que o React ainda não montou.
          setReady(true);
          const runtime = await startStationRuntime({
            gateway,
            effects: {
              audio: async (action) => {
                const status = await executeStationAudio(action);
                const ok = await gateway.setAudioStatus(snapshot.station.epoch, audioSignalFromStatus(status));
                if (!ok) throw new Error("A Estação não conseguiu publicar o estado do áudio.");
              },
            },
            onError: fail,
            onSuperseded: () => {
              setReady(false);
              fail(new Error("Esta Estação foi substituída por outra."));
            },
          });
          if (runtime.status !== "running") throw new Error("Esta Estação não é mais a proprietária da sessão.");
          runtimeStop = runtime.stop;
          disconnectPresence = await gateway.connectPresence("station");
          return;
        }

        let receivedState = false;
        unsubscribeState = gateway.subscribeState((incoming) => {
          receivedState = true;
          acceptState(incoming, true);
          setReady(true);
          setConnectionError(null);
        }, fail);

        if (role === "control" || role === "admin") {
          const code = readPairingFragment(window.location.hash);
          if (code) {
            const result = await gateway.pair.request({ uid: user.uid, code, nonce: newPairingNonce() });
            window.history.replaceState(null, "", withoutFragment(window.location.href));
            if (!result.ok) setConnectionError(result.message);
          }
          const refreshPairing = async () => {
            if (cancelled) return;
            const view = await gateway.readControlPairingView();
            setControlPairing(view);
            if (view.kind === "paired" && !unsubscribeControl) {
              unsubscribeControl = gateway.subscribeOwnControlCommands((records) => setControlCommands(sortedControlRecords(records)), fail);
              // As regras só aceitam presença de Controle depois que a Estação confirma o
              // pareamento. Registrar antes abortava a leitura do QR no Firebase real.
              if (!disconnectPresence) disconnectPresence = await gateway.connectPresence("control");
            } else if (view.kind !== "paired" && unsubscribeControl) {
              unsubscribeControl();
              unsubscribeControl = undefined;
              setControlCommands([]);
              if (disconnectPresence) {
                await disconnectPresence();
                disconnectPresence = undefined;
              }
            }
          };
          await refreshPairing();
          pairingClock = window.setInterval(() => void refreshPairing().catch(fail), 750);
          unsubscribeAudio = gateway.subscribeAudioStatus(setStationAudioStatus, fail);
        } else {
          disconnectPresence = await gateway.connectPresence(role === "team" ? "team" : "display", role === "team" ? routeSectorId : undefined);
        }

        waitingClock = window.setTimeout(() => {
          if (!cancelled && !receivedState) setConnectionError("Aguardando a Estação criar esta sessão.");
        }, 5_000);
      } catch (cause) {
        setReady(false);
        fail(cause);
      }
    };
    void connect();
    return () => {
      cancelled = true;
      if (pairingClock !== undefined) window.clearInterval(pairingClock);
      if (waitingClock !== undefined) window.clearTimeout(waitingClock);
      unsubscribeState?.();
      unsubscribeSession?.();
      unsubscribeControl?.();
      unsubscribeAudio?.();
      runtimeStop?.();
      void disconnectPresence?.();
      gatewayRef.current?.dispose();
      gatewayRef.current = null;
      stationEpochRef.current = null;
      stationRunRef.current = null;
    };
  }, [acceptState, remoteMode, role, routeSectorId, sessionId]);

  const publish = useCallback((next: SessionState, force = false) => {
    stateRef.current = next;
    setState(next);
    localStorage.setItem(storageKey(sessionId), JSON.stringify(next));
    channelRef.current?.postMessage({ state: next, force });
  }, [sessionId]);

  const submitStationControl = useCallback(async (type: ControlCommandType, payload: Record<string, unknown> = {}) => {
    const gateway = gatewayRef.current;
    if (!gateway) throw new Error("O enlace com a Estação ainda não está pronto.");
    const snapshot = await gateway.read();
    const id = newControlCommandId();
    const result = await gateway.submitControl({ id, by: gateway.uid, epoch: snapshot.station.epoch, run: snapshot.run, type, payload });
    if (result === "denied") throw new Error("A Estação recusou este pedido. Confira o pareamento e tente novamente.");
    return id;
  }, []);

  const publishStationAudioStatus = useCallback(async (status: DisplayAudioStatus) => {
    const gateway = gatewayRef.current;
    const epoch = stationEpochRef.current;
    if (!gateway || epoch === null || role !== "station") return;
    const ok = await gateway.setAudioStatus(epoch, audioSignalFromStatus(status));
    if (!ok) throw new Error("Não foi possível atualizar o estado de áudio da Estação.");
  }, [role]);

  const stationEmergency = useCallback(async (action: "pause" | "resume" | "mute" | "release") => {
    const gateway = gatewayRef.current;
    const epoch = stationEpochRef.current;
    if (!gateway || epoch === null || role !== "station") throw new Error("O painel de emergência só funciona na Estação ativa.");
    if (action === "mute" || action === "release") {
      const status = await executeStationAudio({ type: action === "mute" ? "stop-all" : "release", id: `emergency-${action}-${crypto.randomUUID()}` });
      await publishStationAudioStatus(status);
      return;
    }
    for (let attempt = 0; attempt < 3; attempt += 1) {
      const snapshot = await gateway.read();
      const command: GameCommand = action === "pause"
        ? { type: "PAUSE_GLOBAL", actor: { kind: "admin", uid: gateway.uid }, reason: "Intervenção emergencial na Estação", nowMs: gateway.serverNow() }
        : { type: "RESUME_GLOBAL", actor: { kind: "admin", uid: gateway.uid }, nowMs: gateway.serverNow() };
      const next = applyCommand(snapshot.state, command);
      if (next === snapshot.state) return;
      const result = await gateway.commit({ writerUid: gateway.uid, writeEpoch: epoch, state: { expectedVersion: snapshot.state.version, next } });
      if (result.ok) return;
      if (result.reason === "not-owner" || result.reason === "stale-epoch") throw new Error("Esta Estação foi substituída.");
    }
    throw new Error("A base recebeu outra atualização ao mesmo tempo. Tente novamente.");
  }, [publishStationAudioStatus, role]);

  const dispatch = useCallback((command: GameCommand) => {
    if (remoteMode) {
      if (!ready) throw new Error(connectionError || "A sessão remota ainda está conectando.");
      const gateway = gatewayRef.current;
      if (!gateway) throw new Error("O enlace remoto ainda não está pronto.");
      if (command.actor.kind === "team") {
        const id = `team-${crypto.randomUUID()}`;
        teamQueueRef.current = teamQueueRef.current
          .then(async () => {
            const result = await gateway.submitTeam({ id, command });
            if (result === "denied") throw new Error("A Estação recusou o pedido da equipe.");
            const status = await gateway.waitTeamCommand(id);
            if (status === "error") throw new Error("A Estação não conseguiu aplicar o pedido da equipe.");
          })
          .catch((cause) => setConnectionError(cause instanceof Error ? cause.message : "Falha ao enviar comando da equipe."));
      } else if (role === "control" || role === "admin") {
        const request = controlCommandFromGameCommand(command);
        if (!request) throw new Error("Este comando pertence exclusivamente à Estação ou às equipes.");
        void submitStationControl(request.type, request.payload).catch((cause) => setConnectionError(cause instanceof Error ? cause.message : "Falha ao registrar comando administrativo."));
      } else {
        throw new Error("Somente o Controle pareado pode enviar comandos administrativos.");
      }
      return stateRef.current;
    }
    const next = applyCommand(stateRef.current, command);
    if (next !== stateRef.current) publish(next);
    return next;
  }, [connectionError, publish, ready, remoteMode, role, submitStationControl]);

  // No modo remoto, o runtime da Estação executa estes eventos. O React não cria um segundo motor.
  const systemTicks = useMemo(() => remoteMode ? [] : dutiesFor(role, { remote: false }).systemTicks, [role, remoteMode]);
  const lastTickRef = useRef<{ key: string; atMs: number } | null>(null);
  useEffect(() => {
    const watching = systemTicks.length > 0 && ((state.phase === "OPENING" && state.clock.status === "running") || (state.phase === "DIAGNOSTIC" && !state.contactArmed));
    if (!watching) return;
    const fire = () => {
      const current = stateRef.current;
      const nowMs = Date.now();
      const [command] = dueSystemCommands(current, nowMs, systemTicks);
      if (!command) return;
      const key = `${command.type}:${current.version}`;
      const last = lastTickRef.current;
      if (last && last.key === key && nowMs - last.atMs < 2_000) return;
      lastTickRef.current = { key, atMs: nowMs };
      try {
        dispatch(command);
      } catch {
        // O domínio recusou; a próxima verificação reavalia com o estado atual.
      }
    };
    fire();
    const interval = window.setInterval(fire, 250);
    return () => window.clearInterval(interval);
  }, [dispatch, systemTicks, state.phase, state.clock.status, state.clock.startedAtMs, state.contactArmed]);

  const reset = useCallback(() => {
    if (remoteMode) {
      if (role !== "control" && role !== "admin") {
        setConnectionError("Somente o Controle pareado pode reiniciar a sessão.");
        return;
      }
      void submitStationControl("RESET_SESSION").catch((cause) => setConnectionError(cause instanceof Error ? cause.message : "Falha ao reiniciar a sessão remota."));
      return;
    }
    const next = createInitialSession(sessionId, ADMIN_UID);
    publish(next, true);
  }, [publish, remoteMode, role, sessionId, submitStationControl]);

  const stationCall = useCallback(async (action: "open" | "confirm" | "refuse" | "revoke") => {
    const gateway = gatewayRef.current;
    const snapshot = stationSnapshot;
    if (!gateway || !snapshot) throw new Error("A Estação ainda está inicializando.");
    const caller = { by: gateway.uid, epoch: snapshot.station.epoch };
    const result = action === "open" ? await gateway.pair.open(caller)
      : action === "confirm" ? await gateway.pair.confirm(caller)
        : action === "refuse" ? await gateway.pair.refuse(caller)
          : await gateway.pair.revoke(caller);
    if (!result.ok) throw new Error(result.message);
  }, [stationSnapshot]);

  useEffect(() => {
    if (role !== "station") return;
    const clock = window.setInterval(() => setPairingNow(Date.now()), 1_000);
    return () => window.clearInterval(clock);
  }, [role]);

  const stationPairing = stationSnapshot ? stationPairingView(stationSnapshot, pairingNow) : null;

  if (remoteMode && !ready) {
    return <main className="launcher"><section className="panel"><p className="eyebrow">Horizonte Vermelho · sessão {sessionId}</p><h1>Conectando à base</h1><p>{connectionError || "Autenticando o terminal e sincronizando o estado da missão…"}</p><div className="launcher__actions"><button className="button" onClick={() => window.location.reload()}>Tentar novamente</button>{role === "display" && connectionError && <a className="button button--primary" href={`/station/${sessionId}`}>Abrir Estação e criar a sessão</a>}</div></section></main>;
  }

  return (
    <SessionContext.Provider value={{
      state,
      dispatch,
      reset,
      isLocalPrototype: !remoteMode,
      deviceId,
      connectionError,
      role,
      controlPairing,
      stationPairing,
      controlCommands,
      stationAudioStatus,
      openControlPairing: () => stationCall("open"),
      confirmControlPairing: () => stationCall("confirm"),
      refuseControlPairing: () => stationCall("refuse"),
      revokeControl: () => stationCall("revoke"),
      submitStationControl,
      publishStationAudioStatus,
      stationEmergency,
    }}>
      {children}
    </SessionContext.Provider>
  );
}

export function useSession(): SessionContextValue {
  const context = useContext(SessionContext);
  if (!context) throw new Error("useSession precisa estar dentro de SessionProvider.");
  return context;
}

/** Componentes puros e pranchas de teste podem funcionar fora de uma sessão montada. */
export function useOptionalSession(): SessionContextValue | null {
  return useContext(SessionContext);
}
