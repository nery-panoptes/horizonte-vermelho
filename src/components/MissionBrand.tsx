export const MISSION_BRAND_ASSET = "/brand/horizonte-vermelho-emblema-oficial.png";

export function MissionBrand({
  variant = "full",
  className = "",
  decorative = false,
}: {
  variant?: "full" | "emblem";
  className?: string;
  decorative?: boolean;
}) {
  const classes = ["mission-brand", `mission-brand--${variant}`, className].filter(Boolean).join(" ");
  return (
    <span className={classes} role={decorative ? undefined : "img"} aria-label={decorative ? undefined : "Emblema oficial da Missão Horizonte Vermelho"} aria-hidden={decorative || undefined}>
      <img src={MISSION_BRAND_ASSET} alt="" draggable={false} decoding="async" />
    </span>
  );
}
