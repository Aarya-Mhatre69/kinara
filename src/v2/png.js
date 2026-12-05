// Minimal 8-bit PNG decoder (gray / RGB / RGBA, non-interlaced). Avoids canvas colour-management and alpha premultiplication,
// so packed data (heights in R,G; masks in RGBA) survives exactly.
export async function decodePNG(buf) {
  const u = new Uint8Array(buf), dv = new DataView(buf);
  if (dv.getUint32(0) !== 0x89504e47) throw new Error('not a PNG');
  let o = 8, w = 0, h = 0, ch = 1; const idat = [];
  while (o + 12 <= u.length) {
    const len = dv.getUint32(o), type = String.fromCharCode(u[o + 4], u[o + 5], u[o + 6], u[o + 7]);
    if (type === 'IHDR') {
      w = dv.getUint32(o + 8); h = dv.getUint32(o + 12);
      const depth = u[o + 16], ct = u[o + 17], il = u[o + 20];
      if (depth !== 8 || il !== 0 || ![0, 2, 4, 6].includes(ct)) throw new Error('unsupported PNG layout');
      ch = ct === 0 ? 1 : ct === 2 ? 3 : ct === 4 ? 2 : 4;
    } else if (type === 'IDAT') idat.push(u.subarray(o + 8, o + 8 + len));
    else if (type === 'IEND') break;
    o += 12 + len;
  }
  const raw = new Uint8Array(await new Response(new Blob(idat).stream().pipeThrough(new DecompressionStream('deflate'))).arrayBuffer());
  const stride = w * ch, out = new Uint8Array(h * stride);
  for (let y = 0; y < h; y++) {
    const f = raw[y * (stride + 1)], src = y * (stride + 1) + 1, dst = y * stride, up = dst - stride;
    for (let x = 0; x < stride; x++) {
      const r = raw[src + x], a = x >= ch ? out[dst + x - ch] : 0, b = y > 0 ? out[up + x] : 0, c = x >= ch && y > 0 ? out[up + x - ch] : 0;
      let v;
      switch (f) {
        case 0: v = r; break;
        case 1: v = r + a; break;
        case 2: v = r + b; break;
        case 3: v = r + ((a + b) >> 1); break;
        default: { const p = a + b - c, pa = Math.abs(p - a), pb = Math.abs(p - b), pc = Math.abs(p - c); v = r + (pa <= pb && pa <= pc ? a : pb <= pc ? b : c); }
      }
      out[dst + x] = v & 255;
    }
  }
  return { w, h, ch, data: out };
}
