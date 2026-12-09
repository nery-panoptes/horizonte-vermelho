export function ResourceBar({ label, value, inverse = false }: { label: string; value: number; inverse?: boolean }) {
  const clamped = Math.max(0, Math.min(100, value));
  const visual = inverse ? 100 - clamped : clamped;
  return (
    <div className="resource">
      <div className="resource__header"><span>{label}</span><strong>{Math.round(clamped)}%</strong></div>
      <div className="resource__track" role="meter" aria-label={label} aria-valuemin={0} aria-valuemax={100} aria-valuenow={clamped}>
        <span style={{ width: `${visual}%` }} />
      </div>
    </div>
  );
}
