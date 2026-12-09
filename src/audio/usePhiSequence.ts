import { useEffect, useRef, useState } from "react";
import type { AudioEngine } from "./engine";
import { fullPhiState, PhiRunGate, PhiSequencer, type PhiMessage, type PhiSequenceState } from "./phiSequencer";

export type { PhiMessage, PhiSequenceState } from "./phiSequencer";

export interface PhiSequenceOptions {
  /** Espera antes da primeira mensagem (a TV deixa o sinal de abertura e a tradução tocarem antes). */
  startDelayMs?: number;
  /** Toca o sinal de abertura no início. Na TV quem toca é o diretor, pelo evento do contato. */
  openCue?: boolean;
  /** Chamado quando a transmissão termina inteira (para a legenda do fechamento). */
  onFinished?: () => void;
}

/**
 * Liga o `PhiSequencer` ao React.
 *
 * - `runKey` nulo mostra o texto inteiro, sem som (recarga, votação, Hipátia).
 * - Trocar `runKey`, desativar `active` ou desmontar cancela a fala na hora e mostra o texto inteiro.
 * - Uma transmissão interrompida (pausa, avanço) ou concluída não recomeça ao reativar:
 *   uma nova reprodução precisa de uma nova chave.
 * - `reduced`: texto inteiro de imediato e um único motivo curto.
 * - Sem motor ou com o áudio bloqueado, o texto aparece no mesmo ritmo, em silêncio.
 */
export function usePhiSequence(engine: AudioEngine | null, messages: PhiMessage[], runKey: string | null, active: boolean, reduced: boolean, options: PhiSequenceOptions = {}): PhiSequenceState {
  const { startDelayMs = 0, openCue = true } = options;
  const onFinishedRef = useRef(options.onFinished);
  onFinishedRef.current = options.onFinished;
  const [state, setState] = useState<PhiSequenceState>(() => fullPhiState(messages));
  const messagesRef = useRef(messages);
  messagesRef.current = messages;
  const gateRef = useRef<PhiRunGate | null>(null);
  if (!gateRef.current) gateRef.current = new PhiRunGate();

  useEffect(() => {
    const list = messagesRef.current;
    const gate = gateRef.current!;
    if (!runKey || !gate.observe(runKey, active)) {
      setState(fullPhiState(list));
      return;
    }
    const sequencer = new PhiSequencer({
      engine,
      messages: list,
      runKey,
      reduced,
      startDelayMs,
      openCue,
      onUpdate: setState,
      onFinished: () => {
        gate.complete(runKey);
        onFinishedRef.current?.();
      },
    });
    sequencer.start();
    return () => sequencer.interrupt();
  }, [engine, runKey, active, reduced, startDelayMs, openCue]);

  return state;
}
