/** Blickrichtung der Kamera um die Hochachse. Die Pfeiltasten richten sich danach. */
let theta = Math.PI / 4 - 0.12;

export function setViewTheta(next: number) {
  theta = next;
}

/**
 * Blickrichtung und rechte Seite auf dem Boden, auf die nächste Weltachse gerundet.
 * So bleibt ein Schritt auf dem Raster, auch wenn die Kamera schräg steht.
 */
export function groundAxes(): { forward: [number, number]; right: [number, number] } {
  const lookX = -Math.sin(theta);
  const lookZ = -Math.cos(theta);
  const forward: [number, number] =
    Math.abs(lookX) >= Math.abs(lookZ) ? [Math.sign(lookX) || 1, 0] : [0, Math.sign(lookZ) || -1];
  return { forward, right: [-forward[1], forward[0]] };
}
