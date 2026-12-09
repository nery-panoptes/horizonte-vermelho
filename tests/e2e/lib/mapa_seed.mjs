/**
 * Semeadura de sessões para o ensaio do mapa vivo, executada dentro da página (domínio real).
 * As funções são serializadas com `toString()` e avaliadas no navegador: não use fechamentos.
 */

/** Cria a sessão no localStorage e devolve a fase alcançada. */
export async function seedSession(cfg) {
  const D = await import("/src/domain/index.ts");
  const admin = { kind: "admin", uid: "local-admin" };
  const device = "aparelho-ensaio";
  const names = {
    life_support: ["Marina Duarte", "Ana Souza", "Caio Ramos", "Joana Prado", "Téo Lima", "Bia Nunes", "Rafa Costa"],
    energy: ["Kauã Ferreira", "Lívia Matos", "Davi Rocha", "Íris Campos", "Nico Alves", "Lara Pinto", "Igor Sá"],
    biohabitat: ["Helena Vasconcelos", "Otto Reis", "Maya Torres", "Rui Dias", "Sol Moreira", "Vic Lopes", "Zeca Brito"],
    communications: ["Samuel Okafor", "Clara Menezes", "Pedro Henrique Albuquerque", "Lia Sato", "Gabi Freitas", "Iago Martins", "Nara Silva"],
  };
  let s = D.createInitialSession(cfg.sid, "local-admin");
  let t = Date.now() - 900_000;
  const apply = (command) => { s = D.applyCommand(s, command); };
  for (const [sector, count] of Object.entries(cfg.counts || {})) {
    const actor = { kind: "team", sectorId: sector, deviceId: device };
    for (let i = 0; i < count; i += 1) {
      const participantId = `${sector}-p${i + 1}`;
      apply(i === 0 ? { type: "REGISTER_LEADER", actor, participantId, name: names[sector][i], nowMs: t++ } : { type: "ADD_PARTICIPANT", actor, participantId, name: names[sector][i], nowMs: t++ });
    }
  }
  const old = Date.now() - 120_000;
  const enter = (phase, nowMs = old) => apply({ type: "ENTER_PHASE", actor: admin, phase, durationMs: 12 * 60_000, nowMs });
  const vote = (map) => {
    for (const sector of Object.keys(map)) apply({ type: "CAST_VOTE", actor: { kind: "team", sectorId: sector, deviceId: device }, decision: map[sector], nowMs: old });
  };
  const paths = {
    SETUP: [],
    WARMUP: ["WARMUP"],
    OPENING: ["WARMUP", "OPENING"],
    DIAGNOSTIC: ["WARMUP", "OPENING", "!skip"],
    CONTACT_ARMED: ["WARMUP", "OPENING", "!skip", "!arm"],
    PHI_CONTACT: ["WARMUP", "OPENING", "!skip", "!contact"],
    VOTING: ["WARMUP", "OPENING", "!skip", "!contact", "VOTING"],
    HIPATIA: ["WARMUP", "OPENING", "!skip", "!contact", "VOTING", "!tie"],
    PHI_WELCOMED: ["WARMUP", "OPENING", "!skip", "!contact", "VOTING", "!welcome"],
    PHI_DENIED: ["WARMUP", "OPENING", "!skip", "!contact", "VOTING", "!deny"],
    STABILIZATION: ["WARMUP", "OPENING", "!skip", "!contact", "VOTING", "!welcome", "STABILIZATION"],
    RESULTS: ["WARMUP", "OPENING", "!skip", "!contact", "VOTING", "!welcome", "STABILIZATION", "INTEGRATION", "APPRECIATION", "RESULTS"],
  };
  for (const step of paths[cfg.phase || "DIAGNOSTIC"]) {
    if (step === "!arm") {
      for (const sector of D.SECTOR_IDS) apply({ type: "MARK_DIAGNOSTIC_COMPLETE", actor: admin, sectorId: sector, nowMs: old });
      apply({ type: "SET_RADAR_RESTORED", actor: admin, restored: true, nowMs: old });
      apply({ type: "EVALUATE_CONTACT", actor: admin, investigationElapsedMs: 10_000, nowMs: old + 10_000 });
    } else if (step === "OPENING") apply({ type: "ENTER_PHASE", actor: admin, phase: "OPENING", durationMs: 90_000, nowMs: cfg.phase === "OPENING" ? Date.now() - (cfg.openingElapsedMs || 0) : old });
    else if (step === "!skip") apply({ type: "SKIP_OPENING", actor: admin, runId: D.openingRun(s).runId, diagnosticDurationMs: 630_000, nowMs: old });
    else if (step === "!contact") apply({ type: "TRIGGER_CONTACT", actor: admin, force: true, durationMs: 5 * 60_000, nowMs: old });
    else if (step === "!tie") { vote({ life_support: "WELCOME", energy: "WELCOME", biohabitat: "DENY", communications: "DENY" }); apply({ type: "RESOLVE_VOTE", actor: admin, nowMs: old }); }
    else if (step === "!welcome") { vote({ life_support: "WELCOME", energy: "WELCOME", biohabitat: "WELCOME", communications: "DENY" }); apply({ type: "RESOLVE_VOTE", actor: admin, nowMs: old }); }
    else if (step === "!deny") { vote({ life_support: "DENY", energy: "DENY", biohabitat: "DENY", communications: "WELCOME" }); apply({ type: "RESOLVE_VOTE", actor: admin, nowMs: old }); }
    else enter(step);
  }
  for (const [resource, delta] of Object.entries(cfg.adjust || {})) apply({ type: "ADJUST_RESOURCE", actor: admin, resource, delta, reason: "ensaio", nowMs: old });
  for (const [sector, votes] of Object.entries(cfg.partialVotes || {})) apply({ type: "CAST_VOTE", actor: { kind: "team", sectorId: sector, deviceId: device }, decision: votes, nowMs: old });
  if (cfg.pause) apply({ type: "PAUSE_GLOBAL", actor: admin, reason: cfg.pause, nowMs: Date.now() });
  localStorage.setItem(`hv:session:${cfg.sid}`, JSON.stringify(s));
  if (cfg.economy) localStorage.setItem("hv:tv:economico", "1"); else localStorage.removeItem("hv:tv:economico");
  return s.phase;
}

/** Aplica comandos agora e entrega o estado à TV pelo canal da sessão (como faria outro aparelho). */
export async function liveCommands(sid, commands) {
  const D = await import("/src/domain/index.ts");
  let s = JSON.parse(localStorage.getItem(`hv:session:${sid}`));
  const admin = { kind: "admin", uid: "local-admin" };
  for (const raw of commands) {
    const command = { ...raw, nowMs: Date.now() };
    if (command.runId === "@atual") command.runId = D.openingRun(s)?.runId ?? "sem-abertura";
    if (command.actor === "admin") command.actor = admin;
    else if (typeof command.actor === "string") command.actor = { kind: "team", sectorId: command.actor, deviceId: "aparelho-ensaio" };
    s = D.applyCommand(s, command);
  }
  localStorage.setItem(`hv:session:${sid}`, JSON.stringify(s));
  const channel = new BroadcastChannel(`hv:session:${sid}`);
  channel.postMessage({ state: s });
  channel.close();
  return { phase: s.phase, events: s.events.length, resources: s.resources };
}
