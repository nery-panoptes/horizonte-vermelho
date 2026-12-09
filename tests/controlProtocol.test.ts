import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { PHASE_DURATIONS_MS } from "../src/app/config";
import { DEFAULT_MIX } from "../src/audio/preferences";
import { applyCommand, createInitialSession, DomainError, openingRun, type GameCommand, type SessionState, type TeamActor } from "../src/domain";
import { ControlBackendError, createMemoryControlBackend } from "../src/remote/controlBackend";
import {
  ACK_GENERIC_ERROR,
  ACK_MESSAGE_MAX_LENGTH,
  canTransition,
  controlCommandFromGameCommand,
  CONTROL_COMMAND_TYPES,
  CONTROL_STATUS_LABELS,
  GAME_CONTROL_TYPES,
  NO_ACTIVE_TERMINAL_MESSAGE,
  STATION_CONTROL_TYPES,
  ackErrorMessage,
  invalidatesPairing,
  isControlCommandId,
  requiresConfirmation,
  isTerminalStatus,
  newControlCommandId,
  parseControlCommand,
  parseControlDraft,
  parseControlRecord,
  stationRejection,
  toStationAction,
  type ControlAck,
  type ControlCommand,
  type ControlCommandDraft,
  type ControlStatus,
} from "../src/remote/controlProtocol";

const STATION_UID = "station-uid";
const CONTROLLER_UID = "controller-uid";

function command(type: string, payload?: unknown): ControlCommand {
  const parsed = parseControlCommand(type, payload);
  if (!parsed.ok) throw new Error(`comando recusado: ${parsed.message}`);
  return parsed.value;
}

function draft(overrides: Partial<ControlCommandDraft> = {}): ControlCommandDraft {
  return { id: newControlCommandId(), by: CONTROLLER_UID, epoch: 1, run: "run-1", type: "PAUSE_GLOBAL", payload: { reason: "Dúvida dos participantes" }, ...overrides };
}

function gameCommand(control: ControlCommand, nowMs = 5_000, state: SessionState = createInitialSession("s-base", STATION_UID)): GameCommand {
  const action = toStationAction("ctl-test", control, { uid: STATION_UID, nowMs, state });
  if (action.kind !== "game") throw new Error("esperava comando do jogo");
  return action.command;
}

const ack = (overrides: Partial<ControlAck> = {}): ControlAck => ({ at: 10, message: "Executado pela Estação.", stateVersion: 2, writeEpoch: 1, ...overrides });

describe("ids da fila administrativa", () => {
  it("gera ids únicos, seguros como chave do Realtime Database", () => {
    const ids = new Set(Array.from({ length: 200 }, () => newControlCommandId()));
    expect(ids.size).toBe(200);
    for (const id of ids) expect(isControlCommandId(id)).toBe(true);
  });

  it("recusa ids curtos ou com caracteres proibidos em chaves", () => {
    for (const bad of ["", "ctl-", "ctl-abc", "ctl-aaaaaaaaaaaaaaaa/x", "ctl-aaaaaaaaaaaaaaaa.x", "cmd-aaaaaaaaaaaaaaaaaaaa", 12]) expect(isControlCommandId(bad)).toBe(false);
  });
});

