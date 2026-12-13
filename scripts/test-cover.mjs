/* Verify the supplied cover enters the actual game and unlocks its audio. */
import puppeteer from 'puppeteer-core';
import { existsSync } from 'node:fs';
import { mkdir } from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
const dir=path.dirname(fileURLToPath(import.meta.url));
const executablePath=[process.env.CHROME_PATH,
  process.env.PROGRAMFILES&&path.join(process.env.PROGRAMFILES,'Google/Chrome/Application/chrome.exe'),
  process.env['PROGRAMFILES(X86)']&&path.join(process.env['PROGRAMFILES(X86)'],'Microsoft/Edge/Application/msedge.exe'),
  '/usr/bin/google-chrome','/usr/bin/chromium','/Applications/Google Chrome.app/Contents/MacOS/Google Chrome'].filter(Boolean).find(existsSync);
if(!executablePath)throw new Error('Chrome/Edge is required; set CHROME_PATH.');
const base=process.env.GAME_URL||'http://127.0.0.1:8000';
let browser,failures=0,checks=0;const errors=[],external=[];
function check(name,pass,details=''){checks++;if(!pass)failures++;console.log(`${pass?'PASS':'FAIL'} ${name} ${details}`);}
try{
  await mkdir(path.join(dir,'shots'),{recursive:true});
  browser=await puppeteer.launch({executablePath,headless:true,args:['--no-sandbox','--use-angle=swiftshader','--enable-unsafe-swiftshader','--autoplay-policy=no-user-gesture-required']});
  for(const [label,viewport] of [['desktop',{width:1280,height:720}],['mobile',{width:390,height:844}]]){
    const page=await browser.newPage();await page.setViewport(viewport);page.setDefaultTimeout(45000);
    page.on('pageerror',e=>errors.push(e.message));
    page.on('console',m=>{if(m.type()==='error'&&!/pointer lock|PointerLock/i.test(m.text()))errors.push(m.text());});
    page.on('requestfailed',r=>errors.push(r.url()+': '+r.failure()?.errorText));
    page.on('response',r=>{if(r.status()>=400)errors.push(`HTTP ${r.status()} ${r.url()}`);});
    page.on('request',r=>{if(/^https?:/.test(r.url())&&!r.url().startsWith(new URL(base).origin))external.push(r.url());});
    const soundFiles=['background-music.mp3','ghost-approach.mp3','ghost-footsteps.mp3','lamp-ignite.mp3','morning-ambience.mp3'];
    const soundResponses=soundFiles.map(file=>page.waitForResponse(r=>r.url().endsWith('/assets/sounds/'+file)&&r.ok()));
    await page.goto(base,{waitUntil:'load'});
    await page.waitForFunction(()=>document.querySelector('a-scene').hasLoaded&&!document.getElementById('begin-btn').disabled);
    await page.evaluate(()=>document.fonts.ready);
    const intro=await page.evaluate(()=>{
      const art=document.querySelector('.cover-art'),button=document.getElementById('begin-btn'),title=document.getElementById('cover-title');
      const b=button.getBoundingClientRect(),p=document.querySelector('.cover-panel');
      return{visible:getComputedStyle(document.getElementById('title-screen')).display!=='none',art:art.complete&&art.naturalWidth>0,
        sinhala:[...title.textContent].every(ch=>ch.charCodeAt(0)>=0xD80&&ch.charCodeAt(0)<=0xDFF),
        font:document.fonts.check('800 64px "Noto Serif Sinhala"',title.textContent),
        silent:!MSAudio.started,waiting:!MS.playing&&MS.time===0&&MS.oil===100&&MS.altarsLit===0,
        buttonVisible:b.top>=0&&b.bottom<=innerHeight-10,horizontal:document.documentElement.scrollWidth<=innerWidth&&p.scrollWidth<=p.clientWidth+1};
    });
    check(`${label}: supplied artwork, Sinhala heading and local font render`,intro.visible&&intro.art&&intro.sinhala&&intro.font,JSON.stringify(intro));
    check(`${label}: game and audio wait on the opening screen`,intro.silent&&intro.waiting);
    check(`${label}: start control fits without horizontal overflow`,intro.buttonVisible&&intro.horizontal);
    await page.screenshot({path:path.join(dir,'shots',`cover-${label}.png`)});
    if(label==='desktop')await page.keyboard.press('Enter');else await page.click('#begin-btn');
    await page.waitForFunction(()=>MS.playing&&MS.started&&MSAudio.ctx?.state==='running');
    await Promise.all(soundResponses);
    await page.waitForFunction(()=>getComputedStyle(document.getElementById('title-screen')).display==='none');
    const started=await page.evaluate(()=>({playing:MS.playing,scene:document.querySelector('a-scene').isPlaying,context:MSAudio.ctx.state,
      hidden:document.getElementById('title-screen').getAttribute('aria-hidden')==='true',hud:getComputedStyle(document.getElementById('hud')).display}));
    check(`${label}: ${label==='desktop'?'Enter':'button'} starts gameplay and real audio`,started.playing&&started.scene&&started.context==='running'&&started.hidden&&started.hud==='block',JSON.stringify(started));
    await page.close();
  }
  check('cover uses local assets without external font/image requests',external.length===0,external.join(','));
  check('cover and gameplay have no browser or asset errors',errors.length===0,errors.join('\n'));
  console.log(`${checks-failures}/${checks} cover checks passed.`);
}finally{if(browser)await browser.close();}
process.exitCode=failures?1:0;
