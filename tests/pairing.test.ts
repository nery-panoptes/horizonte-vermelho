import { describe, expect, it } from "vitest";
import { createInitialSession, OPENING_DURATION_MS, openingRun, type GameCommand } from "../src/domain";
import { newControlCommandId, type ControlCommandDraft, type ControlCommandRecord } from "../src/remote/controlProtocol";
import {
  authorizeStationTransfer,
  confirmPairing,
  controlPairingView,
  isPairingCode,
  isValidIdentity,
  openPairing,
  requestStationTransfer,
  newPairingCode,
  PAIRING_ALPHABET,
  PAIRING_MESSAGES,
  PAIRING_TTL_MS,
  pairingUrl,
  readPairingFragment,
  requestPairing,
  stationPairingView,
  transferDigits,
  verificationDigits,
  withoutFragment,
} from "../src/remote/pairing";
import { applyAtomicWrite, createMemorySessionStore, type MemorySessionStore, type SessionSnapshot, type SessionStore } from "../src/remote/sessionStore";
import { createStationProcessor, stationOwnership } from "../src/remote/stationProcessor";

const STATION = "station-uid-AAA";
const PHONE = "phone-uid-BBB";
const OTHER_PHONE = "phone-uid-CCC";
const NEW_STATION = "station-uid-DDD";
const NONCE = "nonce-0123456789";

function setup() {
  const clock = { ms: 10_000 };
  const store = createMemorySessionStore({ state: createInitialSession("sessao-1", STATION), run: "run-1", station: { ownerUid: STATION, epoch: 1 } }, { now: () => clock.ms });
  const station = { by: STATION, epoch: 1 };
  const processor = (uid = STATION, epoch = 1) => createStationProcessor({ store, uid, epoch, now: () => clock.ms, newRunId: () => "run-2" });
  return { clock, store, station, processor };
}

async function openCode(store: MemorySessionStore, station = { by: STATION, epoch: 1 }) {
  const opened = await store.pair.open(station, "K7M4QX");
  if (!opened.ok) throw new Error(opened.message);
  return opened.value.code;
}

async function pairPhone(store: MemorySessionStore, uid = PHONE) {
  const code = await openCode(store);
  if (!code) throw new Error("sem código");
  const requested = await store.pair.request({ uid, code, nonce: NONCE });
  if (!requested.ok) throw new Error(requested.message);
  const confirmed = await store.pair.confirm({ by: STATION, epoch: 1 });
  if (!confirmed.ok) throw new Error(confirmed.message);
}

function draft(type: ControlCommandDraft["type"], payload: ControlCommandDraft["payload"] = {}, overrides: Partial<ControlCommandDraft> = {}): ControlCommandDraft {
  return { id: newControlCommandId(), by: PHONE, epoch: 1, run: "run-1", type, payload, ...overrides };
}

const control = (store: MemorySessionStore, id: string) => store.peek().controlCommands[id] as ControlCommandRecord;

/** Todas as mensagens vistas num cenário, para provar que nenhuma vaza UID ou código. */
const seenMessages: string[] = [];
function remember<T extends { ok: boolean }>(result: T): T {
  if (!result.ok) seenMessages.push((result as unknown as { message: string }).message);
  return result;
}

describe("código de pareamento", () => {
  it("seis caracteres, sem caracteres ambíguos", () => {
    for (let index = 0; index < 300; index += 1) {
      const code = newPairingCode();
      expect(code).toMatch(/^[A-Z2-9]{6}$/);
      expect(code).not.toMatch(/[01OIL]/);
      expect(isPairingCode(code)).toBe(true);
    }
    expect(PAIRING_ALPHABET).not.toMatch(/[01OIL]/);
  });

  it("descarta bytes que enviesariam o sorteio", () => {
    const bytes = [255, 250, 0, 1, 2, 3, 4, 5, 6, 7, 8, 9];
    expect(newPairingCode(() => Uint8Array.from(bytes))).toBe("ABCDEF");
  });

  it("formato exato: minúsculas, tamanho errado e símbolos ambíguos não valem", () => {
    for (const bad of ["k7m4qx", "K7M4Q", "K7M4QXA", "K7M4Q0", "K7M4QI", "", 123456]) expect(isPairingCode(bad), String(bad)).toBe(false);
  });
});

describe("QR do controle", () => {
  it("o código vai só no fragmento, nunca na query string", () => {
    const url = new URL(pairingUrl("https://base.exemplo", "sessao 1", "K7M4QX"));
    expect(url.pathname).toBe("/control/sessao%201");
    expect(url.search).toBe("");
    expect(url.hash).toBe("#p=K7M4QX");
    // O que vai ao servidor numa requisição é origem + caminho + query: sem o código.
    expect(`${url.origin}${url.pathname}${url.search}`).not.toContain("K7M4QX");
  });

  it("lê o código só do fragmento; query string e formatos estranhos são ignorados", () => {
    expect(readPairingFragment("#p=K7M4QX")).toBe("K7M4QX");
    expect(readPairingFragment("?p=K7M4QX")).toBeNull();
    expect(readPairingFragment("#p=k7m4qx")).toBeNull();
    expect(readPairingFragment("#p=K7M4QX&x=1")).toBeNull();
    expect(readPairingFragment("")).toBeNull();
  });

  it("depois de lido, o código sai do endereço (barra e histórico)", () => {
    expect(withoutFragment("https://base.exemplo/control/s1#p=K7M4QX")).toBe("https://base.exemplo/control/s1");
    expect(withoutFragment("https://base.exemplo/control/s1")).toBe("https://base.exemplo/control/s1");
  });
});