describe("lista de comandos permitidos ao controle", () => {
  it("aceita todos os comandos que a mesa administrativa usa hoje", () => {
    const used: Array<[string, unknown]> = [
      ["ENTER_PHASE", { phase: "WARMUP" }],
      ["START_DIRECTED_OPENING", undefined],
      ["PAUSE_GLOBAL", { reason: "Dúvida dos participantes" }],
      ["RESUME_GLOBAL", undefined],
      ["RESUME_GLOBAL", { addTimeMs: 60_000 }],
      ["ADJUST_TIME", { deltaMs: 60_000, reason: "Ajuste pedagógico" }],
      ["ADJUST_RESOURCE", { resource: "oxygen", delta: -5, reason: "Intervenção administrativa" }],
      ["TRANSFER_LEADER", { sectorId: "life_support", participantId: "p2", reason: "Troca de porta-voz no mesmo terminal" }],
      ["PREPARE_DEVICE_TRANSFER", { sectorId: "life_support", participantId: "p2", reason: "Transferência para outro aparelho" }],
      ["REMOVE_PARTICIPANT", { participantId: "p1", reason: "Remoção administrativa" }],
      ["RESET_SECTOR", { sectorId: "energy", reason: "Reinicialização administrativa" }],
      ["SKIP_MISSION", { sectorId: "energy", missionId: "EN-D01·DIA-1", reason: "Falha técnica" }],
      ["MARK_DIAGNOSTIC_COMPLETE", { sectorId: "biohabitat" }],
      ["SET_RADAR_RESTORED", { restored: true }],
      ["ARM_CONTACT", undefined],
      ["TRIGGER_CONTACT", undefined],
      ["RESOLVE_VOTE", undefined],
      ["COMPLETE_HIPATIA", { solved: false }],
      ["SET_OPENING_SCENE", { runId: "opening-3", elapsedMs: 19_500 }],
      ["COMPLETE_OPENING", { runId: "opening-3" }],
      ["SKIP_OPENING", { runId: "opening-3" }],
      ["RESTART_OPENING", { runId: "opening-3" }],
      ["AUDIO_SET_MIX", { mix: DEFAULT_MIX }],
      ["AUDIO_TEST", { channel: "alarms" }],
      ["AUDIO_STOP_ALL", undefined],
      ["AUDIO_RELEASE", undefined],
      ["AUDIO_REQUEST_STATUS", undefined],
      ["RESET_SESSION", undefined],
    ];
    for (const [type, payload] of used) expect(parseControlCommand(type, payload), type).toMatchObject({ ok: true });
    expect(new Set(used.map(([type]) => type)).size).toBe(CONTROL_COMMAND_TYPES.length);
  });

  it("recusa comandos de equipe e comandos automáticos da Estação", () => {
    for (const type of ["REGISTER_LEADER", "ADD_PARTICIPANT", "CLAIM_LEADER_DEVICE", "SUBMIT_RESPONSE", "CAST_VOTE", "EVALUATE_CONTACT", "QUALQUER", undefined]) {
      expect(parseControlCommand(type, {}), String(type)).toEqual({ ok: false, message: "Comando não permitido para o controle." });
    }
  });

  it("aceita conteúdo ausente como vazio, porque o Realtime Database não guarda objetos vazios", () => {
    expect(parseControlCommand("ARM_CONTACT", undefined)).toEqual({ ok: true, value: { type: "ARM_CONTACT", payload: {} } });
    expect(parseControlCommand("RESET_SESSION", null)).toEqual({ ok: true, value: { type: "RESET_SESSION", payload: {} } });
  });
});

describe("validação estrita do conteúdo", () => {
  it("recusa ator, relógio e durações enviados pelo celular", () => {
    expect(parseControlCommand("PAUSE_GLOBAL", { reason: "x", actor: { kind: "admin", uid: "intruso" } }).ok).toBe(false);
    expect(parseControlCommand("PAUSE_GLOBAL", { reason: "x", nowMs: 1 }).ok).toBe(false);
    expect(parseControlCommand("ENTER_PHASE", { phase: "WARMUP", durationMs: 1 }).ok).toBe(false);
    expect(parseControlCommand("SKIP_OPENING", { runId: "r", diagnosticDurationMs: 1 }).ok).toBe(false);
    expect(parseControlCommand("TRIGGER_CONTACT", { force: true }).ok).toBe(false);
    expect(parseControlCommand("RESOLVE_VOTE", { extra: 1 }).ok).toBe(false);
  });

  it("limita acréscimos de tempo e ajustes de recurso", () => {
    expect(parseControlCommand("RESUME_GLOBAL", { addTimeMs: 0 }).ok).toBe(false);
    expect(parseControlCommand("RESUME_GLOBAL", { addTimeMs: -60_000 }).ok).toBe(false);
    expect(parseControlCommand("RESUME_GLOBAL", { addTimeMs: 600_000 }).ok).toBe(true);
    expect(parseControlCommand("RESUME_GLOBAL", { addTimeMs: 601_000 }).ok).toBe(false);
    expect(parseControlCommand("RESUME_GLOBAL", { addTimeMs: 1_500 }).ok).toBe(false);
    expect(parseControlCommand("ADJUST_TIME", { deltaMs: -60_000, reason: "Ajuste" }).ok).toBe(true);
    expect(parseControlCommand("ADJUST_TIME", { deltaMs: Number.NaN, reason: "Ajuste" }).ok).toBe(false);
    expect(parseControlCommand("ADJUST_RESOURCE", { resource: "oxygen", delta: 101, reason: "x" }).ok).toBe(false);
    expect(parseControlCommand("ADJUST_RESOURCE", { resource: "oxygen", delta: 0.5, reason: "x" }).ok).toBe(false);
    expect(parseControlCommand("ADJUST_RESOURCE", { resource: "ouro", delta: 5, reason: "x" }).ok).toBe(false);
  });

  it("exige motivo legível e curto; o motivo da pausa chega aparado", () => {
    expect(parseControlCommand("PAUSE_GLOBAL", { reason: "   " })).toEqual({ ok: false, message: "Informe o motivo da pausa (até 200 caracteres)." });
    expect(parseControlCommand("PAUSE_GLOBAL", { reason: "x".repeat(201) }).ok).toBe(false);
    expect(parseControlCommand("PAUSE_GLOBAL", { reason: "  Dúvida  " })).toEqual({ ok: true, value: { type: "PAUSE_GLOBAL", payload: { reason: "Dúvida" } } });
  });

  it("recusa fase, setor, canal e identificadores inválidos", () => {
    expect(parseControlCommand("ENTER_PHASE", { phase: "LOBBY" }).ok).toBe(false);
    expect(parseControlCommand("RESET_SECTOR", { sectorId: "kitchen", reason: "x" }).ok).toBe(false);
    expect(parseControlCommand("AUDIO_TEST", { channel: "narrativa" }).ok).toBe(false);
    expect(parseControlCommand("REMOVE_PARTICIPANT", { participantId: "a/b", reason: "x" }).ok).toBe(false);
    expect(parseControlCommand("SKIP_OPENING", { runId: "" }).ok).toBe(false);
  });

  it("exige a mixagem completa e dentro da faixa, sem corrigir em silêncio", () => {
    expect(parseControlCommand("AUDIO_SET_MIX", { mix: { ...DEFAULT_MIX, master: 1.2 } }).ok).toBe(false);
    const { phi: _phi, ...incomplete } = DEFAULT_MIX;
    expect(parseControlCommand("AUDIO_SET_MIX", { mix: incomplete }).ok).toBe(false);
    expect(parseControlCommand("AUDIO_SET_MIX", { mix: { ...DEFAULT_MIX, phiMode: "alto" } }).ok).toBe(false);
    expect(parseControlCommand("AUDIO_SET_MIX", { mix: { ...DEFAULT_MIX, extra: 1 } }).ok).toBe(false);
  });
});

