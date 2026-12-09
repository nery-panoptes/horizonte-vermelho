interface NumericAnswerInputProps {
  value: string;
  onChange: (value: string) => void;
  disabled?: boolean;
  placeholder?: string;
  ariaLabel: string;
}

/**
 * O banco numérico usa somente inteiros. No iPhone, `inputMode="numeric"`
 * oferece os algarismos, mas não o sinal de menos; por isso o aparelho tem
 * uma tecla física de sinal ao lado do campo.
 */
export function normalizeIntegerDraft(raw: string): string {
  const normalized = raw.replace(/[−–—]/g, "-").replace(/\s+/g, "");
  const negative = normalized.startsWith("-");
  const digits = normalized.replace(/\D/g, "");
  return `${negative ? "-" : ""}${digits}`;
}

export function isCompleteIntegerDraft(raw: string): boolean {
  return /^-?\d+$/.test(normalizeIntegerDraft(raw));
}

export function toggleIntegerSign(raw: string): string {
  const normalized = normalizeIntegerDraft(raw);
  return normalized.startsWith("-") ? normalized.slice(1) : `-${normalized}`;
}

export function NumericAnswerInput({ value, onChange, disabled = false, placeholder = "Digite a resposta", ariaLabel }: NumericAnswerInputProps) {
  const negative = normalizeIntegerDraft(value).startsWith("-");
  return (
    <div className="number-entry">
      <input
        aria-label={ariaLabel}
        inputMode="numeric"
        pattern="-?[0-9]*"
        value={value}
        onChange={(event) => onChange(normalizeIntegerDraft(event.target.value))}
        placeholder={placeholder}
        disabled={disabled}
        autoComplete="off"
      />
      <button
        className={`number-entry__sign${negative ? " is-negative" : ""}`}
        type="button"
        aria-pressed={negative}
        aria-label={negative ? "Remover sinal negativo" : "Usar resposta negativa"}
        onClick={() => onChange(toggleIntegerSign(value))}
        disabled={disabled}
      >
        <span aria-hidden="true">−</span>
        <small aria-hidden="true">Sinal</small>
      </button>
    </div>
  );
}
