import type { Caption } from "../../audio/captionController";
import { capitalizeVisibleStart } from "../../app/publicText";

/** Legendas dos sons narrativos. Aparecem com ou sem áudio. */
export function CaptionStrip({ captions }: { captions: Caption[] }) {
  return (
    <div className="caption-strip" aria-live="polite" aria-label="Legendas dos sons">
      {captions.map((caption) => <p key={caption.key} className="caption-strip__item">{capitalizeVisibleStart(caption.text)}</p>)}
    </div>
  );
}
