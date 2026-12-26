// Medición real por CDP. El navegador usa SwiftShader en este entorno sin GPU.
const fs = require('node:fs');
const path = require('node:path');
const http = require('node:http');
const assert = require('node:assert/strict');
const { spawn } = require('node:child_process');
const root = path.resolve(__dirname, '..');
const output = path.resolve(root, process.env.PERF_OUTPUT || 'verification/performance');
const baseline = path.resolve(root, process.env.PERF_BASELINE || 'verification/performance-before');
const version = process.argv.includes('--before') ? 'before' : 'after';
const duration = Math.max(60, Number(process.env.PERF_SECONDS) || 60);
const selected = process.env.PERF_CASE;
const delay = ms => new Promise(resolve => setTimeout(resolve, ms));
const cases = [
  { name: 'desktop', width: 1366, height: 768, dpr: 1, mobile: false, cpu: 1, cores: 8, memory: 8 },
  { name: 'mobile-cpu4', width: 390, height: 844, dpr: 2, mobile: true, cpu: 4, cores: 2, memory: 2 }
].filter(c => !selected || c.name === selected);
const samplingExport = `
export function __performanceSample(){
 if(!app)return null;
 const buffers=new Set(), materials=new Set();let bytes=0, stars=0,trailCapacity=0,trailLive=0;
 app.scene.traverse(object=>{
   if(object.material)materials.add(object.material);
   if(!object.geometry)return;
   const geometry=object.geometry;
   for(const attribute of [...Object.values(geometry.attributes),geometry.index]){
     if(attribute?.array&&!buffers.has(attribute.array.buffer)){buffers.add(attribute.array.buffer);bytes+=attribute.array.byteLength;}
   }
   if(object.name.includes('estelares'))stars=Math.min(geometry.attributes.position.count,geometry.drawRange.count);
   if(object.name.includes('Polvo luminoso')){
     trailCapacity=geometry.attributes.position.count;
     const birth=geometry.attributes.aBirth?.array,life=geometry.attributes.aDuration?.array;
     if(birth)for(let i=0;i<birth.length;i++)if(birth[i]<=app.animation.elapsed&&app.animation.elapsed-birth[i]<life[i])trailLive++;
   }
 });
 return {elapsed:app.animation.elapsed,state:app.animation.state,quality:app.quality,
   distance:app.rig.distance,zoom:app.rig.currentZoom,rotation:app.bouquetGroup.rotation.y,
   calls:app.renderer.info.render.calls,triangles:app.renderer.info.render.triangles,
   geometries:app.renderer.info.memory.geometries,materials:materials.size,
   typedArrayBytes:bytes,stars,trailCapacity,trailLive};
}`;
const server = http.createServer((req, res) => {
  const name = decodeURIComponent(new URL(req.url, 'http://localhost').pathname);
  const relative = name === '/' ? 'index.html' : name.slice(1);
  const fromSnapshot = version === 'before' && /^(js\/|css\/|shaders\/|index\.html$)/.test(relative);
  const base = fromSnapshot ? baseline : root;
  const filename = path.resolve(base, relative);
  if (!filename.startsWith(base + path.sep)) { res.writeHead(403).end(); return; }
  fs.readFile(filename, (error, buffer) => {
    if (error) { res.writeHead(404).end(); return; }
    const ext = path.extname(filename);
    res.setHeader('Content-Type', ext === '.js' ? 'text/javascript' : ext === '.css' ? 'text/css' : ext === '.glsl' ? 'text/plain' : 'text/html');
    res.setHeader('Cache-Control', 'no-store');
    res.end(relative === 'js/main.js' ? buffer.toString() + samplingExport : buffer);
  });
});

function profileSummary(profile) {
  const nodes = new Map(profile.nodes.map(n => [n.id, n]));
  const times = new Map();
  for (let i = 0; i < (profile.samples?.length || 0); i++) {
    const n = nodes.get(profile.samples[i]);
    const key = `${n.callFrame.functionName || '(anonymous)'} @ ${n.callFrame.url.split('/').slice(-2).join('/')}:${n.callFrame.lineNumber + 1}`;
    times.set(key, (times.get(key) || 0) + (profile.timeDeltas?.[i] || 0));
  }
  return [...times].sort((a, b) => b[1] - a[1]).slice(0, 18).map(([name, us]) => ({ name, sampledMs: us / 1000 }));
}