describe("solicitação do celular", () => {
  it("código válido dentro do prazo cria a solicitação, com hora do servidor", async () => {
    const { clock, store } = setup();
    const code = await openCode(store);
    clock.ms += PAIRING_TTL_MS - 1;
    const result = await store.pair.request({ uid: PHONE, code, nonce: NONCE });
    expect(result).toMatchObject({ ok: true, value: { uid: PHONE, at: clock.ms, status: "waiting", epoch: 1 } });
    expect(stationPairingView(store.peek(), clock.ms)).toMatchObject({ kind: "open", request: { digits: expect.stringMatching(/^\d{3}$/) } });
  });

  it("código vencido falha; o prazo é o do servidor, não o do celular", async () => {
    const { clock, store } = setup();
    const code = await openCode(store);
    clock.ms += PAIRING_TTL_MS;
    // Um "now" enviado pelo celular é ignorado: a operação usa o relógio do servidor.
    const result = remember(await store.pair.request({ uid: PHONE, code, nonce: NONCE, now: 0 } as never));
    expect(result).toEqual({ ok: false, reason: "expired", message: PAIRING_MESSAGES.expired });
    expect(stationPairingView(store.peek(), clock.ms)).toEqual({ kind: "expired" });
  });

  it("código incorreto falha, com comparação exata", async () => {
    const { store } = setup();
    const code = await openCode(store);
    for (const wrong of ["K7M4QY", code.toLowerCase(), ` ${code}`, `${code} `, "AAAAAA"]) {
      expect(remember(await store.pair.request({ uid: PHONE, code: wrong, nonce: NONCE })), wrong).toMatchObject({ ok: false, reason: "badCode" });
    }
    expect(store.peek().pairingRequest).toBeNull();
  });

  it("código de outra época ou de outra execução falha", () => {
    const { store } = setup();
    const snapshot = store.peek();
    snapshot.pairing = { code: "K7M4QX", openedAt: 0, expiresAt: 1e12, epoch: 1, run: "run-1" };
    expect(requestPairing({ ...snapshot, station: { ownerUid: STATION, epoch: 2 } }, { uid: PHONE, code: "K7M4QX", nonce: NONCE, now: 1 })).toMatchObject({ ok: false, reason: "noOffer" });
    expect(requestPairing({ ...snapshot, run: "run-9" }, { uid: PHONE, code: "K7M4QX", nonce: NONCE, now: 1 })).toMatchObject({ ok: false, reason: "noOffer" });
  });

  it("o celular envia uma única solicitação; repetir não cria outra", async () => {
    const { clock, store } = setup();
    const code = await openCode(store);
    const first = await store.pair.request({ uid: PHONE, code, nonce: NONCE });
    clock.ms += 1_000;
    const again = await store.pair.request({ uid: PHONE, code, nonce: "outro-aleatorio-123" });
    expect(again).toEqual(first);
    expect(store.peek().pairingRequest).toMatchObject({ nonce: NONCE, at: 10_000 });
  });

  it("antes da confirmação no Mac o celular não tem nenhum poder administrativo", async () => {
    const { store, processor } = setup();
    const code = await openCode(store);
    await store.pair.request({ uid: PHONE, code, nonce: NONCE });
    expect(await store.submitControlAs(PHONE, draft("ENTER_PHASE", { phase: "WARMUP" }))).toBe("denied");
    // Mesmo que um pedido escapasse das regras, a Estação o recusaria.
    const sneaky = draft("ENTER_PHASE", { phase: "WARMUP" });
    await store.submitControl(sneaky);
    await processor().drain();
    expect(control(store, sneaky.id)).toMatchObject({ status: "error", ack: { message: "Nenhum controle pareado com a Estação." } });
    expect(store.peek().state.phase).toBe("SETUP");
  });

  it("a própria Estação não pode se parear como controle", async () => {
    const { store } = setup();
    const code = await openCode(store);
    expect(remember(await store.pair.request({ uid: STATION, code, nonce: NONCE }))).toMatchObject({ ok: false, reason: "stationCannotPair" });
  });
});