describe("tradução para a Estação", () => {
  it("remove ator, relógio, durações e aparelho antes de atravessar o celular", () => {
    const admin = { kind: "admin" as const, uid: CONTROLLER_UID };
    expect(controlCommandFromGameCommand({ type: "ENTER_PHASE", actor: admin, phase: "WARMUP", durationMs: 123, nowMs: 999 })).toEqual({ type: "ENTER_PHASE", payload: { phase: "WARMUP" } });
    expect(controlCommandFromGameCommand({ type: "TRANSFER_LEADER", actor: admin, sectorId: "energy", participantId: "p2", newDeviceId: "telefone-secreto", reason: "Troca", nowMs: 999 })).toEqual({ type: "TRANSFER_LEADER", payload: { sectorId: "energy", participantId: "p2", reason: "Troca" } });
    expect(controlCommandFromGameCommand({ type: "TRIGGER_CONTACT", actor: admin, force: true, durationMs: 9, nowMs: 999 })).toEqual({ type: "TRIGGER_CONTACT", payload: {} });
  });

  it("não permite que comandos de equipe ou automáticos entrem na fila administrativa", () => {
    const team: TeamActor = { kind: "team", sectorId: "energy", deviceId: "phone-energy" };
    expect(controlCommandFromGameCommand({ type: "CAST_VOTE", actor: team, decision: "WELCOME", nowMs: 10 })).toBeNull();
    expect(controlCommandFromGameCommand({ type: "COMPLETE_OPENING", actor: { kind: "system" }, runId: "opening-1", diagnosticDurationMs: 10, nowMs: 10 })).toBeNull();
  });

  it("o ator é a Estação e o relógio é o da Estação, nunca os do celular", () => {
    const result = gameCommand(command("PAUSE_GLOBAL", { reason: "Dúvida" }), 42_000);
    expect(result).toEqual({ type: "PAUSE_GLOBAL", actor: { kind: "admin", uid: STATION_UID }, reason: "Dúvida", nowMs: 42_000 });
  });

  it("durações canônicas: credenciamento e contato sem relógio, abertura 90 s e diagnóstico após pular", () => {
    expect(gameCommand(command("ENTER_PHASE", { phase: "WARMUP" }))).toMatchObject({ durationMs: 0 });
    expect(gameCommand(command("ENTER_PHASE", { phase: "OPENING" }))).toMatchObject({ durationMs: PHASE_DURATIONS_MS.OPENING });
    expect(gameCommand(command("SKIP_OPENING", { runId: "r" }))).toMatchObject({ diagnosticDurationMs: PHASE_DURATIONS_MS.DIAGNOSTIC });
    expect(gameCommand(command("TRIGGER_CONTACT"))).not.toHaveProperty("durationMs");
    expect(gameCommand(command("ENTER_PHASE", { phase: "FINISHED" }))).not.toHaveProperty("durationMs");
  });

  it("preserva a ordem da oficina: aula → credenciamento → abertura, sem atalho", () => {
    const at = (ms: number) => ms;
    let state = createInitialSession("s-ordem", STATION_UID);
    expect(state.phase).toBe("SETUP");
    expect(() => applyCommand(state, gameCommand(command("ENTER_PHASE", { phase: "OPENING" }), at(1)))).toThrow(DomainError);
    state = applyCommand(state, gameCommand(command("ENTER_PHASE", { phase: "WARMUP" }), at(1)));
    expect(state.phase).toBe("WARMUP");
    expect(state.clock).toMatchObject({ status: "idle", durationMs: 0 });
    state = applyCommand(state, gameCommand(command("ENTER_PHASE", { phase: "OPENING" }), at(2)));
    expect(state.phase).toBe("OPENING");
    state = applyCommand(state, gameCommand(command("SKIP_OPENING", { runId: openingRun(state)!.runId }), at(3)));
    expect(state.phase).toBe("DIAGNOSTIC");
  });

  it("só a injeção do UID da Estação torna o comando válido no domínio", () => {
    const state = createInitialSession("s-ator", STATION_UID);
    const asPhone: GameCommand = { type: "ENTER_PHASE", actor: { kind: "admin", uid: CONTROLLER_UID }, phase: "WARMUP", durationMs: 12 * 60_000, nowMs: 5_000 };
    expect(() => applyCommand(state, asPhone)).toThrow(/administrador/);
    expect(applyCommand(state, gameCommand(command("ENTER_PHASE", { phase: "WARMUP" }))).phase).toBe("WARMUP");
  });

  it("comandos de áudio e o reinício completo não viram comando do jogo", () => {
    const station = { uid: STATION_UID, nowMs: 1, state: createInitialSession("s-audio", STATION_UID) };
    expect(toStationAction("ctl-a", command("AUDIO_STOP_ALL"), station)).toEqual({ kind: "audio", audio: { type: "stop-all", id: "ctl-a" } });
    expect(toStationAction("ctl-b", command("AUDIO_TEST", { channel: "phi" }), station)).toEqual({ kind: "audio", audio: { type: "test", id: "ctl-b", channel: "phi" } });
    expect(toStationAction("ctl-d", command("AUDIO_REQUEST_STATUS"), station)).toEqual({ kind: "audio", audio: { type: "request-status", id: "ctl-d" } });
    expect(toStationAction("ctl-c", command("RESET_SESSION"), station)).toEqual({ kind: "reset-session" });
  });
});

