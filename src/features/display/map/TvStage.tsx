import { useEffect, useState, type ReactNode } from "react";
import { VIEW_H, VIEW_W } from "./projection";

function fitScale(): number {
  if (typeof window === "undefined") return 1;
  return Math.min(window.innerWidth / VIEW_W, window.innerHeight / VIEW_H);
}

/**
 * Palco fixo de 3840 × 2160 escalado para caber na janela, sem rolagem.
 * Em 4K a escala é 1; em Full HD, 0,5. Tudo dentro é desenhado em pixels da TV 4K.
 */
export function TvStage({ children, className = "", hidden = false }: { children: ReactNode; className?: string; hidden?: boolean }) {
  const [scale, setScale] = useState(fitScale);
  useEffect(() => {
    const update = () => setScale(fitScale());
    window.addEventListener("resize", update);
    return () => window.removeEventListener("resize", update);
  }, []);
  return (
    <div className="tv-viewport" hidden={hidden} style={hidden ? { display: "none" } : undefined}>
      <div className={`tv-stage ${className}`} style={{ width: VIEW_W, height: VIEW_H, transform: `translate(-50%, -50%) scale(${scale})` }} data-scale={scale.toFixed(3)}>
        {children}
      </div>
    </div>
  );
}
