import { useCallback, useEffect, useState, type KeyboardEvent, type ReactNode } from "react";
import { SECTORS } from "../../../app/config";
import type { SectorId, SessionState } from "../../../domain";
import { RESOURCE_LABELS, SECTOR_BANK, sectorResource, type CrewMember } from "./crew";
import { CommsAntenna, SectorGlyph, SectorInstruments } from "./instruments";
import { MissionBrand } from "../../../components/MissionBrand";

/** Placa de modelo gravada em cada aparelho: família comum, função própria. */
export const TERMINAL_MODEL: Record<SectorId, { code: string; device: string }> = {
  life_support: { code: "SV-2", device: "Analisador atmosférico" },
  energy: { code: "EN-4", device: "Distribuidor de carga" },
  biohabitat: { code: "BH-3", device: "Leitor biológico" },
  communications: { code: "CN-1", device: "Rádio de navegação" },
};

export function useOnline(): boolean {
  const [online, setOnline] = useState(() => (typeof navigator === "undefined" ? true : navigator.onLine !== false));
  useEffect(() => {
    const up = () => setOnline(true);
    const down = () => setOnline(false);
    window.addEventListener("online", up);
    window.addEventListener("offline", down);
    return () => { window.removeEventListener("online", up); window.removeEventListener("offline", down); };
  }, []);
  return online;
}

const CONTRAST_KEY = "hv:terminal:contraste";

/** Preferência de alto contraste do aparelho; também segue `prefers-contrast: more` pelo CSS. */
export function useHighContrast(): [boolean, () => void] {
  const [high, setHigh] = useState(() => {
    try { return localStorage.getItem(CONTRAST_KEY) === "alto"; } catch { return false; }
  });
  const toggle = useCallback(() => {
    setHigh((current) => {
      const next = !current;
      try { localStorage.setItem(CONTRAST_KEY, next ? "alto" : "normal"); } catch { /* aparelho sem armazenamento */ }
      return next;
    });
  }, []);
  return [high, toggle];
}

export interface TerminalKey { id: string; label: string; badge?: string; badgeLabel?: string }

/** Teclas físicas de página. Semântica de abas: setas, Home e End trocam de página. */
export function TerminalKeys({ keys, current, onSelect, panelId }: { keys: TerminalKey[]; current: string; onSelect: (id: string) => void; panelId: string }) {
  const onKeyDown = (event: KeyboardEvent<HTMLButtonElement>, index: number) => {
    const last = keys.length - 1;
    const target = event.key === "ArrowRight" ? (index === last ? 0 : index + 1)
      : event.key === "ArrowLeft" ? (index === 0 ? last : index - 1)
        : event.key === "Home" ? 0 : event.key === "End" ? last : null;
    if (target === null) return;
    event.preventDefault();
    onSelect(keys[target].id);
    const buttons = event.currentTarget.parentElement?.querySelectorAll<HTMLButtonElement>("[role=tab]");
    buttons?.[target]?.focus();
  };
  return (
    <div className="term__keys" role="tablist" aria-label="Páginas do terminal">
      {keys.map((key, index) => (
        <button key={key.id} id={`tecla-${key.id}`} type="button" role="tab" className="term__key" aria-label={key.badge ? `${key.label}, ${key.badgeLabel ?? key.badge}` : key.label} aria-selected={current === key.id} aria-controls={panelId} tabIndex={current === key.id ? 0 : -1} onClick={() => onSelect(key.id)} onKeyDown={(event) => onKeyDown(event, index)}>
          <span className="term__key-lamp" aria-hidden="true" />
          <span className="term__key-label">{key.label}</span>
          {key.badge && <span className="term__key-badge" aria-hidden="true">{key.badge}</span>}
        </button>
      ))}
    </div>
  );
}

export function Lamp({ on, label, state }: { on: boolean; label: string; state: string }) {
  return <span className={`term__lamp ${on ? "is-on" : ""}`}><i aria-hidden="true" /><span className="term__lamp-label">{label}</span><strong>{state}</strong></span>;
}