describe("pareamento e ações destrutivas", () => {
  it("só Reiniciar sessão desfaz o pareamento; pausa, retomada, abertura e fase mantêm o controle", () => {
    expect(invalidatesPairing("RESET_SESSION")).toBe(true);
    for (const type of CONTROL_COMMAND_TYPES.filter((item) => item !== "RESET_SESSION")) expect(invalidatesPairing(type), type).toBe(false);
  });

  it("marca as ações sensíveis que exigirão confirmação explícita no painel", () => {
    expect(requiresConfirmation(command("RESET_SESSION"))).toBe(true);
    expect(requiresConfirmation(command("SKIP_OPENING", { runId: "r" }))).toBe(true);
    expect(requiresConfirmation(command("ENTER_PHASE", { phase: "FINISHED" }))).toBe(true);
    expect(requiresConfirmation(command("TRANSFER_LEADER", { sectorId: "energy", participantId: "p1", reason: "x" }))).toBe(true);
    expect(requiresConfirmation(command("PREPARE_DEVICE_TRANSFER", { sectorId: "energy", participantId: "p1", reason: "x" }))).toBe(true);
    expect(requiresConfirmation(command("SKIP_MISSION", { sectorId: "energy", missionId: "EN-D01", reason: "x" }))).toBe(true);
    expect(requiresConfirmation(command("ENTER_PHASE", { phase: "WARMUP" }))).toBe(false);
    expect(requiresConfirmation(command("PAUSE_GLOBAL", { reason: "x" }))).toBe(false);
  });
});

