// Terrain, noise and lane layout. Units are metres. -Z is the sea (west), +Z is inland (east).
export const lerp = (a, b, t) => a + (b - a) * t;
export const clamp = (x, a, b) => Math.min(b, Math.max(a, x));
export const smooth = (a, b, x) => { const t = clamp((x - a) / (b - a), 0, 1); return t * t * (3 - 2 * t); };

export function mulberry32(a) {
  return () => {
    a |= 0; a = (a + 0x6D2B79F5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}
const hash = (x, y) => { const s = Math.sin(x * 127.1 + y * 311.7) * 43758.5453; return s - Math.floor(s); };
function vnoise(x, y) {
  const xi = Math.floor(x), yi = Math.floor(y), xf = x - xi, yf = y - yi;
  const u = xf * xf * (3 - 2 * xf), v = yf * yf * (3 - 2 * yf);
  return lerp(lerp(hash(xi, yi), hash(xi + 1, yi), u), lerp(hash(xi, yi + 1), hash(xi + 1, yi + 1), u), v);
}
export function fbm(x, y) {
  let a = 0.5, s = 0, f = 1;
  for (let i = 0; i < 4; i++) { s += a * vnoise(x * f, y * f); f *= 2; a *= 0.5; }
  return s;
}

// Lane grid of the village (also drives routing)
export const COLS = [-100, -50, 0, 50, 100];
export const ROWS = [12, 40, 85, 125];
export const LANE_W = 4.4;

// Shoreline is straight through the village, curving away outside it.
export const shoreZ = (x) => 14 * Math.sin(x * 0.009 + 0.5) * smooth(100, 250, Math.abs(x));
// Creek to the east (flamingos, mangroves)
export const creekX = (z) => 220 + 25 * Math.sin(z * 0.015);

export function heightAt(x, z) {
  const d = z - shoreZ(x);
  let h;
  if (d < 0) h = -0.4 - 8 * smooth(0, 90, -d) - 20 * smooth(150, 500, -d);
  else h = 1.6 * smooth(0, 25, d);
  const outside = Math.max(smooth(115, 160, Math.abs(x)), smooth(135, 200, z));
  if (d > 0) {
    h += 0.5 * (fbm(x * 0.04, z * 0.04) - 0.5) * outside * smooth(10, 40, d);
    h += smooth(200, 520, d) * (70 * fbm(x * 0.005 + 10, z * 0.005) + 20);
  }
  const c = Math.abs(x - creekX(z));
  const cut = (1 - smooth(12, 30, c)) * (1 - smooth(240, 320, z));
  h = lerp(h, -2.4, cut);
  return h;
}

// Same 3 waves as the water shader (keeps boats bobbing in sync)
const WAVES = [
  [1, -0.6, 0.045, 0.35, 0.9],
  [0.3, -1, 0.08, 0.2, 1.2],
  [-0.7, -0.5, 0.15, 0.1, 1.7],
].map(([x, z, f, a, s]) => { const l = Math.hypot(x, z); return [x / l, z / l, f, a, s]; });
export function waveH(x, z, t) {
  const damp = lerp(0.25, 1, smooth(0, 40, -(z - shoreZ(x))));
  let h = 0;
  for (const [dx, dz, f, a, s] of WAVES) h += a * Math.sin((x * dx + z * dz) * f + t * s);
  return h * damp;
}
