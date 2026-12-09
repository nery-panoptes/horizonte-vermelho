import type { AudioEngine } from "../../audio/engine";
import { usePhiSequence, type PhiMessage } from "../../audio/usePhiSequence";

/**
 * Transmissão de Phi com o texto revelado no ritmo dos bipes.
 * O texto completo também fica disponível para leitores de tela desde o início.
 */
export function PhiTransmission({ engine, messages, runKey, active, reduced, compact = false, startDelayMs = 0, openCue = true, onFinished }: {
  engine: AudioEngine | null;
  messages: PhiMessage[];
  runKey: string | null;
  active: boolean;
  reduced: boolean;
  compact?: boolean;
  startDelayMs?: number;
  openCue?: boolean;
  onFinished?: () => void;
}) {
  const sequence = usePhiSequence(engine, messages, runKey, active, reduced, { startDelayMs, openCue, onFinished });
  return (
    <div className={compact ? "phi-transmission phi-transmission--compact" : "phi-transmission"}>
      <p className="sr-only">{messages.map((message) => message.text).join(" ")}</p>
      <div aria-hidden="true">
        {messages.map((message, index) => {
          const text = sequence.texts[index] ?? "";
          if (!text && index > sequence.current && sequence.running) return null;
          return (
            <p key={message.id} className={index === 0 ? "phi-transmission__title" : "phi-transmission__line"} data-speaking={sequence.current === index || undefined}>
              {text}
              {sequence.current === index && text.length < message.text.length && <span className="phi-transmission__cursor">▍</span>}
            </p>
          );
        })}
      </div>
    </div>
  );
}