describe("transferências de liderança", () => {
  const lifeLeader: TeamActor = { kind: "team", sectorId: "life_support", deviceId: "phone-life" };
  const energyLeader: TeamActor = { kind: "team", sectorId: "energy", deviceId: "phone-energy" };
  const reason = "Troca de porta-voz no mesmo terminal";

  /** Vida com líder p1 no terminal `phone-life` e tripulante p2; Energia com líder e1. */
  function crewedSession(): SessionState {
    let state = createInitialSession("s-lider", STATION_UID);
    state = applyCommand(state, { type: "REGISTER_LEADER", actor: lifeLeader, participantId: "p1", name: "Lia", nowMs: 0 });
    state = applyCommand(state, { type: "ADD_PARTICIPANT", actor: lifeLeader, participantId: "p2", name: "Rui", nowMs: 1 });
    state = applyCommand(state, { type: "REGISTER_LEADER", actor: energyLeader, participantId: "e1", name: "Eva", nowMs: 2 });
    return state;
  }

  function stationAction(control: ControlCommand, state: SessionState, nowMs = 9_000) {
    return toStationAction("ctl-lider", control, { uid: STATION_UID, nowMs, state });
  }

  it("troca de líder no mesmo terminal: a Estação usa o terminal ativo do setor", () => {
    const state = crewedSession();
    const action = stationAction(command("TRANSFER_LEADER", { sectorId: "life_support", participantId: "p2", reason }), state);
    expect(action).toEqual({ kind: "game", command: { type: "TRANSFER_LEADER", actor: { kind: "admin", uid: STATION_UID }, sectorId: "life_support", participantId: "p2", newDeviceId: "phone-life", reason, nowMs: 9_000 } });
    const next = applyCommand(state, (action as { command: GameCommand }).command);
    expect(next.sectors.life_support).toMatchObject({ leaderParticipantId: "p2", leaderDeviceId: "phone-life", connected: true });
  });

  it("preparação para novo aparelho: libera o terminal e o novo aparelho assume pelo QR", () => {
    const state = crewedSession();
    const action = stationAction(command("PREPARE_DEVICE_TRANSFER", { sectorId: "life_support", participantId: "p2", reason: "Transferência para outro aparelho" }), state);
    expect(action).toEqual({ kind: "game", command: { type: "PREPARE_DEVICE_TRANSFER", actor: { kind: "admin", uid: STATION_UID }, sectorId: "life_support", participantId: "p2", reason: "Transferência para outro aparelho", nowMs: 9_000 } });
    const prepared = applyCommand(state, (action as { command: GameCommand }).command);
    expect(prepared.sectors.life_support).toMatchObject({ leaderParticipantId: "p2", leaderDeviceId: null, connected: false });
    const claimed = applyCommand(prepared, { type: "CLAIM_LEADER_DEVICE", actor: { kind: "team", sectorId: "life_support", deviceId: "phone-novo" }, participantId: "p2", nowMs: 9_500 });
    expect(claimed.sectors.life_support.leaderDeviceId).toBe("phone-novo");
  });

  it("recusa newDeviceId, actor, nowMs e campos extras enviados pelo celular", () => {
    const base = { sectorId: "life_support", participantId: "p2", reason };
    for (const type of ["TRANSFER_LEADER", "PREPARE_DEVICE_TRANSFER"]) {
      expect(parseControlCommand(type, { ...base, newDeviceId: "phone-intruso" }).ok, type).toBe(false);
      expect(parseControlCommand(type, { ...base, actor: { kind: "admin", uid: CONTROLLER_UID } }).ok, type).toBe(false);
      expect(parseControlCommand(type, { ...base, nowMs: 1 }).ok, type).toBe(false);
      expect(parseControlCommand(type, { ...base, extra: true }).ok, type).toBe(false);
      expect(parseControlCommand(type, { participantId: "p2", reason }).ok, type).toBe(false);
      expect(parseControlCommand(type, { ...base, reason: " " }).ok, type).toBe(false);
      expect(parseControlCommand(type, { ...base, sectorId: "cozinha" }).ok, type).toBe(false);
    }
  });

  it("participante inexistente ou de outro setor: erro do domínio, legível e sem UID", () => {
    const state = crewedSession();
    for (const type of ["TRANSFER_LEADER", "PREPARE_DEVICE_TRANSFER"]) {
      for (const participantId of ["fantasma", "e1"]) {
        const action = stationAction(command(type, { sectorId: "life_support", participantId, reason }), state);
        expect(action.kind, `${type}/${participantId}`).toBe("game");
        let message = "";
        try {
          applyCommand(state, (action as { command: GameCommand }).command);
        } catch (error) {
          expect(error).toBeInstanceOf(DomainError);
          message = ackErrorMessage(error);
        }
        expect(message, `${type}/${participantId}`).toBe("O novo líder precisa estar ativo no setor.");
        expect(message).not.toMatch(/uid|phone-|station/i);
      }
    }
  });

  it("setor sem terminal ativo: a troca no mesmo terminal é recusada com orientação, sem UID", () => {
    const state = crewedSession();
    const empty = stationAction(command("TRANSFER_LEADER", { sectorId: "biohabitat", participantId: "b1", reason }), state);
    expect(empty).toEqual({ kind: "rejected", message: NO_ACTIVE_TERMINAL_MESSAGE });
    const prepared = applyCommand(state, gameCommand(command("PREPARE_DEVICE_TRANSFER", { sectorId: "life_support", participantId: "p2", reason }), 9_000, state));
    expect(stationAction(command("TRANSFER_LEADER", { sectorId: "life_support", participantId: "p1", reason }), prepared)).toEqual({ kind: "rejected", message: NO_ACTIVE_TERMINAL_MESSAGE });
    expect(NO_ACTIVE_TERMINAL_MESSAGE).not.toMatch(/uid|phone-|station/i);
  });

  it("UID e horário vêm só da Estação; o registro de auditoria leva a Estação como autora", () => {
    const state = crewedSession();
    const action = stationAction(command("TRANSFER_LEADER", { sectorId: "life_support", participantId: "p2", reason }), state, 123_456);
    const produced = (action as { command: GameCommand }).command;
    expect(produced.actor).toEqual({ kind: "admin", uid: STATION_UID });
    expect(produced.nowMs).toBe(123_456);
    expect(JSON.stringify(produced)).not.toContain(CONTROLLER_UID);
    const event = applyCommand(state, produced).events.at(-1)!;
    expect(event).toMatchObject({ type: "LEADER_TRANSFERRED", atMs: 123_456, actor: { kind: "admin", uid: STATION_UID } });
  });
});