describe("reutilização e concorrência", () => {
  it("código já usado não serve de novo, nem depois de confirmar nem depois de recusar", async () => {
    const { store } = setup();
    const code = await openCode(store);
    await store.pair.request({ uid: PHONE, code, nonce: NONCE });
    await store.pair.confirm({ by: STATION, epoch: 1 });
    expect(remember(await store.pair.request({ uid: OTHER_PHONE, code, nonce: NONCE }))).toMatchObject({ ok: false, reason: "alreadyPaired" });

    const second = setup();
    const code2 = await openCode(second.store);
    await second.store.pair.request({ uid: PHONE, code: code2, nonce: NONCE });
    await second.store.pair.refuse({ by: STATION, epoch: 1 });
    expect(remember(await second.store.pair.request({ uid: PHONE, code: code2, nonce: NONCE }))).toMatchObject({ ok: false, reason: "noOffer" });
    expect(remember(await second.store.pair.request({ uid: OTHER_PHONE, code: code2, nonce: NONCE }))).toMatchObject({ ok: false, reason: "noOffer" });
  });

  it("dois celulares ao mesmo tempo: só um conquista a solicitação", async () => {
    const { store } = setup();
    const code = await openCode(store);
    const results = await Promise.all([store.pair.request({ uid: PHONE, code, nonce: NONCE }), store.pair.request({ uid: OTHER_PHONE, code, nonce: NONCE })]);
    expect(results.filter((result) => result.ok)).toHaveLength(1);
    const loser = results.find((result) => !result.ok)!;
    expect(remember(loser)).toMatchObject({ ok: false, reason: "slotTaken" });
    await store.pair.confirm({ by: STATION, epoch: 1 });
    expect(store.peek().controller).toEqual({ uid: PHONE, pairedAt: 10_000 });
    expect(controlPairingView(store.peek(), OTHER_PHONE)).toEqual({ kind: "other-controller" });
  });

  it("duas confirmações simultâneas criam um único controle", async () => {
    const { store } = setup();
    const code = await openCode(store);
    await store.pair.request({ uid: PHONE, code, nonce: NONCE });
    const results = await Promise.all([store.pair.confirm({ by: STATION, epoch: 1 }), store.pair.confirm({ by: STATION, epoch: 1 })]);
    expect(results.filter((result) => result.ok)).toHaveLength(1);
    expect(store.peek().controller?.uid).toBe(PHONE);
  });

  it("um segundo celular não substitui o primeiro em silêncio", async () => {
    const { store } = setup();
    await pairPhone(store);
    expect(remember(await store.pair.open({ by: STATION, epoch: 1 }, "ZZZZZZ"))).toMatchObject({ ok: false, reason: "alreadyPaired" });
    expect(store.peek().controller?.uid).toBe(PHONE);
  });
});

describe("decisão no Mac", () => {
  it("confirmar cria um único controle e apaga código, QR e solicitação", async () => {
    const { clock, store } = setup();
    await pairPhone(store);
    const after = store.peek();
    expect(after).toMatchObject({ controller: { uid: PHONE }, pairing: null, pairingRequest: null });
    expect(stationPairingView(after, clock.ms)).toEqual({ kind: "paired" });
    expect(JSON.stringify(after)).not.toContain("K7M4QX");
    expect(controlPairingView(after, PHONE)).toEqual({ kind: "paired" });
  });

  it("recusar invalida a solicitação e o código; o celular vê a recusa", async () => {
    const { clock, store } = setup();
    const code = await openCode(store);
    await store.pair.request({ uid: PHONE, code, nonce: NONCE });
    expect(await store.pair.refuse({ by: STATION, epoch: 1 })).toEqual({ ok: true, value: undefined });
    expect(store.peek()).toMatchObject({ controller: null, pairing: null });
    expect(controlPairingView(store.peek(), PHONE)).toEqual({ kind: "refused" });
    expect(stationPairingView(store.peek(), clock.ms)).toEqual({ kind: "closed" });
    // Um código novo limpa a recusa anterior.
    await store.pair.open({ by: STATION, epoch: 1 }, "P3Q9RT");
    expect(controlPairingView(store.peek(), PHONE)).toEqual({ kind: "unpaired" });
  });

  it("só a Estação confirma ou recusa; o celular e uma época antiga não conseguem", async () => {
    const { store } = setup();
    const code = await openCode(store);
    await store.pair.request({ uid: PHONE, code, nonce: NONCE });
    for (const caller of [{ by: PHONE, epoch: 1 }, { by: STATION, epoch: 0 }]) {
      expect(remember(await store.pair.confirm(caller))).toMatchObject({ ok: false, reason: "notOwner" });
      expect(remember(await store.pair.refuse(caller))).toMatchObject({ ok: false, reason: "notOwner" });
    }
    expect(store.peek().controller).toBeNull();
  });

  it("confirmação depois do prazo do código é recusada", async () => {
    const { clock, store } = setup();
    const code = await openCode(store);
    await store.pair.request({ uid: PHONE, code, nonce: NONCE });
    clock.ms += PAIRING_TTL_MS;
    expect(remember(await store.pair.confirm({ by: STATION, epoch: 1 }))).toMatchObject({ ok: false, reason: "expiredBeforeConfirm" });
    expect(store.peek().controller).toBeNull();
  });
});

