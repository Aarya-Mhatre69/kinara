// Fixed comparison views for realism work: town centre 16:55, market street level 10:30, coast at dawn. usage: node views.mjs <port> <url> <outDir> <tag>
import fs from 'node:fs';
const [port, url, out, tag] = process.argv.slice(2); fs.mkdirSync(out, { recursive: true });
const page = (await (await fetch(`http://127.0.0.1:${port}/json`)).json()).find((t) => t.type === 'page');
const ws = new WebSocket(page.webSocketDebuggerUrl); await new Promise((r) => (ws.onopen = r));
let id = 0; const pend = new Map(); ws.onmessage = (e) => { const m = JSON.parse(e.data); if (pend.has(m.id)) { pend.get(m.id)(m); pend.delete(m.id); } };
const send = (method, params = {}) => new Promise((res) => { const i = ++id; pend.set(i, res); ws.send(JSON.stringify({ id: i, method, params })); });
const ev = async (x) => { const r = await send('Runtime.evaluate', { expression: x, returnByValue: true, awaitPromise: true }); if (r.result?.exceptionDetails) throw new Error(r.result.exceptionDetails.exception?.description); return r.result?.result?.value; };
await send('Emulation.setDeviceMetricsOverride', { width: 1600, height: 900, deviceScaleFactor: 1, mobile: false });
await send('Page.navigate', { url }); await new Promise((r) => setTimeout(r, 3000));
while (!(await ev(`!!(window.v2 && window.v2.festival && window.v2.capture)`))) await new Promise((r) => setTimeout(r, 1000));
await ev(`(async()=>{await document.fonts.ready;document.body.classList.add('photo');window.v2.capture.pause();document.querySelector('#speedseg [data-s="0"]').click();window.v2.weather.setMode('clear');for(let i=0;i<200;i++)window.v2.weather.update(0.5);return 1})()`);
const V = {
  town: `(()=>{const v=window.v2,t=v.town,y=v.groundH(t.x,t.z);v.setHour(16.9);v.camera.position.set(t.x+170,y+150,t.z+210);v.controls.target.set(t.x,y,t.z);return 1})()`,
  street: `(()=>{const v=window.v2,m=v.life.hubs.find(h=>h.pois.market).pois.market.c,y=v.groundH(m[0],m[1]);v.setHour(10.5);v.camera.position.set(m[0]-34,y+19,m[1]+46);v.controls.target.set(m[0],y+1,m[1]);return 1})()`,
  facade: `(()=>{const v=window.v2,m=v.life.hubs.find(h=>h.pois.market).pois.market.c,y=v.groundH(m[0],m[1]);v.setHour(9.8);v.camera.position.set(m[0]+14,y+9,m[1]-30);v.controls.target.set(m[0]-6,y+5,m[1]+8);return 1})()`,
  apart: `(()=>{const v=window.v2,t=v.town,y=v.groundH(t.x,t.z);v.setHour(10.2);v.camera.position.set(t.x+60,y+28,t.z+70);v.controls.target.set(t.x+10,y+6,t.z+10);return 1})()`,
  coast: `(()=>{const v=window.v2,s=v.shorePt||v.town,y=v.groundH(s.x,s.z);v.setHour(6.9);v.camera.position.set(s.x+260,y+90,s.z+260);v.controls.target.set(s.x,y,s.z);return 1})()`,
};
for (const [name, js] of Object.entries(V)) {
  await ev(js); for (let i = 0; i < 40; i++) { await ev(`window.v2.capture.step(33)`); }
  const r = await send('Page.captureScreenshot', { format: 'jpeg', quality: 88 }); fs.writeFileSync(`${out}/${name}_${tag}.jpg`, Buffer.from(r.result.data, 'base64')); console.log(name);
}
process.exit(0);