describe("conferência: todo comando disparado pelos painéis tem equivalente remoto", () => {
  const source = (path: string) => readFileSync(new URL(`../src/${path}`, import.meta.url), "utf8");
  const gamePanels = ["features/admin/AdminPage.tsx", "features/admin/TeamManagement.tsx", "features/admin/OpeningControls.tsx", "features/admin/ResourceControls.tsx"];
  /** A avaliação do contato continua exclusivamente automática. */
  const STATION_ONLY = ["EVALUATE_CONTACT"];
  const AUDIO_EQUIVALENT: Record<string, string> = { "set-mix": "AUDIO_SET_MIX", test: "AUDIO_TEST", "stop-all": "AUDIO_STOP_ALL", release: "AUDIO_RELEASE", "request-status": "AUDIO_REQUEST_STATUS" };

  const used = new Set(gamePanels.flatMap((path) => [...source(path).matchAll(/type: "([A-Z_]+)"/g)].map((match) => match[1])));
  const audioUsed = new Set([...source("components/audio/AudioAdminPanel.tsx").matchAll(/type: "([a-z-]+)"/g)].map((match) => match[1]));

  it("a leitura dos painéis encontrou os comandos (a conferência não passa vazia)", () => {
    for (const type of ["ENTER_PHASE", "TRANSFER_LEADER", "PREPARE_DEVICE_TRANSFER", "SKIP_OPENING", "SKIP_MISSION", "ADJUST_RESOURCE"]) expect(used.has(type), type).toBe(true);
    for (const type of ["set-mix", "test", "stop-all", "release", "request-status"]) expect(audioUsed.has(type), type).toBe(true);
  });

  it("AdminPage, TeamManagement, OpeningControls e ResourceControls: cada comando está na lista remota", () => {
    for (const type of used) expect(GAME_CONTROL_TYPES.includes(type as never), type).toBe(true);
  });

  it("nenhum painel dispara evento automático; eles ficam com a Estação", () => {
    for (const type of STATION_ONLY) expect(used.has(type), type).toBe(false);
    for (const type of STATION_ONLY) expect(source("remote/stationDuties.ts"), type).toContain(`type: "${type}"`);
    expect(used.has("COMPLETE_OPENING")).toBe(true); // conclusão deliberada do prólogo dirigido
    expect(source("remote/stationDuties.ts")).toContain('type: "COMPLETE_OPENING"'); // compatibilidade com aberturas automáticas antigas
  });

  it("cada comando remoto do jogo é usado por algum painel (sem permissão sobrando)", () => {
    for (const type of GAME_CONTROL_TYPES) expect(used.has(type), type).toBe(true);
  });

  it("AudioAdminPanel: cada mensagem de áudio tem comando remoto", () => {
    for (const type of audioUsed) {
      expect(AUDIO_EQUIVALENT[type], type).toBeDefined();
      expect(STATION_CONTROL_TYPES.includes(AUDIO_EQUIVALENT[type] as never), type).toBe(true);
    }
  });

  it("Reiniciar sessão da AdminPage tem equivalente remoto", () => {
    expect(source("features/admin/AdminPage.tsx")).toContain("reset()");
    expect(STATION_CONTROL_TYPES).toContain("RESET_SESSION");
  });
});

