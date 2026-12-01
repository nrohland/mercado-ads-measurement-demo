// Production builds, real browser hydration and deterministic demo interactions.
import {spawn} from 'node:child_process';
import {createRequire} from 'node:module';
import {mkdir,writeFile} from 'node:fs/promises';
import path from 'node:path';
import assert from 'node:assert/strict';

const config=JSON.parse(process.argv[2]);
const directory=path.resolve(config.directory);
const require=createRequire(path.join(directory,'package.json'));
const {chromium}=require('@playwright/test');
const port=4175,base=`http://127.0.0.1:${port}`;
const output=path.resolve(process.env.EVIDENCE_DIR??'security-ui-evidence');
await mkdir(output,{recursive:true});
const server=process.env.SECURITY_SMOKE_DEV==='1'
 ? spawn(process.execPath,['node_modules/next/dist/bin/next','dev','--port',String(port),'--hostname','127.0.0.1'],{cwd:directory,stdio:'ignore'})
 : config.static
 ? spawn('python3',['-m','http.server',String(port),'--bind','127.0.0.1','--directory','out'],{cwd:directory,stdio:'ignore'})
 : spawn(process.execPath,['node_modules/next/dist/bin/next','start','--port',String(port),'--hostname','127.0.0.1'],{cwd:directory,stdio:'ignore'});
let browser;
try {
 for(let i=0;i<40;i++){
  if(server.exitCode!==null)throw Error('Production server exited');
  try {if((await fetch(base)).ok)break;}catch{}
  if(i===39)throw Error('Production server did not become ready');
  await new Promise(resolve=>setTimeout(resolve,250));
 }
 browser=await chromium.launch({headless:true,...(process.env.SECURITY_BROWSER_CHANNEL?{channel:process.env.SECURITY_BROWSER_CHANNEL}:{})});
 for(const viewport of [{width:1440,height:900},{width:390,height:844}]){
  const page=await browser.newPage({viewport});
  const errors=[];page.on('pageerror',error=>errors.push(error.message));
  for(const route of config.routes){
   const response=await page.goto(base+route,{waitUntil:'networkidle'});
   assert.equal(response.status(),200,route);
   assert.ok((await page.locator('body').innerText()).trim().length>120,'Missing page content');
   const shots=[];
   if(config.kind==='mercado-ads'){
    // Visit every tab, check it renders, and keep a full-page capture of each.
    for(const [tab,heading] of [['Resumen','Por categoría'],['Campañas y SKUs','Publicaciones (SKUs)'],['Mover presupuesto','Recomendación por campaña']]){
     await page.getByRole('tab',{name:tab}).click();
     await page.getByRole('heading',{name:heading}).waitFor({state:'visible'});
     await page.waitForTimeout(400);
     shots.push(tab.normalize('NFD').replace(/[\u0300-\u036f]/g,'').replace(/[^A-Za-z]+/g,'-').toLowerCase());
     await page.screenshot({path:path.join(output,`${shots.at(-1)}-${viewport.width}.png`),fullPage:true});
    }
    await page.getByRole('tab',{name:'Resumen'}).click();
   }
   if(errors.length){
    await writeFile(path.join(output,'browser-errors.json'),JSON.stringify(errors,null,2));
    await page.screenshot({path:path.join(output,'failure.png'),fullPage:false});
   }
   assert.deepEqual(errors,[],'Browser runtime errors');
   const policy=await page.locator('meta[name=build-script-policy]').getAttribute('content');
   assert.ok(policy.includes('sha256-'),'Missing build script hashes');
   assert.ok(!policy.includes('unsafe-inline') && !policy.includes('unsafe-eval'));
   const blocked=await page.evaluate(async()=>{
    const probe=document.createElement('script');probe.textContent='window.__unexpectedInlineExecution=true';document.head.appendChild(probe);
    await new Promise(resolve=>setTimeout(resolve,40));
    return window.__unexpectedInlineExecution!==true;
   });
   assert.ok(blocked,'Arbitrary inline script executed');
   if(!shots.length){
    const name=(route==='/'?'home':route.replaceAll('/','-'))+'-'+viewport.width;
    await page.screenshot({path:path.join(output,name+'.png'),fullPage:true});
   }
  }
  await page.close();
 }
 await writeFile(path.join(output,'result.json'),JSON.stringify({status:'pass',routes:config.routes,viewports:2})+'\n');
 console.log(JSON.stringify({status:'pass',routes:config.routes.length,viewports:2}));
}finally{
 await browser?.close();server.kill('SIGTERM');
}
