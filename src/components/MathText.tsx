import { Fragment, type ReactNode } from "react";

const MATH_MARKUP = /\^\(([^()]*)\)|\^([A-Za-z0-9+\-−]+)|_([A-Za-z0-9]+)/g;

function normalizeExponent(value: string): string {
  return value.trim().replaceAll("-", "−").replace(/\s*−\s*/g, " − ");
}

/**
 * Tipografia matemática somente para exibição. A string original continua
 * intacta no banco e no valor enviado à correção da resposta.
 */
export function MathText({ text }: { text: string }) {
  const nodes: ReactNode[] = [];
  let cursor = 0;
  let match: RegExpExecArray | null;
  MATH_MARKUP.lastIndex = 0;
  while ((match = MATH_MARKUP.exec(text)) !== null) {
    if (match.index > cursor) nodes.push(text.slice(cursor, match.index));
    if (match[3] !== undefined) nodes.push(<sub key={`sub-${match.index}`}>{match[3]}</sub>);
    else nodes.push(<sup key={`sup-${match.index}`}>{normalizeExponent(match[1] ?? match[2])}</sup>);
    cursor = match.index + match[0].length;
  }
  if (cursor < text.length) nodes.push(text.slice(cursor));
  return <span className="math-text">{nodes.map((node, index) => <Fragment key={index}>{node}</Fragment>)}</span>;
}

/** Remove o prefixo A:/B:/C:/D: que já é desenhado pela tecla da alternativa. */
export function choiceMathLabel(option: string, index: number): string {
  const letter = String.fromCharCode(65 + index);
  return option.replace(new RegExp(`^${letter}:\\s*`), "");
}