describe("aceitação pela Estação", () => {
  const context = { controllerUid: CONTROLLER_UID, epoch: 1, run: "run-1" };

  it("aceita o pedido do controle pareado na mesma época e execução", () => {
    expect(stationRejection(draft(), context)).toBeNull();
  });

  it("recusa sem pareamento, aparelho diferente, execução anterior e época anterior", () => {
    expect(stationRejection(draft(), { ...context, controllerUid: null })).toBe("Nenhum controle pareado com a Estação.");
    expect(stationRejection(draft({ by: "outro" }), context)).toBe("Este aparelho não é o controle pareado.");
    expect(stationRejection(draft({ run: "run-0" }), context)).toBe("Pedido de uma execução anterior ao reinício da sessão.");
    expect(stationRejection(draft({ epoch: 0 }), context)).toMatch(/troca de Estação/);
  });

  it("as mensagens de recusa nunca expõem UIDs", () => {
    for (const message of [stationRejection(draft({ by: "uid-secreto" }), context), stationRejection(draft(), { ...context, controllerUid: null })]) {
      expect(message).not.toMatch(/uid|controller-uid|station-uid/i);
    }
  });
});

describe("transições de status", () => {
  const all: ControlStatus[] = ["pending", "processing", "done", "error"];
  const allowed = new Set(["pending>processing", "pending>done", "pending>error", "processing>done", "processing>error"]);

  it("o status só avança", () => {
    for (const from of all) for (const to of all) expect(canTransition(from, to), `${from}>${to}`).toBe(allowed.has(`${from}>${to}`));
  });

  it("concluído e falhou são finais", () => {
    expect(all.filter(isTerminalStatus)).toEqual(["done", "error"]);
  });

  it("rótulos do celular em português", () => {
    expect(CONTROL_STATUS_LABELS).toEqual({ pending: "pendente", processing: "executando", done: "concluído", error: "falhou" });
  });
});

describe("rascunho e registro", () => {
  it("rascunho válido passa; campos extras, época negativa e execução vazia não", () => {
    expect(parseControlDraft(draft()).ok).toBe(true);
    expect(parseControlDraft({ ...draft(), status: "done" }).ok).toBe(false);
    expect(parseControlDraft({ ...draft(), actor: { kind: "admin" } }).ok).toBe(false);
    expect(parseControlDraft(draft({ epoch: -1 })).ok).toBe(false);
    expect(parseControlDraft(draft({ epoch: 1.5 })).ok).toBe(false);
    expect(parseControlDraft(draft({ run: "" })).ok).toBe(false);
    expect(parseControlDraft(draft({ id: "x" }))).toEqual({ ok: false, message: "Identificador de comando inválido." });
  });

  it("confirmação só em concluído ou falhou, e obrigatória neles", () => {
    const base = { ...draft(), createdAt: 1 };
    expect(parseControlRecord({ ...base, status: "pending" }).ok).toBe(true);
    expect(parseControlRecord({ ...base, status: "pending", ack: ack() }).ok).toBe(false);
    expect(parseControlRecord({ ...base, status: "processing", ack: ack() }).ok).toBe(false);
    expect(parseControlRecord({ ...base, status: "done" }).ok).toBe(false);
    expect(parseControlRecord({ ...base, status: "done", ack: ack() }).ok).toBe(true);
    expect(parseControlRecord({ ...base, status: "error", ack: ack({ stateVersion: null }) }).ok).toBe(true);
    expect(parseControlRecord({ ...base, status: "done", ack: ack({ message: "x".repeat(ACK_MESSAGE_MAX_LENGTH + 1) }) }).ok).toBe(false);
    expect(parseControlRecord({ ...base, status: "done", ack: { ...ack(), extra: 1 } }).ok).toBe(false);
  });
});