(async () => {
  fs.mkdirSync(output, { recursive: true });
  await new Promise(resolve => server.listen(4176, '127.0.0.1', resolve));
  const browser = spawn(process.env.BROWSER_PATH || 'C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe',
    ['--headless=new', '--no-sandbox', '--in-process-gpu', '--use-gl=angle', '--use-angle=swiftshader',
      '--enable-unsafe-swiftshader', '--enable-webgl', '--ignore-gpu-blocklist', '--no-first-run', '--no-default-browser-check',
      '--remote-debugging-port=9225', '--user-data-dir=' + path.join(root, '.browser-test-performance'), 'about:blank'],
    { windowsHide: true, stdio: 'ignore' });
  let ws, call;
  try {
    let pages;
    for (let i = 0; i < 40; i++) { try { pages = await (await fetch('http://127.0.0.1:9225/json', { signal: AbortSignal.timeout(1000) })).json(); break; } catch { await delay(250); } }
    assert(pages, 'No se pudo iniciar Edge');
    ws = new WebSocket(pages.find(p => p.type === 'page').webSocketDebuggerUrl);
    await new Promise(resolve => ws.addEventListener('open', resolve, { once: true }));
    let sequence = 0;
    const pending = new Map(), errors = [];
    ws.addEventListener('message', event => {
      const message = JSON.parse(event.data);
      if (message.id) {
        const promise = pending.get(message.id); pending.delete(message.id);
        message.error ? promise.reject(message.error) : promise.resolve(message.result);
      } else if (message.method === 'Runtime.exceptionThrown') errors.push(message.params);
      else if (message.method === 'Runtime.consoleAPICalled' && message.params.type === 'error') errors.push(message.params);
      else if (message.method === 'Log.entryAdded' && message.params.entry.level === 'error') errors.push(message.params.entry);
    });
    call = (method, params = {}) => new Promise((resolve, reject) => {
      const id = ++sequence; pending.set(id, { resolve, reject }); ws.send(JSON.stringify({ id, method, params }));
    });
    const evaluate = async expression => {
      const result = await call('Runtime.evaluate', { expression, awaitPromise: true, returnByValue: true });
      if (result.exceptionDetails) throw Error(JSON.stringify(result.exceptionDetails));
      return result.result.value;
    };
    await call('Runtime.enable'); await call('Log.enable'); await call('Page.enable'); await call('Performance.enable');
    await call('Profiler.enable'); await call('Profiler.setSamplingInterval', { interval: 2000 });
    for (const test of cases) {
      await call('Page.navigate', { url: 'about:blank' });
      await call('Emulation.setCPUThrottlingRate', { rate: test.cpu });
      await call('Emulation.setDeviceMetricsOverride', { width: test.width, height: test.height, deviceScaleFactor: test.dpr, mobile: test.mobile });
      await call('Emulation.setTouchEmulationEnabled', { enabled: test.mobile });
      const { identifier } = await call('Page.addScriptToEvaluateOnNewDocument', { source: `
        Object.defineProperty(navigator,'hardwareConcurrency',{get:()=>${test.cores}});
        Object.defineProperty(navigator,'deviceMemory',{get:()=>${test.memory}});
        const nativeRAF=window.requestAnimationFrame.bind(window);
        window.__measurement={intervals:new Float64Array(20000),work:new Float64Array(20000),count:0,active:false,last:null};
        window.requestAnimationFrame=callback=>nativeRAF(time=>{
          const m=window.__measurement,begin=performance.now();
          if(m.active&&m.last!==null&&m.count<20000){m.intervals[m.count]=time-m.last;m.count++;}
          if(m.active)m.last=time;
          callback(time);
          if(m.active&&m.count>0)m.work[m.count-1]=performance.now()-begin;
        });` });
      const navigated = Date.now();
      await call('Profiler.start');
      await call('Page.navigate', { url: 'http://127.0.0.1:4176/' });
      let sample;
      for (let i = 0; i < 150; i++) {
        await delay(250);
        sample = await evaluate(`import('./js/main.js').then(m=>m.__performanceSample())`);
        if (sample) break;
        assert.equal(errors.length, 0, JSON.stringify(errors));
      }
      assert(sample, 'Tiempo de inicio agotado');
      const startup = await call('Profiler.stop');
      const startupMs = Date.now() - navigated;
      await call('HeapProfiler.collectGarbage');
      const heapStart = await call('Runtime.getHeapUsage');
      const environment = await evaluate(`(()=>{const gl=document.querySelector('canvas').getContext('webgl2');const ext=gl.getExtension('WEBGL_debug_renderer_info');return{renderer:ext?gl.getParameter(ext.UNMASKED_RENDERER_WEBGL):gl.getParameter(gl.RENDERER),timerQueryAvailable:!!gl.getExtension('EXT_disjoint_timer_query_webgl2'),userAgent:navigator.userAgent};})()`);
      await evaluate(`window.__measurement.active=true;window.__measurement.last=null`);
      await call('Profiler.start');
      const metricsStart = await call('Performance.getMetrics');
      const started = Date.now(), samples = [];
      let zoomIn = false, zoomOut = false;
      console.log(`${version} ${test.name}: inicio ${startupMs} ms; medición de ${duration} s`);
      while (Date.now() - started < duration * 1000) {
        await delay(5000);
        const at = (Date.now() - started) / 1000;
        if (at > 20 && !zoomIn) { zoomIn = true; await call('Input.dispatchMouseEvent', { type: 'mouseWheel', x: test.width / 2, y: test.height / 2, deltaX: 0, deltaY: -450 }); }
        if (at > 30 && !zoomOut) { zoomOut = true; await call('Input.dispatchMouseEvent', { type: 'mouseWheel', x: test.width / 2, y: test.height / 2, deltaX: 0, deltaY: 450 }); }
        const state = await evaluate(`import('./js/main.js').then(m=>m.__performanceSample())`);
        const heap = await call('Runtime.getHeapUsage');
        samples.push({ at, ...state, heap });
        if (samples.length % 2 === 0) console.log(`${version} ${test.name}: ${at.toFixed(0)} s, ${state.quality.activeCount} puntos, ${state.calls} llamadas`);
      }
      const wallSeconds = (Date.now() - started) / 1000;
      await evaluate(`window.__measurement.active=false`);
      const steady = await call('Profiler.stop');
      const metricsEnd = await call('Performance.getMetrics');
      const timings = await evaluate(`(()=>{const m=window.__measurement;return{intervals:Array.from(m.intervals.subarray(0,m.count)),work:Array.from(m.work.subarray(0,m.count))};})()`);
      await call('HeapProfiler.collectGarbage');
      const heapEnd = await call('Runtime.getHeapUsage');
      const mean = list => list.reduce((a, b) => a + b, 0) / Math.max(1, list.length);
      const sorted = timings.intervals.slice().sort((a, b) => a - b);
      const summary = {
        version, test, wallSeconds, startupMs, environment, frames: timings.intervals.length,
        fps: 1000 / mean(timings.intervals), frameMs: mean(timings.intervals), p95FrameMs: sorted[Math.floor(sorted.length * .95)],
        submissionMs: mean(timings.work), heapStart, heapEnd, samples, errors,
        metricsStart: metricsStart.metrics, metricsEnd: metricsEnd.metrics,
        startupHotspots: profileSummary(startup.profile), steadyHotspots: profileSummary(steady.profile)
      };
      fs.writeFileSync(path.join(output, `${version}-${test.name}.json`), JSON.stringify(summary, null, 2));
      fs.writeFileSync(path.join(output, `${version}-${test.name}-startup.cpuprofile`), JSON.stringify(startup.profile));
      fs.writeFileSync(path.join(output, `${version}-${test.name}-steady.cpuprofile`), JSON.stringify(steady.profile));
      console.log(JSON.stringify({ version, case: test.name, fps: summary.fps, frameMs: summary.frameMs, heapEndMB: heapEnd.usedSize / 1048576, errors: errors.length }));
      assert.equal(errors.length, 0, JSON.stringify(errors));
      await call('Page.removeScriptToEvaluateOnNewDocument', { identifier });
    }
  } finally {
    if (call && ws?.readyState === WebSocket.OPEN) { try { await call('Browser.close'); } catch {} }
    ws?.close(); browser.kill(); server.close();
  }
})().catch(error => { console.error(error); process.exitCode = 1; server.close(); });
