import { assertFails, assertSucceeds, initializeTestEnvironment, type RulesTestEnvironment } from "@firebase/rules-unit-testing";
import { deleteApp, initializeApp, type FirebaseApp } from "firebase/app";
import { readFileSync } from "node:fs";
import { connectDatabaseEmulator, get, getDatabase, ref, set, update, type Database } from "firebase/database";
import { createInitialSession, type SessionState } from "../../src/domain";
import { databaseRulesJson } from "../../src/firebase/databaseRules";

/**
 * Apoio dos testes no Emulador do Realtime Database. Projeto fictício, emulador local e nada mais:
 * nenhuma variável do Firebase real é lida e nenhum endereço externo é usado.
 */

export const PROJECT_ID = "demo-horizonte-vermelho";
const [HOST, PORT] = (process.env.FIREBASE_DATABASE_EMULATOR_HOST ?? "127.0.0.1:9000").split(":");
const DATABASE_URL = `http://${HOST}:${PORT}?ns=${PROJECT_ID}`;

let environment: RulesTestEnvironment | null = null;
const apps: FirebaseApp[] = [];
let counter = 0;

/**
 * Carrega as regras geradas no emulador (as mesmas de `database.rules.json`). Para teste de
 * mutação, `RULES_MUTATION_FILE` aponta para uma versão enfraquecida de propósito.
 */
export async function setupEnvironment(): Promise<RulesTestEnvironment> {
  const rules = process.env.RULES_MUTATION_FILE ? readFileSync(process.env.RULES_MUTATION_FILE, "utf8") : databaseRulesJson();
  environment ??= await initializeTestEnvironment({ projectId: PROJECT_ID, database: { host: HOST, port: Number(PORT), rules } });
  return environment;
}

export async function teardownEnvironment(): Promise<void> {
  await Promise.all(apps.splice(0).map((app) => deleteApp(app)));
  await environment?.cleanup();
  environment = null;
}

export async function clearDatabase(): Promise<void> {
  await Promise.all(apps.splice(0).map((app) => deleteApp(app)));
  await environment?.clearDatabase();
}

/** Conexão modular ao emulador, autenticada como `uid` (ou anônima sem token quando `null`). */
export function connect(uid: string | null): Database {
  counter += 1;
  const app = initializeApp({ projectId: PROJECT_ID, databaseURL: DATABASE_URL, apiKey: "demo-key" }, `test-${counter}-${uid ?? "anon"}`);
  apps.push(app);
  const db = getDatabase(app);
  if (uid) connectDatabaseEmulator(db, HOST, Number(PORT), { mockUserToken: { sub: uid, user_id: uid } });
  else connectDatabaseEmulator(db, HOST, Number(PORT));
  return db;
}

/** Grava sem regras (preparação de cenário). */
export async function seed(path: string, value: unknown): Promise<void> {
  const env = await setupEnvironment();
  await env.withSecurityRulesDisabled(async (context) => {
    await context.database().ref(path).set(value);
  });
}

export async function seedUpdate(values: Record<string, unknown>): Promise<void> {
  const env = await setupEnvironment();
  await env.withSecurityRulesDisabled(async (context) => {
    await context.database().ref().update(values);
  });
}

/** Lê sem regras (verificação). */
export async function peek(path: string): Promise<any> {
  const env = await setupEnvironment();
  let value: unknown;
  await env.withSecurityRulesDisabled(async (context) => {
    value = (await context.database().ref(path).get()).val();
  });
  return value;
}

export const denied = (promise: Promise<unknown>) => assertFails(promise);
export const allowed = (promise: Promise<unknown>) => assertSucceeds(promise);

export { get, ref, set, update };

export const STATION = "station-uid-A";
export const STATION_B = "station-uid-B";
export const PHONE = "phone-uid-1";
export const PHONE_2 = "phone-uid-2";
export const TEAM_LS = "team-device-ls";
export const TEAM_EN = "team-device-en";
export const OBSERVER = "observer-uid";

export const RUN = "run-aaaaaaaaaaaa";

/** Estado inicial no formato do banco (sem `undefined`). */
export function initialState(sessionId: string, adminUid: string): SessionState {
  return JSON.parse(JSON.stringify(createInitialSession(sessionId, adminUid))) as SessionState;
}

/**
 * Sessão pronta: Estação dona e adotada na época indicada, Controle pareado opcional e um setor
 * com líder registrado (`life_support` no terminal TEAM_LS).
 */
export async function seedSession(sessionId: string, options: { owner?: string; epoch?: number; adminUid?: string; controller?: string | null; leader?: boolean } = {}): Promise<SessionState> {
  const owner = options.owner ?? STATION;
  const state = initialState(sessionId, options.adminUid ?? owner);
  if (options.leader !== false) {
    state.participants = { "p-ls-1": { id: "p-ls-1", name: "Ana", sectorId: "life_support", joinedAtMs: 1, active: true } };
    state.sectors.life_support.leaderParticipantId = "p-ls-1";
    state.sectors.life_support.leaderDeviceId = TEAM_LS;
    state.sectors.life_support.participantIds = ["p-ls-1"];
  }
  const controller = options.controller === undefined ? PHONE : options.controller;
  await seed(`sessions/${sessionId}`, {
    state,
    run: RUN,
    station: { lease: { ownerUid: owner, epoch: options.epoch ?? 1 }, lastWrite: { epoch: options.epoch ?? 1, at: 1 } },
    ...(controller ? { controller: { uid: controller, pairedAt: 1000 } } : {}),
  });
  return state;
}

/** Carimbo de frescor que toda gravação da Estação precisa trazer. */
export function fresh(sessionId: string, epoch = 1): Record<string, unknown> {
  return { [`sessions/${sessionId}/station/lastWrite`]: { epoch, at: { ".sv": "timestamp" } } };
}

export const SERVER_TIME = { ".sv": "timestamp" } as const;