describe("dígitos de verificação", () => {
  it("Estação e celular mostram os mesmos três dígitos", async () => {
    const { clock, store } = setup();
    const code = await openCode(store);
    await store.pair.request({ uid: PHONE, code, nonce: NONCE });
    const onPhone = controlPairingView(store.peek(), PHONE);
    const onStation = stationPairingView(store.peek(), clock.ms);
    expect(onPhone.kind).toBe("waiting");
    expect(onStation.kind).toBe("open");
    const phoneDigits = (onPhone as { digits: string }).digits;
    expect(phoneDigits).toMatch(/^\d{3}$/);
    expect((onStation as { request: { digits: string } }).request.digits).toBe(phoneDigits);
  });

  it("são determinísticos e mudam com a solicitação", () => {
    const base = { purpose: "pairing" as const, sessionId: "s1", epoch: 1, uid: PHONE, nonce: NONCE, at: 1_000 };
    expect(verificationDigits(base)).toBe(verificationDigits({ ...base }));
    const variants = new Set([1_000, 1_001, 1_002, 1_003, 1_004, 1_005].map((at) => verificationDigits({ ...base, at })));
    expect(variants.size).toBeGreaterThan(1);
    expect(verificationDigits({ ...base, purpose: "transfer" })).toMatch(/^\d{3}$/);
  });

  it("nunca mostram o UID", async () => {
    const { clock, store } = setup();
    const code = await openCode(store);
    await store.pair.request({ uid: PHONE, code, nonce: NONCE });
    const shown = JSON.stringify([controlPairingView(store.peek(), PHONE), stationPairingView(store.peek(), clock.ms)]);
    expect(shown).not.toContain(PHONE);
    expect(shown).not.toContain(STATION);
  });
});

describe("recarga e revogação", () => {
  it("recarregar o celular preserva o pareamento (mesmo UID anônimo)", async () => {
    const { store } = setup();
    await pairPhone(store);
    // Recarga = nova leitura do zero com o mesmo UID persistente.
    const reloaded = await store.read();
    expect(controlPairingView(reloaded, PHONE)).toEqual({ kind: "paired" });
    expect(await store.submitControlAs(PHONE, draft("ENTER_PHASE", { phase: "WARMUP" }))).toBe("created");
    // Outro UID (armazenamento do aparelho apagado) não herda nada.
    expect(controlPairingView(reloaded, "uid-novo")).toEqual({ kind: "other-controller" });
    expect(await store.submitControlAs("uid-novo", draft("ENTER_PHASE", { phase: "WARMUP" }, { by: "uid-novo" }))).toBe("denied");
  });

  it("revogar desfaz o vínculo e faz falhar os comandos antigos, mesmo se o aparelho for pareado de novo", async () => {
    const { store, processor } = setup();
    await pairPhone(store);
    const old = draft("ENTER_PHASE", { phase: "WARMUP" });
    expect(await store.submitControlAs(PHONE, old)).toBe("created");
    expect(await store.pair.revoke({ by: STATION, epoch: 1 })).toEqual({ ok: true, value: undefined });
    expect(store.peek().controller).toBeNull();
    expect(control(store, old.id)).toMatchObject({ status: "error", ack: { message: PAIRING_MESSAGES.revoked } });
    expect(await store.submitControlAs(PHONE, draft("PAUSE_GLOBAL", { reason: "x" }))).toBe("denied");

    await pairPhone(store);
    await processor().drain();
    expect(store.peek().state.phase).toBe("SETUP");
    expect(control(store, old.id).status).toBe("error");
  });

  it("pedido de aparelho revogado que escapou das regras falha por ausência de pareamento", async () => {
    const { store, processor } = setup();
    await pairPhone(store);
    await store.pair.revoke({ by: STATION, epoch: 1 });
    const stale = draft("ENTER_PHASE", { phase: "WARMUP" });
    await store.submitControl(stale);
    await processor().drain();
    expect(control(store, stale.id)).toMatchObject({ status: "error", ack: { message: "Nenhum controle pareado com a Estação." } });
  });

  it("Reiniciar sessão invalida o vínculo; comandos depois disso são negados", async () => {
    const { store, processor } = setup();
    await pairPhone(store);
    await store.submitControlAs(PHONE, draft("RESET_SESSION"));
    await processor().drain();
    expect(store.peek()).toMatchObject({ controller: null, pairing: null, pairingRequest: null, stationTransfer: null, run: "run-2" });
    expect(controlPairingView(store.peek(), PHONE)).toEqual({ kind: "unpaired" });
    expect(await store.submitControlAs(PHONE, draft("ENTER_PHASE", { phase: "WARMUP" }, { run: "run-2" }))).toBe("denied");
    expect(await store.submitControlAs(PHONE, draft("ENTER_PHASE", { phase: "WARMUP" }))).toBe("denied");
  });

  it("pausa, retomada, fase, reinício de setor e reinício da abertura preservam o vínculo", async () => {
    const { clock, store, processor } = setup();
    await pairPhone(store);
    const station = processor();
    const steps: Array<[ControlCommandDraft["type"], ControlCommandDraft["payload"]]> = [
      ["ENTER_PHASE", { phase: "WARMUP" }],
      ["ENTER_PHASE", { phase: "OPENING" }],
      ["PAUSE_GLOBAL", { reason: "Dúvida" }],
      ["RESUME_GLOBAL", {}],
      ["RESET_SECTOR", { sectorId: "energy", reason: "Reinicialização administrativa" }],
    ];
    for (const [type, payload] of steps) {
      clock.ms += 10;
      await store.submitControlAs(PHONE, draft(type, payload));
      await station.drain();
    }
    clock.ms += 10;
    await store.submitControlAs(PHONE, draft("RESTART_OPENING", { runId: openingRun(store.peek().state)!.runId }));
    await station.drain();
    const records = Object.values(store.peek().controlCommands) as ControlCommandRecord[];
    expect(records.map((record) => record.status)).toEqual(Array(6).fill("done"));
    expect(store.peek().controller).toEqual({ uid: PHONE, pairedAt: 10_000 });
    expect(eventsTypes(store)).toContain("OPENING_RESTARTED");
  });
});

