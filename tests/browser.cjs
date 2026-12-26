const fs = require('node:fs');
const path = require('node:path');
const assert = require('node:assert/strict');
const { spawn } = require('node:child_process');
const { createServer } = require('./server.cjs');
const root = path.resolve(__dirname, '..');
const output = path.join(root, 'verification');
const delay = ms => new Promise(resolve => setTimeout(resolve, ms));
const smoke = process.argv.includes('--smoke');

(async () => {
  const server = createServer();
  await new Promise(resolve => server.listen(4173, '127.0.0.1', resolve));
  const executable = process.env.BROWSER_PATH || 'C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe';
  const browser = spawn(executable, ['--headless=new', '--no-sandbox', '--in-process-gpu',
    '--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--enable-webgl',
    '--ignore-gpu-blocklist', '--no-first-run', '--no-default-browser-check', '--remote-debugging-port=9223',
    '--user-data-dir=' + path.join(root, '.browser-test-3d'), 'about:blank'], { windowsHide: true, stdio: 'ignore' });
  let ws, call;
  try {
    let pages;
    for (let i = 0; i < 40; i++) {
      try { pages = await (await fetch('http://127.0.0.1:9223/json', { signal: AbortSignal.timeout(1000) })).json(); break; }
      catch { await delay(250); }
    }
    assert(pages, 'El navegador no inició la depuración');
    ws = new WebSocket(pages.find(page => page.type === 'page').webSocketDebuggerUrl);
    await new Promise(resolve => ws.addEventListener('open', resolve, { once: true }));
    const pending = new Map(), errors = [], messages = [], results = [];
    let sequence = 0;
    ws.addEventListener('message', event => {
      const message = JSON.parse(event.data);
      if (message.id) {
        const p = pending.get(message.id);
        pending.delete(message.id);
        message.error ? p.reject(message.error) : p.resolve(message.result);
      } else if (message.method === 'Runtime.exceptionThrown') errors.push(message.params.exceptionDetails);
      else if (message.method === 'Runtime.consoleAPICalled') {
        const entry = { type: message.params.type, text: message.params.args.map(a => a.value || a.description).join(' ') };
        messages.push(entry);
        if (entry.type === 'error') errors.push(entry);
      } else if (message.method === 'Log.entryAdded' && message.params.entry.level === 'error') errors.push(message.params.entry);
    });
    call = (method, params = {}) => new Promise((resolve, reject) => {
      const id = ++sequence;
      pending.set(id, { resolve, reject });
      ws.send(JSON.stringify({ id, method, params }));
    });
    const evaluate = async expression => {
      const response = await call('Runtime.evaluate', { expression, returnByValue: true, awaitPromise: true });
      if (response.exceptionDetails) throw Error(response.exceptionDetails.text);
      return response.result.value;
    };
    const diagnostics = () => evaluate(`import('./js/main.js').then(module => module.getDiagnostics())`);
    const waitUntil = async predicate => {
      for (let i = 0; i < 150; i++) {
        assert.equal(errors.length, 0, JSON.stringify(errors));
        const result = await diagnostics();
        if (predicate(result)) return result;
        await delay(300);
      }
      throw Error('Tiempo de espera agotado');
    };
    fs.mkdirSync(output, { recursive: true });
    const screenshot = async name => {
      const result = await call('Page.captureScreenshot', { format: 'png' });
      fs.writeFileSync(path.join(output, name + '.png'), Buffer.from(result.data, 'base64'));
    };
    const viewport = (width, height, mobile = false, dpr = 1) => call('Emulation.setDeviceMetricsOverride',
      { width, height, deviceScaleFactor: dpr, mobile });
    const record = async name => {
      // Toma atómica: evita comparar un DPR antiguo con el canvas ya adaptado.
      const { result, dimensions } = await evaluate(`import('./js/main.js').then(module => ({
        result:module.getDiagnostics(),
        dimensions:{w:innerWidth,h:innerHeight,sw:document.documentElement.scrollWidth,sh:document.documentElement.scrollHeight,cw:document.querySelector('canvas').width,ch:document.querySelector('canvas').height}
      }))`);
      assert.equal(dimensions.w, dimensions.sw, 'Sin desbordamiento horizontal');
      assert.equal(dimensions.h, dimensions.sh, 'Sin desbordamiento vertical');
      assert(Math.abs(dimensions.cw - dimensions.w * result.quality.pixelRatio) < 1.1, 'Resolución horizontal del canvas');
      assert(Math.abs(dimensions.ch - dimensions.h * result.quality.pixelRatio) < 1.1, 'Resolución vertical del canvas');
      if (result.zoom < 1.01) {
        assert(result.clip.left > -.98 && result.clip.right < .98 && result.clip.bottom > -.98 && result.clip.top < .98,
          'El ramo completo debe quedar dentro de la pantalla: ' + JSON.stringify(result.clip));
      }
      results.push({ name, ...dimensions, ...result });
      console.log(name, JSON.stringify({ state: result.state, elapsed: result.elapsed.toFixed(1), clip: result.clip,
        points: result.quality.activeCount, calls: result.drawCalls, flight: result.butterfly.mode }));
      await screenshot(name);
      return result;
    };
    await call('Runtime.enable'); await call('Page.enable'); await call('Log.enable');
    await viewport(1920, 1080);
    await call('Page.navigate', { url: 'http://127.0.0.1:4173/' });
    await waitUntil(result => result.ready);
    await waitUntil(result => result.elapsed >= 1.1);
    await screenshot('3d-01-base');
    await waitUntil(result => result.elapsed >= 2.4);
    await screenshot('3d-02-paper');
    const complete = await waitUntil(result => result.state === 'COMPLETE');
    assert.equal(complete.flowers.filter(f => f.name.startsWith('Lirio')).length, 9);
    assert(complete.flowers.filter(f => f.name.startsWith('Lirio')).every(f => f.petals === 6));
    assert.equal(complete.flowers.filter(f => f.name.startsWith('Rosa')).length, 19);
    assert(complete.flowers.some(f => f.position[2] < -.5), 'Flores posteriores');
    assert(complete.modelSize[2] > 2, 'Volumen tridimensional real');
    await record('3d-1920x1080');
    await call('Input.dispatchMouseEvent', { type: 'mouseWheel', x: 960, y: 540, deltaX: 0, deltaY: -700 });
    await delay(1100);
    const zoomed = await record('3d-zoom');
    assert(zoomed.zoom > 1.5 && zoomed.cameraDistance < complete.cameraDistance, 'Zoom mediante desplazamiento de cámara');
    await call('Input.dispatchMouseEvent', { type: 'mousePressed', x: 950, y: 530, button: 'left', clickCount: 1 });
    await call('Input.dispatchMouseEvent', { type: 'mouseReleased', x: 950, y: 530, button: 'left', clickCount: 1 });
    await call('Input.dispatchMouseEvent', { type: 'mousePressed', x: 950, y: 530, button: 'left', clickCount: 2 });
    await call('Input.dispatchMouseEvent', { type: 'mouseReleased', x: 950, y: 530, button: 'left', clickCount: 2 });
    const clicked = await diagnostics();
    assert.equal(clicked.state, 'COMPLETE'); assert(clicked.elapsed >= zoomed.elapsed);
    assert(Math.abs(clicked.targetZoom - zoomed.targetZoom) < .001);
    await call('Input.dispatchMouseEvent', { type: 'mouseWheel', x: 960, y: 540, deltaX: 0, deltaY: 10000 });
    await call('Input.dispatchMouseEvent', { type: 'mouseWheel', x: 960, y: 540, deltaX: 0, deltaY: 10000 });
    await delay(1100);
    for (const [width, height] of [[1366, 768], [1280, 720], [768, 1024], [390, 844], [360, 800], [844, 390]]) {
      await viewport(width, height, width < 1000, width < 1000 ? 2 : 1);
      await delay(400);
      await record('3d-' + width + 'x' + height);
    }
    await viewport(390, 844, true, 3);
    await call('Emulation.setTouchEmulationEnabled', { enabled: true, maxTouchPoints: 2 });
    const beforePinch = await diagnostics();
    await call('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: [{ x: 140, y: 400, id: 1 }, { x: 240, y: 400, id: 2 }] });
    await call('Input.dispatchTouchEvent', { type: 'touchMove', touchPoints: [{ x: 90, y: 400, id: 1 }, { x: 290, y: 400, id: 2 }] });
    await call('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] });
    await delay(1100);
    const pinched = await record('3d-pinch');
    assert(pinched.zoom > beforePinch.zoom + .4, 'Pinch funcional');
    assert.equal(pinched.state, 'COMPLETE');
    await call('Input.dispatchMouseEvent', { type: 'mouseWheel', x: 190, y: 400, deltaX: 0, deltaY: 10000 });
    await call('Input.dispatchMouseEvent', { type: 'mouseWheel', x: 190, y: 400, deltaX: 0, deltaY: 10000 });
    await viewport(1366, 768);
    if (!smoke) {
      console.log('Comprobando persistencia hasta superar 60 segundos…');
      let status = await diagnostics();
      while (status.elapsed < 61) { await delay(4000); status = await diagnostics(); assert.equal(status.state, 'COMPLETE'); }
      const sustained = await record('3d-after-60-seconds');
      assert(sustained.rotation > complete.rotation + 4, 'La rotación continúa');
      assert.equal(sustained.buffers, complete.buffers, 'Sin crecimiento de geometrías');
    }
    await viewport(390, 844, true, 3);
    await call('Page.reload', { ignoreCache: true });
    await waitUntil(result => result.ready && result.elapsed > .2);
    const reloaded = await diagnostics();
    assert(reloaded.elapsed < 5, 'La recarga vuelve a iniciar la formación');
    assert.equal(reloaded.targetZoom, 1);
    await waitUntil(result => result.state === 'COMPLETE');
    await record('3d-mobile-reloaded');
    assert.equal(errors.length, 0, JSON.stringify(errors));
    fs.writeFileSync(path.join(output, 'report.json'), JSON.stringify({ passed: true, errors, messages, results }, null, 2));
    console.log('Todas las comprobaciones pasaron. Sin errores en consola.');
  } finally {
    if (call && ws?.readyState === WebSocket.OPEN) { try { await call('Browser.close'); } catch {} }
    ws?.close(); browser.kill(); server.close();
  }
})().catch(error => { console.error(error); process.exitCode = 1; });