describe("mensagens de erro da confirmação", () => {
  it("repassa a mensagem do domínio e esconde qualquer outro erro", () => {
    expect(ackErrorMessage(new DomainError("SESSION_PAUSED", "A sessão está em Pausa Pedagógica Global."))).toBe("A sessão está em Pausa Pedagógica Global.");
    expect(ackErrorMessage(new Error("PERMISSION_DENIED at /sessions/x/state uid=abc"))).toBe(ACK_GENERIC_ERROR);
    expect(ackErrorMessage("texto solto")).toBe(ACK_GENERIC_ERROR);
  });

  it("corta mensagens longas no limite da confirmação", () => {
    const message = ackErrorMessage(new DomainError("X", "a".repeat(400)));
    expect(message).toHaveLength(ACK_MESSAGE_MAX_LENGTH);
    expect(message.endsWith("…")).toBe(true);
  });
});

describe("backend em memória da fila", () => {
  it("cria o pedido como pendente, com o carimbo do relógio do servidor", async () => {
    const backend = createMemoryControlBackend({ now: () => 777 });
    const item = draft();
    expect(await backend.create(item)).toBe("created");
    expect(await backend.get(item.id)).toEqual({ ...item, createdAt: 777, status: "pending" });
  });

  it("repetir o id não duplica nem altera o pedido original", async () => {
    const backend = createMemoryControlBackend();
    const item = draft();
    await backend.create(item);
    expect(await backend.create({ ...item, payload: { reason: "outro motivo" } })).toBe("duplicate");
    expect(await backend.list()).toHaveLength(1);
    expect((await backend.get(item.id))!.payload).toEqual({ reason: "Dúvida dos participantes" });
  });

  it("rascunho inválido é recusado sem gravar nada", async () => {
    const backend = createMemoryControlBackend();
    await expect(backend.create(draft({ type: "SUBMIT_RESPONSE" as never }))).rejects.toBeInstanceOf(ControlBackendError);
    expect(await backend.list()).toEqual([]);
  });

  it("segue pending → processing → done e recusa voltar", async () => {
    const backend = createMemoryControlBackend();
    const item = draft();
    await backend.create(item);
    expect(await backend.transition(item.id, "processing")).toBe(true);
    expect(await backend.transition(item.id, "done", ack())).toBe(true);
    expect(await backend.transition(item.id, "error", ack())).toBe(false);
    expect(await backend.transition(item.id, "processing")).toBe(false);
    expect(await backend.get(item.id)).toMatchObject({ status: "done", ack: ack() });
  });

  it("concluído sem confirmação e executando com confirmação são recusados", async () => {
    const backend = createMemoryControlBackend();
    const item = draft();
    await backend.create(item);
    expect(await backend.transition(item.id, "done")).toBe(false);
    expect(await backend.transition(item.id, "processing", ack())).toBe(false);
    expect((await backend.get(item.id))!.status).toBe("pending");
    expect(await backend.transition("ctl-inexistente000000", "processing")).toBe(false);
  });

  it("confirmação malformada não é gravada", async () => {
    const backend = createMemoryControlBackend();
    const item = draft();
    await backend.create(item);
    await expect(backend.transition(item.id, "done", ack({ message: "x".repeat(500) }))).rejects.toBeInstanceOf(ControlBackendError);
    expect((await backend.get(item.id))!.status).toBe("pending");
  });

  it("assinantes recebem a fila em cada mudança e cópias não alteram o armazenamento", async () => {
    let tick = 0;
    const backend = createMemoryControlBackend({ now: () => ++tick });
    const seen: string[][] = [];
    const unsubscribe = backend.subscribe((records) => seen.push(records.map((record) => `${record.type}:${record.status}`)));
    const first = draft();
    const second = draft({ type: "RESUME_GLOBAL", payload: {} });
    await backend.create(first);
    await backend.create(second);
    await backend.transition(first.id, "error", ack({ stateVersion: null }));
    unsubscribe();
    await backend.clear();
    expect(seen).toEqual([[], ["PAUSE_GLOBAL:pending"], ["PAUSE_GLOBAL:pending", "RESUME_GLOBAL:pending"], ["PAUSE_GLOBAL:error", "RESUME_GLOBAL:pending"]]);

    await backend.create(first);
    const copy = (await backend.get(first.id))!;
    copy.status = "done";
    (copy.payload as { reason: string }).reason = "adulterado";
    expect(await backend.get(first.id)).toMatchObject({ status: "pending", payload: { reason: "Dúvida dos participantes" } });
  });

  it("Reiniciar sessão apaga a fila inteira", async () => {
    const backend = createMemoryControlBackend();
    await backend.create(draft());
    await backend.create(draft());
    await backend.clear();
    expect(await backend.list()).toEqual([]);
  });
});