function eventsTypes(store: MemorySessionStore): string[] {
  return store.peek().state.events.map((event) => event.type);
}

describe("transferência de Estação", () => {
  it("transferência autorizada pelo controle: época sobe e a nova Estação assume", async () => {
    const { store } = setup();
    await pairPhone(store);
    const asked = await store.pair.requestTransfer({ uid: NEW_STATION, nonce: NONCE });
    expect(asked.ok).toBe(true);
    // Nada muda antes da autorização: a nova Estação não assume em silêncio.
    expect(store.peek().station).toEqual({ ownerUid: STATION, epoch: 1 });
    expect(remember(await store.pair.adopt({ by: NEW_STATION, epoch: 2 }))).toMatchObject({ ok: false, reason: "notOwner" });
    const digits = transferDigits(store.peek());
    expect(digits).toMatch(/^\d{3}$/);

    expect(await store.pair.authorizeTransfer({ uid: PHONE })).toEqual({ ok: true, value: { epoch: 2 } });
    expect(store.peek()).toMatchObject({ station: { ownerUid: NEW_STATION, epoch: 2 }, stationTransfer: null, controller: { uid: PHONE } });

    expect(await store.pair.adopt({ by: NEW_STATION, epoch: 2 })).toEqual({ ok: true, value: { version: 2 } });
    const state = store.peek().state;
    expect(state.adminUid).toBe(NEW_STATION);
    expect(state.events.at(-1)).toEqual({ id: "event-2-1", type: "STATION_TRANSFERRED", atMs: 10_000, actor: { kind: "system" }, payload: { epoch: 2 } });
    expect(JSON.stringify(state.events.at(-1))).not.toMatch(/uid/i);
  });

  it("a nova Estação processa comandos do mesmo controle na nova época", async () => {
    const { store } = setup();
    await pairPhone(store);
    await store.pair.requestTransfer({ uid: NEW_STATION, nonce: NONCE });
    await store.pair.authorizeTransfer({ uid: PHONE });
    await store.pair.adopt({ by: NEW_STATION, epoch: 2 });
    const command = draft("ENTER_PHASE", { phase: "WARMUP" }, { epoch: 2 });
    expect(await store.submitControlAs(PHONE, command)).toBe("created");
    await createStationProcessor({ store, uid: NEW_STATION, epoch: 2, now: () => 20_000 }).drain();
    expect(control(store, command.id)).toMatchObject({ status: "done", ack: { writeEpoch: 2 } });
    expect(store.peek().state.phase).toBe("WARMUP");
  });

  it("a Estação antiga fica bloqueada logo depois da transferência", async () => {
    const { store, processor } = setup();
    await pairPhone(store);
    const oldStation = processor();
    const pending = draft("ENTER_PHASE", { phase: "WARMUP" });
    await store.submitControlAs(PHONE, pending);
    await store.pair.requestTransfer({ uid: NEW_STATION, nonce: NONCE });
    await store.pair.authorizeTransfer({ uid: PHONE });

    expect(await oldStation.drain()).toMatchObject({ processed: [], superseded: true });
    expect(store.peek().state.phase).toBe("SETUP");
    expect(await store.commit({ writerUid: STATION, writeEpoch: 1, queue: { queue: "control", id: pending.id, status: "processing" } })).toEqual({ ok: false, reason: "not-owner" });
    expect(remember(await store.pair.open({ by: STATION, epoch: 1 }, "ZZZZZZ"))).toMatchObject({ ok: false, reason: "notOwner" });
    expect(remember(await store.pair.revoke({ by: STATION, epoch: 1 }))).toMatchObject({ ok: false, reason: "notOwner" });

    // O pedido feito na época antiga falha na Estação nova, sem execução surpresa.
    await store.pair.adopt({ by: NEW_STATION, epoch: 2 });
    await createStationProcessor({ store, uid: NEW_STATION, epoch: 2, now: () => 20_000 }).drain();
    expect(control(store, pending.id)).toMatchObject({ status: "error" });
    expect(control(store, pending.id).ack!.message).toMatch(/troca de Estação/);
  });

  it("só o controle pareado autoriza; pedido vencido ou recusado não transfere", async () => {
    const { clock, store } = setup();
    await pairPhone(store);
    await store.pair.requestTransfer({ uid: NEW_STATION, nonce: NONCE });
    expect(remember(await store.pair.authorizeTransfer({ uid: OTHER_PHONE }))).toMatchObject({ ok: false, reason: "notController" });
    expect(remember(await store.pair.authorizeTransfer({ uid: NEW_STATION }))).toMatchObject({ ok: false, reason: "notController" });
    expect(remember(await store.pair.requestTransfer({ uid: "terceira-estacao", nonce: NONCE }))).toMatchObject({ ok: false, reason: "transferPending" });
    clock.ms += PAIRING_TTL_MS;
    expect(remember(await store.pair.authorizeTransfer({ uid: PHONE }))).toMatchObject({ ok: false, reason: "transferExpired" });
    await store.pair.requestTransfer({ uid: NEW_STATION, nonce: "outro-aleatorio-123" });
    expect(await store.pair.refuseTransfer({ uid: PHONE })).toEqual({ ok: true, value: undefined });
    expect(remember(await store.pair.authorizeTransfer({ uid: PHONE }))).toMatchObject({ ok: false, reason: "noTransfer" });
    expect(store.peek().station).toEqual({ ownerUid: STATION, epoch: 1 });
  });

  it("sem controle pareado, a transferência é impossível e a mensagem manda criar outra sessão", async () => {
    const { store } = setup();
    const result = remember(await store.pair.requestTransfer({ uid: NEW_STATION, nonce: NONCE }));
    expect(result).toEqual({ ok: false, reason: "transferNeedsController", message: "Sem controle pareado, não é possível transferir esta sessão. Crie uma nova sessão nesta Estação." });
    expect(store.peek().station).toEqual({ ownerUid: STATION, epoch: 1 });
  });
});

