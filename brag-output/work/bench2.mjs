// frame-time benchmark at fixed views (median of 60 full composer frames). usage: node bench.mjs <port> <url>
const [port, url] = process.argv.slice(2);
const page = (await (await fetch(`http://127.0.0.1:${port}/json`)).json()).find((t) => t.type === 'page');
const ws = new WebSocket(page.webSocketDebuggerUrl); await new Promise((r) => (ws.onopen = r));
let id = 0; const pend = new Map(); ws.onmessage = (e) => { const m = JSON.parse(e.data); if (pend.has(m.id)) { pend.get(m.id)(m); pend.delete(m.id); } };
const send = (method, params = {}) => new Promise((res) => { const i = ++id; pend.set(i, res); ws.send(JSON.stringify({ id: i, method, params })); });
const ev = async (x) => { const r = await send('Runtime.evaluate', { expression: x, returnByValue: true, awaitPromise: true }); if (r.result?.exceptionDetails) throw new Error(r.result.exceptionDetails.exception?.description); return r.result?.result?.value; };
await send('Emulation.setDeviceMetricsOverride', { width: 1600, height: 900, deviceScaleFactor: 1, mobile: false });
await send('Page.navigate', { url }); await new Promise((r) => setTimeout(r, 3000));
while (!(await ev(`!!(window.v2 && window.v2.festival && window.v2.capture)`))) await new Promise((r) => setTimeout(r, 1000));
const PRE = process.argv[4] || ""; console.log(await ev(`(async()=>{${PRE};const v=window.v2,r=v.renderer,gl=r.getContext(),px=new Uint8Array(4);v.capture.pause();document.querySelector('#speedseg [data-s="0"]').click();v.weather.setMode('clear');v.setHour(15.5);
const m=v.life.hubs.find(h=>h.pois.market).pois.market.c,y=v.groundH(m[0],m[1]),t=v.town;
const views={street:[[m[0]-34,y+19,m[1]+46],[m[0],y+1,m[1]]],apart:[[t.x+60,v.groundH(t.x,t.z)+28,t.z+70],[t.x+10,v.groundH(t.x,t.z)+6,t.z+10]],aerial:[[t.x+700,420,t.z+800],[t.x,0,t.z]]};const out={};
for(const k in views){for(let i=0;i<12;i++){v.camera.position.set(...views[k][0]);v.controls.target.set(...views[k][1]);v.capture.step(33)}
const go=()=>{v.composer.render();gl.readPixels(0,0,1,1,gl.RGBA,gl.UNSIGNED_BYTE,px)};for(let i=0;i<15;i++)go();const a=[];for(let i=0;i<60;i++){const s=performance.now();go();a.push(performance.now()-s)}a.sort((x,z)=>x-z);out[k]=+a[30].toFixed(1)}return JSON.stringify(out)})()`));
process.exit(0);
