// Renders the brag video frames: drives the real app in headless Chrome (GPU), one deterministic frame per step, 1920×1080 @ 30 fps.
// usage: node capture.mjs <devtools-port> <outDir> [fromFrame] [toFrame]
import fs from 'node:fs';
const [port, out, from = '0', to = '', dir = 'director.js'] = process.argv.slice(2);
fs.mkdirSync(out, { recursive: true });
const page = (await (await fetch(`http://127.0.0.1:${port}/json`)).json()).find((t) => t.type === 'page');
const ws = new WebSocket(page.webSocketDebuggerUrl); await new Promise((r) => (ws.onopen = r));
let id = 0; const pend = new Map(); ws.onmessage = (e) => { const m = JSON.parse(e.data); if (pend.has(m.id)) { pend.get(m.id)(m); pend.delete(m.id); } };
const send = (method, params = {}) => new Promise((res) => { const i = ++id; pend.set(i, res); ws.send(JSON.stringify({ id: i, method, params })); });
const ev = async (expr) => { const r = await send('Runtime.evaluate', { expression: expr, returnByValue: true, awaitPromise: true }); if (r.result?.exceptionDetails) throw new Error(r.result.exceptionDetails.exception?.description); return r.result?.result?.value; };
await send('Emulation.setDeviceMetricsOverride', { width: 1920, height: 1080, deviceScaleFactor: 1, mobile: false });
await ev(`window.dispatchEvent(new Event('resize')), 1`);
while (!(await ev(`!!(window.v2 && window.v2.festival && window.v2.capture)`))) await new Promise((r) => setTimeout(r, 1000));
if (!(await ev(`typeof window.__frame === 'function'`))) console.log(await ev(fs.readFileSync(new URL('./' + dir, import.meta.url), 'utf8')));
await ev(`document.fonts.ready.then(() => 1)`);
const FPS = await ev('window.__FPS || 30'), total = Math.round((await ev('__DUR')) * FPS), end = to ? +to : total, t0 = Date.now();
for (let f = +from; f < end; f++) {
  await ev(`__frame(${f / FPS})`);
  const r = await send('Page.captureScreenshot', { format: 'png', captureBeyondViewport: false });
  fs.writeFileSync(`${out}/f${String(f).padStart(5, '0')}.png`, Buffer.from(r.result.data, 'base64'));
  if (f % 30 === 0) console.log(`frame ${f}/${end}  ${((Date.now() - t0) / 1000).toFixed(0)}s`);
}
console.log('done', end - +from, 'frames'); process.exit(0);