describe("transferência não sobrevive à troca de Controle", () => {
  it("revogar o Controle A apaga o pedido; o Controle B, pareado dentro dos 120 s, não autoriza o pedido antigo", async () => {
    const { clock, store } = setup();
    await pairPhone(store, PHONE);
    expect((await store.pair.requestTransfer({ uid: NEW_STATION, nonce: NONCE })).ok).toBe(true);
    expect(transferDigits(store.peek())).toMatch(/^\d{3}$/);

    clock.ms += 1_000;
    await store.pair.revoke({ by: STATION, epoch: 1 });
    expect(store.peek().stationTransfer).toBeNull();
    expect(transferDigits(store.peek())).toBeNull();

    clock.ms += 1_000;
    await pairPhone(store, OTHER_PHONE);
    expect(clock.ms - 10_000).toBeLessThan(PAIRING_TTL_MS);
    expect(store.peek().controller?.uid).toBe(OTHER_PHONE);
    expect(store.peek().stationTransfer).toBeNull();
    expect(transferDigits(store.peek())).toBeNull();
    expect(remember(await store.pair.authorizeTransfer({ uid: OTHER_PHONE }))).toMatchObject({ ok: false, reason: "noTransfer" });
    expect(store.peek().station).toEqual({ ownerUid: STATION, epoch: 1 });
  });

  it("defesa adicional: abrir código sem Controle e confirmar Controle novo apagam pedido antigo", () => {
    const { store } = setup();
    const stale = { uid: NEW_STATION, nonce: NONCE, at: 10_000, expiresAt: 1e12, fromEpoch: 1, controllerPairedAt: 5_000 };
    const base = { ...store.peek(), stationTransfer: stale };
    const opened = openPairing(base, { by: STATION, epoch: 1, now: 10_000 }, "K7M4QX");
    expect(opened.ok && opened.next.stationTransfer).toBeNull();

    const waiting = { ...base, pairing: { code: "K7M4QX", openedAt: 10_000, expiresAt: 1e12, epoch: 1, run: "run-1" }, pairingRequest: { uid: OTHER_PHONE, nonce: NONCE, at: 10_000, expiresAt: 1e12, epoch: 1, status: "waiting" as const } };
    const confirmed = confirmPairing(waiting, { by: STATION, epoch: 1, now: 11_000 });
    expect(confirmed.ok && confirmed.next.stationTransfer).toBeNull();
  });

  it("mesmo que um pedido antigo restasse, um vínculo diferente nunca o autoriza", () => {
    const { store } = setup();
    const snapshot = { ...store.peek(), controller: { uid: OTHER_PHONE, pairedAt: 12_000 }, stationTransfer: { uid: NEW_STATION, nonce: NONCE, at: 10_000, expiresAt: 1e12, fromEpoch: 1, controllerPairedAt: 10_000 } };
    expect(authorizeStationTransfer(snapshot, { uid: OTHER_PHONE, now: 13_000 })).toMatchObject({ ok: false, reason: "noTransfer" });
    // O mesmo aparelho pareado de novo também é outro vínculo.
    expect(authorizeStationTransfer({ ...snapshot, controller: { uid: PHONE, pairedAt: 12_000 } }, { uid: PHONE, now: 13_000 })).toMatchObject({ ok: false, reason: "noTransfer" });
  });
});

