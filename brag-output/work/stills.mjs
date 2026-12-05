// Clean stills (no captions) for the README gallery, from the same deterministic director as the film.
// usage: node stills.mjs <port> <outDir>
import fs from 'node:fs';
const [port, out] = process.argv.slice(2); fs.mkdirSync(out, { recursive: true });
const page = (await (await fetch(`http://127.0.0.1:${port}/json`)).json()).find((t) => t.type === 'page');
const ws = new WebSocket(page.webSocketDebuggerUrl); await new Promise((r) => (ws.onopen = r));
let id = 0; const pend = new Map(); ws.onmessage = (e) => { const m = JSON.parse(e.data); if (pend.has(m.id)) { pend.get(m.id)(m); pend.delete(m.id); } };
const send = (method, params = {}) => new Promise((res) => { const i = ++id; pend.set(i, res); ws.send(JSON.stringify({ id: i, method, params })); });
const ev = async (x) => { const r = await send('Runtime.evaluate', { expression: x, returnByValue: true, awaitPromise: true }); if (r.result?.exceptionDetails) throw new Error(r.result.exceptionDetails.exception?.description); return r.result?.result?.value; };
await send('Emulation.setDeviceMetricsOverride', { width: 1920, height: 1080, deviceScaleFactor: 1, mobile: false });
while (!(await ev(`!!(window.v2 && window.v2.festival && window.v2.capture)`))) await new Promise((r) => setTimeout(r, 1000));
await ev(`window.dispatchEvent(new Event('resize')), 1`);
if (!(await ev(`typeof window.__frame === 'function'`))) await ev(fs.readFileSync(new URL('./director.js', import.meta.url), 'utf8'));
await ev(`document.getElementById('vo').style.display='none', 1`);
// [name, shot start (s), still time (s)]
const S = [['dusk', 3.0, 5.6], ['follow', 6.0, 9.6], ['train', 10.5, 12.3], ['boats', 12.75, 14.4], ['monsoon', 15.0, 16.8], ['diwali', 17.25, 19.0], ['nightfall', 19.5, 21.5]];
for (const [name, a, t] of S) {
  for (let f = Math.round(a * 30); f <= Math.round(t * 30); f++) await ev(`__frame(${f / 30})`);
  const r = await send('Page.captureScreenshot', { format: 'png' }); fs.writeFileSync(`${out}/${name}.png`, Buffer.from(r.result.data, 'base64')); console.log(name);
}
process.exit(0);
