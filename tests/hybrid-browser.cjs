// Comparación visual reproducible. Los accesos privados se añaden sólo a la
// respuesta del servidor de pruebas, nunca al código publicado de la página.
const fs = require('node:fs');
const path = require('node:path');
const http = require('node:http');
const assert = require('node:assert/strict');
const { spawn } = require('node:child_process');
const root = path.resolve(__dirname, '..');
const output = path.join(root, 'verification', 'hybrid');
const hasBaseline = fs.existsSync(path.join(root, 'verification', 'hybrid-before', 'index.html'));
const delay = ms => new Promise(r => setTimeout(r, ms));
const inspectExport = `
let __maskMaterial;
export function __hybridInspect(angle,zoom,baseOnly=false){
 if(!app)return null;
 app.bouquetGroup.rotation.y=angle;app.bouquetGroup.updateMatrixWorld(true);
 app.rig.currentZoom=app.rig.targetZoom=zoom;app.rig.cameraDirty=true;app.rig.update(0);
 const base=app.bouquetGroup.children.find(o=>o.isMesh);
 const originalPoints=app.sculpture.points.visible;
 if(baseOnly)app.sculpture.points.visible=false;
 const context=app.renderer.getContext();
 const width=context.drawingBufferWidth,height=context.drawingBufferHeight;
 const color=new Uint8Array(width*height*4),mask=new Uint8Array(width*height*4);
 const hidden=[];
 for(const child of app.scene.children)if(child!==app.bouquetGroup){hidden.push([child,child.visible]);child.visible=false;}
 app.renderer.render(app.scene,app.rig.camera);
 context.readPixels(0,0,width,height,context.RGBA,context.UNSIGNED_BYTE,color);
 const original=base.material,pointsVisible=app.sculpture.points.visible;
 app.sculpture.points.visible=false;
 if(!__maskMaterial)__maskMaterial=new THREE.ShaderMaterial({
   uniforms:{uInset:{value:0}},
   vertexShader:'uniform float uInset;void main(){vec4 mv=modelViewMatrix*vec4(position,1.0);mv.z-=uInset;gl_Position=projectionMatrix*mv;}',
   fragmentShader:'void main(){gl_FragColor=vec4(1.0);}',side:THREE.DoubleSide,
   polygonOffset:true,polygonOffsetFactor:2,polygonOffsetUnits:2});
 __maskMaterial.uniforms.uInset.value=original.uniforms.uInset?.value||0;
 base.material=__maskMaterial;
 app.renderer.render(app.scene,app.rig.camera);
 context.readPixels(0,0,width,height,context.RGBA,context.UNSIGNED_BYTE,mask);
 let covered=0,interior=0;
 for(let i=0;i<mask.length;i+=4)if(mask[i]>250&&mask[i+1]>250&&mask[i+2]>250){
   interior++;if(Math.max(color[i],color[i+1],color[i+2])>5)covered++;
 }
 base.material=original;app.sculpture.points.visible=originalPoints;
 for(const [child,visible]of hidden)child.visible=visible;
 app.renderer.render(app.scene,app.rig.camera);
 return {interior,covered,coverage:covered/Math.max(1,interior),
   baseOpaque:original.transparent===false&&original.colorWrite!==false,
   baseTriangles:base.geometry.index.count/3,points:app.quality.activeCount,
   calls:app.renderer.info.render.calls,geometryCount:app.renderer.info.memory.geometries};
}
export function __hybridIntroPixels(){
 const gl=app.renderer.getContext(),w=gl.drawingBufferWidth,h=gl.drawingBufferHeight;
 const pixels=new Uint8Array(w*h*4);app.renderer.render(app.scene,app.rig.camera);
 gl.readPixels(0,0,w,h,gl.RGBA,gl.UNSIGNED_BYTE,pixels);
 let count=0;for(let i=0;i<pixels.length;i+=4)if(Math.max(pixels[i],pixels[i+1],pixels[i+2])>5)count++;
 return count;
}`;
const server = http.createServer((req, res) => {
  const url = new URL(req.url, 'http://localhost');
  const before = url.pathname.startsWith('/before/');
  const relative = decodeURIComponent(url.pathname.replace(/^\/(before|after)\//, '')) || 'index.html';
  const source = before && /^(js\/|css\/|shaders\/|index\.html$)/.test(relative)
    ? path.join(root, 'verification', 'hybrid-before') : root;
  const filename = path.resolve(source, relative);
  if (!filename.startsWith(source + path.sep)) { res.writeHead(403).end(); return; }
  fs.readFile(filename, (err, data) => {
    if (err) { res.writeHead(404).end(); return; }
    const ext = path.extname(filename);
    res.setHeader('Content-Type', ext === '.js' ? 'text/javascript' : ext === '.css' ? 'text/css' : ext === '.glsl' ? 'text/plain' : 'text/html');
    res.setHeader('Cache-Control', 'no-store');
    res.end(relative === 'js/main.js' ? data.toString() + inspectExport : data);
  });
});

(async () => {
  fs.mkdirSync(output, { recursive: true });
  await new Promise(r => server.listen(4177, '127.0.0.1', r));
  const browser = spawn(process.env.BROWSER_PATH || 'C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe',
    ['--headless=new','--no-sandbox','--in-process-gpu','--use-gl=angle','--use-angle=swiftshader',
      '--enable-unsafe-swiftshader','--enable-webgl','--ignore-gpu-blocklist','--no-first-run','--no-default-browser-check',
      '--remote-debugging-port=9226','--user-data-dir='+path.join(root,'.browser-test-hybrid'),'about:blank'],
    { windowsHide:true,stdio:'ignore' });
  let ws,call;
  try {
    let pages;
    for(let i=0;i<40;i++){try{pages=await(await fetch('http://127.0.0.1:9226/json',{signal:AbortSignal.timeout(1000)})).json();break;}catch{await delay(250);}}
    assert(pages);
    ws=new WebSocket(pages.find(p=>p.type==='page').webSocketDebuggerUrl);
    await new Promise(r=>ws.addEventListener('open',r,{once:true}));
    let sequence=0;const pending=new Map(),errors=[],results=[];
    ws.addEventListener('message',e=>{
      const m=JSON.parse(e.data);
      if(m.id){const p=pending.get(m.id);pending.delete(m.id);m.error?p.reject(m.error):p.resolve(m.result);}
      else if(m.method==='Runtime.exceptionThrown')errors.push(m.params);
      else if(m.method==='Runtime.consoleAPICalled'&&m.params.type==='error')errors.push(m.params);
    });
    call=(method,params={})=>new Promise((resolve,reject)=>{const id=++sequence;pending.set(id,{resolve,reject});ws.send(JSON.stringify({id,method,params}));});
    const evaluate=async expression=>{
      const r=await call('Runtime.evaluate',{expression,awaitPromise:true,returnByValue:true});
      if(r.exceptionDetails)throw Error(JSON.stringify(r.exceptionDetails));return r.result.value;
    };
    const step=async time=>evaluate(`window.__step(${time})`);
    const screenshot=async name=>{
      const image=await call('Page.captureScreenshot',{format:'png'});
      fs.writeFileSync(path.join(output,name+'.png'),Buffer.from(image.data,'base64'));
    };
    await call('Page.enable');await call('Runtime.enable');
    await call('Page.addScriptToEvaluateOnNewDocument',{source:`
      const raf=requestAnimationFrame.bind(window),cancel=cancelAnimationFrame.bind(window);
      window.__pendingFrame=null;
      window.requestAnimationFrame=cb=>{if(cb.name!=='frame')return raf(cb);window.__pendingFrame=cb;return -17;};
      window.cancelAnimationFrame=id=>{if(id===-17)window.__pendingFrame=null;else cancel(id);};
      window.__step=time=>{const callback=window.__pendingFrame;window.__pendingFrame=null;if(callback)callback(time);};`});
    for(const version of hasBaseline?['before','after']:['after']){
      await call('Emulation.setDeviceMetricsOverride',{width:1366,height:768,deviceScaleFactor:1,mobile:false});
      await call('Page.navigate',{url:`http://127.0.0.1:4177/${version}/`});
      let ready=false;
      for(let i=0;i<120;i++){
        await delay(150);ready=await evaluate(`import('./js/main.js').then(m=>m.getDiagnostics().ready)`);
        assert.equal(errors.length,0,JSON.stringify(errors));if(ready)break;
      }
      assert(ready);
      await step(0);
      const initial=await evaluate(`import('./js/main.js').then(m=>m.__hybridIntroPixels())`);
      assert.equal(initial,0,'La pantalla inicial permanece negra');
      for(const time of [400,800,1200,1600,2000,2400,2800,3200,3600,4000,4500,5000,5500,6000]){
        await step(time);
        if(version==='after'&&[1200,2400,3600].includes(time))await screenshot('formation-'+time);
      }
      const sizes=version==='before'?[[1366,768],[390,844]]:[[1920,1080],[1366,768],[1280,720],[768,1024],[390,844],[360,800],[844,390]];
      for(const [width,height]of sizes){
        await call('Emulation.setDeviceMetricsOverride',{width,height,deviceScaleFactor:1,mobile:width<1000});
        await evaluate(`window.dispatchEvent(new Event('resize'))`);
        for(const quarter of [0,1,2,3])for(const zoom of version==='before'?[1]:[1,2,3]){
          const sample=await evaluate(`import('./js/main.js').then(m=>m.__hybridInspect(${quarter*Math.PI/2},${zoom}))`);
          assert(sample.interior>100,'Máscara con superficie visible');
          if(version==='after'){
            assert(sample.baseOpaque);
            assert(sample.coverage>.99,`Fondo negro dentro de superficies: ${JSON.stringify({width,height,quarter,zoom,...sample})}`);
          }
          results.push({version,width,height,quarter,zoom,...sample});
          if(version==='after'&&((width===1366&&(zoom===1||quarter===0))||(width===390&&quarter===0)))
            await screenshot(`view-${width}x${height}-angle${quarter*90}-zoom${zoom}`);
        }
      }
      console.log(version,'comprobado:',results.filter(r=>r.version===version).length,'vistas');
    }
    assert.equal(errors.length,0,JSON.stringify(errors));
    const baseOnly=await evaluate(`import('./js/main.js').then(m=>m.__hybridInspect(0,1,true))`);
    assert(baseOnly.coverage>.99,'El relleno permanece completo sin depender de los puntos visibles');
    const before=results.filter(r=>r.version==='before'),after=results.filter(r=>r.version==='after');
    const mean=rows=>rows.length?rows.reduce((n,r)=>n+r.coverage,0)/rows.length:null;
    const matched=after.filter(a=>before.some(b=>a.width===b.width&&a.height===b.height&&a.quarter===b.quarter&&a.zoom===b.zoom));
    const report={passed:true,beforeCoverage:mean(before),afterCoverage:mean(after),matchedAfterCoverage:mean(matched),baseOnlyCoverage:baseOnly.coverage,minimumAfterCoverage:Math.min(...after.map(r=>r.coverage)),errors,results};
    fs.writeFileSync(path.join(output,'coverage-report.json'),JSON.stringify(report,null,2));
    console.log('Cobertura de interiores:',{before:report.beforeCoverage,after:report.afterCoverage,min:report.minimumAfterCoverage});
  }finally{
    if(call&&ws?.readyState===WebSocket.OPEN){try{await call('Browser.close');}catch{}}
    ws?.close();browser.kill();server.close();
  }
})().catch(error=>{console.error(error);process.exitCode=1;server.close();});