describe("identidade da nova Estação", () => {
  it("UID vazio ou estruturalmente inválido é recusado no protocolo puro", () => {
    const { store } = setup();
    const snapshot = { ...store.peek(), controller: { uid: PHONE, pairedAt: 10_000 } };
    for (const uid of ["", " ", "uid com espaço", "a/b", "a.b", "a#b", "a$b", "a[b", "a]b", "x".repeat(129), undefined, null, 42]) {
      const result = requestStationTransfer(snapshot, { uid: uid as string, nonce: NONCE, now: 10_000 });
      expect(result, String(uid)).toEqual({ ok: false, reason: "invalidIdentity", message: PAIRING_MESSAGES.invalidIdentity });
      seenMessages.push(PAIRING_MESSAGES.invalidIdentity);
    }
    expect(requestStationTransfer(snapshot, { uid: NEW_STATION, nonce: NONCE, now: 10_000 }).ok).toBe(true);
  });

  it("a mesma validação vale para o celular que pede pareamento", async () => {
    const { store } = setup();
    const code = await openCode(store);
    expect(remember(await store.pair.request({ uid: "", code, nonce: NONCE }))).toMatchObject({ ok: false, reason: "invalidIdentity" });
    expect(isValidIdentity(PHONE)).toBe(true);
  });
});