export function TerminalShell({ sectorId, state, highContrast, paused = false, keys, foot, overlay, skin, instruments, children }: {
  sectorId: SectorId;
  state: SessionState;
  highContrast: boolean;
  paused?: boolean;
  keys?: ReactNode;
  foot?: ReactNode;
  overlay?: ReactNode;
  /** Variante visual temporária do aparelho (ex.: módulo de Phi no terminal de Energia). */
  skin?: "phi-module";
  /** Instrumentos próprios da variante, no lugar dos instrumentos do setor. */
  instruments?: ReactNode;
  children: ReactNode;
}) {
  const bank = SECTOR_BANK[sectorId];
  const model = TERMINAL_MODEL[sectorId];
  const resource = sectorResource(state, sectorId);
  return (
    <main className={`term term--${bank} ${skin ? `term--${skin}` : ""} ${paused ? "is-paused" : ""}`} data-sector={sectorId} data-contraste={highContrast ? "alto" : "normal"}>
      <div className="term__case">
        <div className="term__case-texture" aria-hidden="true" />
        {sectorId === "communications" && <CommsAntenna />}
        <header className="term__head" inert={paused}>
          <MissionBrand variant="emblem" className="term__mission-brand" />
          <div className="term__plate">
            <SectorGlyph sectorId={sectorId} className="term__glyph" />
            <div>
              <span className="term__model">{skin === "phi-module" ? `${model.code} · Interface do módulo Phi` : `${model.code} · ${model.device}`}</span>
              <h1 className="term__name">{SECTORS[sectorId].name}</h1>
            </div>
          </div>
          {instruments ?? <SectorInstruments sectorId={sectorId} label={RESOURCE_LABELS[resource]} value={state.resources[resource]} />}
        </header>
        <div className="term__bezel">
          <span className="term__screw term__screw--tl" aria-hidden="true" />
          <span className="term__screw term__screw--tr" aria-hidden="true" />
          <span className="term__screw term__screw--bl" aria-hidden="true" />
          <span className="term__screw term__screw--br" aria-hidden="true" />
          <div className="crt">
            <div className="crt__content" inert={paused}>{children}</div>
            {overlay}
            <div className="crt__fx" aria-hidden="true" />
          </div>
        </div>
        {keys && <div className="term__keys-wrap" inert={paused}>{keys}</div>}
        <footer className="term__foot" inert={paused}>{foot}</footer>
      </div>
    </main>
  );
}

/**
 * Retrato do banco aprovado tratado como fotografia de prontuário num visor CRT:
 * quadro de identificação, régua, retícula, varredura, ruído, código e telemetria.
 */
export function CrtPortrait({ member, variant, code, telemetry }: { member: CrewMember | undefined; variant: "dossie" | "ficha" | "mini"; code?: string; telemetry?: string[] }) {
  const describe = variant === "dossie";
  return (
    <figure className={`crt-photo crt-photo--${variant}`}>
      <div className="crt-photo__frame">
        {member?.portraitUrl
          ? <img src={member.portraitUrl} alt={describe ? member.portraitAlt : ""} width={512} height={512} decoding="async" draggable={false} />
          : <span className="crt-photo__empty">{member ? "FORA DE QUADRO" : "SEM REGISTRO"}</span>}
        <span className="crt-photo__fx" aria-hidden="true" />
        <span className="crt-photo__reticle" aria-hidden="true" />
        {variant !== "mini" && <span className="crt-photo__ruler" aria-hidden="true" />}
        {variant !== "mini" && <MissionBrand variant="emblem" className="crt-photo__mission-patch" decorative />}
        {code && variant !== "mini" && <span className="crt-photo__code" aria-hidden="true">{code}</span>}
      </div>
      {telemetry && telemetry.length > 0 && <figcaption className="crt-photo__telemetry">{telemetry.map((line) => <span key={line}>{line}</span>)}</figcaption>}
    </figure>
  );
}
