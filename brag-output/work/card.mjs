// screenshot card.html at an exact size. usage: node card.mjs <port> <url> <w> <h> <out>
import fs from 'node:fs';
const [port, url, w, h, out] = process.argv.slice(2);
const page = (await (await fetch(`http://127.0.0.1:${port}/json`)).json()).find((t) => t.type === 'page');
const ws = new WebSocket(page.webSocketDebuggerUrl); await new Promise((r) => (ws.onopen = r));
let id = 0; const pend = new Map(); ws.onmessage = (e) => { const m = JSON.parse(e.data); if (pend.has(m.id)) { pend.get(m.id)(m); pend.delete(m.id); } };
const send = (method, params = {}) => new Promise((res) => { const i = ++id; pend.set(i, res); ws.send(JSON.stringify({ id: i, method, params })); });
await send('Emulation.setDeviceMetricsOverride', { width: +w, height: +h, deviceScaleFactor: 1, mobile: false });
await send('Page.navigate', { url }); await new Promise((r) => setTimeout(r, 2500));
await send('Runtime.evaluate', { expression: 'document.fonts.ready.then(()=>1)', awaitPromise: true }); await new Promise((r) => setTimeout(r, 800));
const r = await send('Page.captureScreenshot', { format: 'jpeg', quality: 92 }); fs.writeFileSync(out, Buffer.from(r.result.data, 'base64')); console.log(out);
process.exit(0);
