/**
 * Câmera fixa elevada e oblíqua da Base Horizonte (corte 2,5D).
 *
 * Coordenadas de planta: x para leste, y em direção ao observador, z para cima, em unidades
 * que equivalem a um pixel da TV 4K na visão geral. As faces visíveis de qualquer volume são
 * o topo, a face sul (frente) e a face oeste. É a mesma projeção do protótipo da Delegação 03.
 */
export const VIEW_W = 3840;
export const VIEW_H = 2160;

export const K = 0.16; // deslocamento lateral por profundidade
export const C = 0.8; // compressão da profundidade
export const HZ = 0.6; // altura vertical na tela
export const OX = 26;
export const OY = 300;

export type Pt = readonly [number, number];

export function P(x: number, y: number, z = 0): Pt {
  return [OX + x + K * y, OY + C * y - HZ * z];
}

export function pts(list: readonly Pt[]): string {
  return list.map(([x, y]) => `${x.toFixed(1)},${y.toFixed(1)}`).join(" ");
}

/** Quadrilátero do piso (ou de qualquer plano horizontal) entre dois cantos de planta. */
export function rectAt(x0: number, y0: number, x1: number, y1: number, z = 0): Pt[] {
  return [P(x0, y0, z), P(x1, y0, z), P(x1, y1, z), P(x0, y1, z)];
}

/** Matriz SVG que leva o plano do piso (z) para a tela; útil para padrões e decalques. */
export function floorMatrix(z = 0): string {
  return `matrix(1 0 ${K} ${C} ${OX} ${OY - HZ * z})`;
}

/** Caixa envolvente na tela de um retângulo de planta com paredes de altura h. */
export function screenBounds(x0: number, y0: number, x1: number, y1: number, h = 0) {
  const corners = [P(x0, y0, h), P(x1, y0, h), P(x0, y1, 0), P(x1, y1, 0), P(x0, y0, 0), P(x1, y1, h)];
  const xs = corners.map(([x]) => x);
  const ys = corners.map(([, y]) => y);
  return { x: Math.min(...xs), y: Math.min(...ys), w: Math.max(...xs) - Math.min(...xs), h: Math.max(...ys) - Math.min(...ys) };
}