describe("janela entre autorização e adoção", () => {
  /** Sessão em abertura já vencida (sem tick), Controle pareado e transferência autorizada. */
  async function authorizedButNotAdopted() {
    const ctx = setup();
    const { clock, store, processor } = ctx;
    await pairPhone(store);
    const oldStation = processor();
    for (const phase of ["WARMUP", "OPENING"] as const) {
      clock.ms += 10;
      await store.submitControlAs(PHONE, draft("ENTER_PHASE", { phase }));
      await oldStation.drain();
    }
    expect(store.peek().state.phase).toBe("OPENING");
    clock.ms += OPENING_DURATION_MS;
    const oldEpochCommand = draft("ADJUST_RESOURCE", { resource: "oxygen", delta: -1, reason: "época antiga" });
    await store.submitControlAs(PHONE, oldEpochCommand);
    await store.pair.requestTransfer({ uid: NEW_STATION, nonce: NONCE });
    await store.pair.authorizeTransfer({ uid: PHONE });
    const newEpochCommand = draft("ADJUST_RESOURCE", { resource: "energy", delta: -1, reason: "época nova" }, { epoch: 2 });
    clock.ms += 10;
    expect(await store.submitControlAs(PHONE, newEpochCommand)).toBe("created");
    let superseded = 0;
    const newStation = createStationProcessor({ store, uid: NEW_STATION, epoch: 2, now: () => clock.ms, onSuperseded: () => (superseded += 1) });
    return { ...ctx, oldStation, newStation, oldEpochCommand, newEpochCommand, supersededCount: () => superseded };
  }

  it("antes da adoção: comando da época nova continua pendente, sem confirmação nem erro", async () => {
    const { store, newStation, newEpochCommand, oldEpochCommand, supersededCount } = await authorizedButNotAdopted();
    const before = store.peek();
    expect(stationOwnership(before, NEW_STATION, 2)).toBe("awaiting-adoption");
    const report = await newStation.drain();
    expect(report).toEqual({ processed: [], superseded: false, awaitingAdoption: true, deferred: [] });
    expect(newStation.awaitingAdoption).toBe(true);
    expect(newStation.superseded).toBe(false);
    expect(supersededCount()).toBe(0);
    expect(control(store, newEpochCommand.id)).toEqual(before.controlCommands[newEpochCommand.id]);
    expect(control(store, newEpochCommand.id).status).toBe("pending");
    expect(control(store, newEpochCommand.id).ack).toBeUndefined();
    // O pedido da época antiga também não é tocado enquanto a adoção não ocorre.
    expect(control(store, oldEpochCommand.id)).toEqual(before.controlCommands[oldEpochCommand.id]);
    expect(store.peek()).toEqual(before);
  });

  it("antes da adoção: nenhum evento automático roda, mesmo com a abertura vencida", async () => {
    const { store, newStation } = await authorizedButNotAdopted();
    const report = await newStation.tick();
    expect(report).toEqual({ applied: [], superseded: false, awaitingAdoption: true });
    expect(store.peek().state.phase).toBe("OPENING");
    expect(store.peek().state.events.some((event) => event.type === "OPENING_COMPLETED")).toBe(false);
  });

  it("antes da adoção: o armazenamento recusa qualquer gravação da nova dona", async () => {
    const { store, newEpochCommand } = await authorizedButNotAdopted();
    expect(await store.commit({ writerUid: NEW_STATION, writeEpoch: 2, queue: { queue: "control", id: newEpochCommand.id, status: "processing" } })).toEqual({ ok: false, reason: "awaiting-adoption" });
  });

  it("o próprio processador espera a adoção, mesmo se as regras deixassem gravar", async () => {
    const { clock, store } = await authorizedButNotAdopted();
    // Armazenamento que só confere dono e época (simula uma regra esquecida no A4).
    let tree: SessionSnapshot = store.peek();
    const lenient: SessionStore = {
      read: async () => structuredClone(tree),
      commit: async (write) => {
        if (write.writerUid !== tree.station.ownerUid || write.writeEpoch !== tree.station.epoch) return { ok: false, reason: "not-owner" };
        tree = applyAtomicWrite(tree, write, clock.ms);
        return { ok: true, at: clock.ms };
      },
    };
    const before = structuredClone(tree);
    const station = createStationProcessor({ store: lenient, uid: NEW_STATION, epoch: 2, now: () => clock.ms });
    expect(await station.drain()).toMatchObject({ processed: [], awaitingAdoption: true, superseded: false });
    expect(await station.tick()).toMatchObject({ applied: [], awaitingAdoption: true });
    expect(tree).toEqual(before);
  });

  it("a Estação antiga fica bloqueada desde a autorização", async () => {
    const { store, oldStation, newEpochCommand } = await authorizedButNotAdopted();
    expect(await oldStation.drain()).toMatchObject({ processed: [], superseded: true, awaitingAdoption: false });
    expect(await oldStation.tick()).toMatchObject({ applied: [], superseded: true });
    expect(store.peek().state.phase).toBe("OPENING");
    expect(control(store, newEpochCommand.id).status).toBe("pending");
  });

  it("depois da adoção, a mesma Estação continua normalmente; a época antiga segue recusada", async () => {
    const { store, newStation, newEpochCommand, oldEpochCommand } = await authorizedButNotAdopted();
    await newStation.drain();
    await newStation.tick();
    expect(await store.pair.adopt({ by: NEW_STATION, epoch: 2 })).toMatchObject({ ok: true });

    const report = await newStation.drain();
    expect(report.awaitingAdoption).toBe(false);
    expect(newStation.awaitingAdoption).toBe(false);
    expect(control(store, newEpochCommand.id)).toMatchObject({ status: "done", ack: { writeEpoch: 2 } });
    expect(store.peek().state.resources.energy).toBe(99);
    expect(control(store, oldEpochCommand.id)).toMatchObject({ status: "error", ack: { stateVersion: null } });
    expect(control(store, oldEpochCommand.id).ack!.message).toMatch(/troca de Estação/);
    expect(store.peek().state.resources.oxygen).toBe(100);

    expect((await newStation.tick()).applied).toEqual(["COMPLETE_OPENING"]);
    expect(store.peek().state.phase).toBe("DIAGNOSTIC");
  });
});

describe("mensagens", () => {
  it("nenhuma mensagem exibe UID, código ou detalhe interno", () => {
    const all = [...Object.values(PAIRING_MESSAGES), ...seenMessages];
    expect(seenMessages.length).toBeGreaterThan(15);
    for (const message of all) {
      for (const secret of [STATION, PHONE, OTHER_PHONE, NEW_STATION, "K7M4QX", "ZZZZZZ", "P3Q9RT", NONCE]) expect(message, message).not.toContain(secret);
      expect(message, message).not.toMatch(/uid|epoch|época \d|run-|\bnull\b|undefined|PERMISSION/i);
    }
  });

  it("as mensagens do celular são legíveis em português", () => {
    for (const message of Object.values(PAIRING_MESSAGES)) expect(message).toMatch(/^[A-ZÁÉÍÓÚÂÊÔÃÕÇ].*\.$/);
  });
});

describe("integração com o processador", () => {
  it("comando de equipe continua passando durante o pareamento", async () => {
    const { store, processor } = setup();
    const code = await openCode(store);
    await store.pair.request({ uid: PHONE, code, nonce: NONCE });
    const actor = { kind: "team" as const, sectorId: "energy" as const, deviceId: "phone-energy" };
    const command: GameCommand = { type: "REGISTER_LEADER", actor, participantId: "p1", name: "Eva", nowMs: 1 };
    await store.submitTeam({ id: "team-1", command, submittedBy: actor.deviceId });
    await processor().drain();
    expect(store.peek().state.sectors.energy.leaderParticipantId).toBe("p1");
    expect(store.peek().pairingRequest?.status).toBe("waiting");
  });
});
