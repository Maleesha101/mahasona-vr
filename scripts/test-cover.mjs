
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
  for(const [label,viewport] of [['desktop',{width:1280,height:720}],['mobile',{width:390,height:844,isMobile:true,hasTouch:true}]]){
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
    if(label==='desktop'){
      check('desktop: touch controls stay hidden',
        await page.evaluate(()=>getComputedStyle(document.getElementById('mobile-controls')).display==='none'));
    }
    await page.screenshot({path:path.join(dir,'shots',`cover-${label}.png`)});
    if(label==='mobile'){
      await page.setViewport({width:320,height:568,isMobile:true,hasTouch:true});
      const smallCover=await page.evaluate(()=>{
        const panel=document.querySelector('.cover-panel'),button=document.getElementById('begin-btn');
        button.scrollIntoView({block:'nearest'});
        const r=button.getBoundingClientRect();
        return{horizontal:document.documentElement.scrollWidth<=innerWidth,
          buttonReachable:r.top>=0&&r.bottom<=innerHeight};
      });
      check('small mobile: cover remains scrollable and fits horizontally',
        smallCover.horizontal&&smallCover.buttonReachable,JSON.stringify(smallCover));
      await page.setViewport(viewport);
    }
    if(label==='desktop')await page.keyboard.press('Enter');else{
      const start=await page.$eval('#begin-btn',el=>{const r=el.getBoundingClientRect();return{x:r.x+r.width/2,y:r.y+r.height/2};});
      await page.touchscreen.tap(start.x,start.y);
    }
    await page.waitForFunction(()=>MS.playing&&MS.started&&MSAudio.ctx?.state==='running');
    await Promise.all(soundResponses);
    await page.waitForFunction(()=>getComputedStyle(document.getElementById('title-screen')).display==='none');
    const started=await page.evaluate(()=>({playing:MS.playing,scene:document.querySelector('a-scene').isPlaying,context:MSAudio.ctx.state,
      hidden:document.getElementById('title-screen').getAttribute('aria-hidden')==='true',hud:getComputedStyle(document.getElementById('hud')).display}));
    check(`${label}: ${label==='desktop'?'Enter':'button'} starts gameplay and real audio`,started.playing&&started.scene&&started.context==='running'&&started.hidden&&started.hud==='block',JSON.stringify(started));
    if(label==='mobile'){
      await page.screenshot({path:path.join(dir,'shots','gameplay-mobile.png')});
      const controls=await page.evaluate(()=>{
        const bounds=id=>{const r=document.getElementById(id).getBoundingClientRect();return{visible:getComputedStyle(document.getElementById(id)).display!=='none'&&r.width>0&&r.height>0,inside:r.left>=0&&r.right<=innerWidth&&r.top>=0&&r.bottom<=innerHeight};};
        return{stick:bounds('move-stick'),light:bounds('mobile-light-btn'),drum:bounds('mobile-drum-btn'),
          instructions:getComputedStyle(document.querySelector('.touch-hint')).display!=='none',
          desktopKeys:getComputedStyle(document.querySelector('.cover-keys')).display==='none'};
      });
      check('mobile: touch instructions and gameplay controls fit the screen',
        controls.stick.visible&&controls.stick.inside&&controls.light.visible&&controls.light.inside&&
        controls.drum.visible&&controls.drum.inside&&controls.instructions&&controls.desktopKeys,JSON.stringify(controls));
      const movement=await page.evaluate(async()=>{
        const rig=document.getElementById('playerRig'),base=document.querySelector('#move-stick .stick-base');
        const before=rig.object3D.position.z,rect=base.getBoundingClientRect(),pointerId=71;
        base.dispatchEvent(new PointerEvent('pointerdown',{bubbles:true,pointerId,pointerType:'touch',
          clientX:rect.left+rect.width/2,clientY:rect.top+rect.height/2}));
        window.dispatchEvent(new PointerEvent('pointermove',{bubbles:true,pointerId,pointerType:'touch',
          clientX:rect.left+rect.width/2,clientY:rect.top+rect.height/2-40}));
        await new Promise(resolve=>setTimeout(resolve,250));
        window.dispatchEvent(new PointerEvent('pointerup',{bubbles:true,pointerId,pointerType:'touch'}));
        return rig.object3D.position.z<before;
      });
      check('mobile: joystick moves the player',movement);
      await page.evaluate(()=>window.mobileLightKey=false);
      await page.evaluate(()=>window.addEventListener('keydown',event=>{if(event.code==='KeyE')window.mobileLightKey=true;},{once:true}));
      const light=await page.$eval('#mobile-light-btn',el=>{const r=el.getBoundingClientRect();return{x:r.x+r.width/2,y:r.y+r.height/2};});
      await page.touchscreen.tap(light.x,light.y);
      check('mobile: light button sends the altar interaction',await page.evaluate(()=>window.mobileLightKey));
      const drum=await page.$eval('#mobile-drum-btn',el=>{const r=el.getBoundingClientRect();return{x:r.x+r.width/2,y:r.y+r.height/2};});
      await page.touchscreen.tap(drum.x,drum.y);
      const drumUsed=await page.evaluate(()=>MS.drumReadyAt>performance.now());
      check('mobile: drum button triggers the drum cooldown',drumUsed);
      await page.setViewport({width:320,height:568,isMobile:true,hasTouch:true});
      const smallHud=await page.evaluate(()=>{
        const bounds=id=>{const r=document.getElementById(id).getBoundingClientRect();return r.left>=0&&r.right<=innerWidth&&r.top>=0&&r.bottom<=innerHeight;};
        return{horizontal:document.documentElement.scrollWidth<=innerWidth,stick:bounds('move-stick'),
          light:bounds('mobile-light-btn'),drum:bounds('mobile-drum-btn'),oil:bounds('oil-box'),
          altars:bounds('altar-box'),drumHud:bounds('drum-box')};
      });
      check('small mobile: touch controls and HUD fit the screen',
        smallHud.horizontal&&Object.values(smallHud).every(Boolean),JSON.stringify(smallHud));
    }
    await page.close();
  }
  check('cover uses local assets without external font/image requests',external.length===0,external.join(','));
  check('cover and gameplay have no browser or asset errors',errors.length===0,errors.join('\n'));
  console.log(`${checks-failures}/${checks} cover checks passed.`);
}finally{if(browser)await browser.close();}
process.exitCode=failures?1:0;
