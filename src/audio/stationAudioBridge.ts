import type { DisplayAudioStatus } from "./audioLink";
import type { StationAudioAction } from "../remote/controlProtocol";

type StationAudioHandler = (action: StationAudioAction) => Promise<DisplayAudioStatus> | DisplayAudioStatus;

let handler: StationAudioHandler | null = null;
const waiters = new Set<(value: StationAudioHandler) => void>();

/** Liga o motor de áudio montado na tela da Estação ao processador remoto. */
export function registerStationAudioHandler(next: StationAudioHandler): () => void {
  handler = next;
  for (const resolve of waiters) resolve(next);
  waiters.clear();
  return () => {
    if (handler === next) handler = null;
  };
}

async function waitForHandler(timeoutMs: number): Promise<StationAudioHandler> {
  if (handler) return handler;
  return new Promise<StationAudioHandler>((resolve, reject) => {
    const finish = (value: StationAudioHandler) => {
      clearTimeout(timer);
      waiters.delete(finish);
      resolve(value);
    };
    const timer = setTimeout(() => {
      waiters.delete(finish);
      reject(new Error("O motor de áudio da Estação ainda não foi liberado na TV."));
    }, timeoutMs);
    waiters.add(finish);
  });
}

/** Espera a tela montar antes de executar; evita perder comandos durante a inicialização. */
export async function executeStationAudio(action: StationAudioAction, timeoutMs = 8_000): Promise<DisplayAudioStatus> {
  const current = await waitForHandler(timeoutMs);
  return current(action);
}

