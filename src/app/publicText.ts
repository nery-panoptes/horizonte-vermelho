/** Garante maiúscula no primeiro caractere alfabético visível, inclusive depois de colchetes. */
export function capitalizeVisibleStart(text: string): string {
  const index = text.search(/\p{L}/u);
  if (index < 0) return text;
  return `${text.slice(0, index)}${text[index].toLocaleUpperCase("pt-BR")}${text.slice(index + 1)}`;
}
