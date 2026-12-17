import assert from 'node:assert/strict';
import path from 'node:path';
import { SCORE_BANK } from '../../src/audio/scores.js';

export async function verifySoundRoom(browser, base, output, checks, offline = false) {
  const page=await browser.newPage({viewport:{width:390,height:844}});
  const errors=[];
  page.setDefaultTimeout(10000);
  if(offline)await page.context().setOffline(true);
  page.on('pageerror',e=>errors.push(e.message));
  page.on('response',r=>{if(r.status()>=400 && !r.url().endsWith('favicon.ico'))errors.push(r.url());});
  if(offline)page.on('request',r=>{if(/^https?:/.test(r.url()))errors.push(r.url());});
  await page.addInitScript(()=>{
    const start=AudioBufferSourceNode.prototype.start;
    window.played=[];
    AudioBufferSourceNode.prototype.start=function(...args){
      window.played.push({duration:this.buffer.duration,loop:this.loop});
      return start.apply(this,args);
    };
  });
  await page.goto(base+'?mode=crown');
  await page.waitForSelector('#resources img');
  // Fresh and restored sound must work without a mute/unmute cycle.
  const oneLoop=()=>page.waitForFunction(()=>window.played.filter(e=>e.loop).length===1);
  await page.click('#zoom-in');
  await oneLoop();
  assert.equal(await page.textContent('#quick-sound'),'音 ON');
  await page.click('#quick-sound');
  assert.equal(await page.textContent('#quick-sound'),'音 OFF');
  await page.reload();
  await page.waitForSelector('#resources img');
  await page.click('.hud-nav [data-hud-open=menu]');
  assert.equal(await page.evaluate(()=>window.played.length),0);
  await page.locator('#listen').scrollIntoViewIfNeeded();
  const ids=await page.locator('#listen-track option').evaluateAll(opts=>opts.map(o=>o.value));
  assert.deepEqual([...ids].sort(),Object.keys(SCORE_BANK).sort());
  assert.equal(await page.getAttribute('#quick-sound','aria-pressed'),'false');
  await page.click('#listen');
  await page.waitForFunction(()=>window.played.length>0);
  await page.screenshot({path:path.join(output,'sound-room.png')});
  assert.equal(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth),true);
  await page.click('#listen');
  assert.equal(await page.getAttribute('#quick-sound','aria-pressed'),'false');
  const played=await page.evaluate(async ids=>{
    const choose=document.querySelector('#listen-track'), play=document.querySelector('#listen');
    window.played.length=0;
    for (const id of ids) {
      const count=window.played.length;
      choose.value=id; choose.dispatchEvent(new Event('change'));play.click();
      const start=performance.now();
      while(window.played.length===count) {
        if(performance.now()-start>8000)throw Error('Audio timeout: '+id);
        await new Promise(resolve=>setTimeout(resolve,10));
      }
      if(play.getAttribute('aria-pressed')==='true')play.click();
    }
    return window.played;
  },ids);
  assert.equal(played.length,ids.length);
  ids.forEach((id,i)=>{
    const score=SCORE_BANK[id];
    assert.ok(!played[i].loop && Math.abs(played[i].duration-score.frames/score.sampleRate)<.00006,id);
  });
  assert.equal(await page.textContent('#audio-status'),'');
  for (const [name,value] of [['music',35],['effect',80]]) {
    await page.locator('#'+name+'-volume').fill(String(value));
  }
  await page.click('#listen');
  await page.click('#hud-close');
  assert.equal(await page.getAttribute('#listen','aria-pressed'),'false');
  await page.reload();await page.waitForSelector('#resources img');
  assert.equal(await page.inputValue('#music-volume'),'35');
  assert.equal(await page.inputValue('#effect-volume'),'80');
  await page.click('#quick-sound');
  await page.waitForFunction(()=>window.played.some(e=>e.loop && Math.abs(e.duration-60)<.01));
  await page.reload(); await page.waitForSelector('#resources img');
  await page.keyboard.press('d');
  await oneLoop();
  assert.equal(await page.textContent('#quick-sound'),'音 ON');
  await page.click('#zoom-in');
  assert.equal(await page.evaluate(()=>window.played.filter(e=>e.loop).length),1);
  assert.equal(await page.inputValue('#music-volume'),'35');
  checks.push('Fresh and restored audio start one loop on ordinary input, saved mute remains silent');
  await page.click('#race-action');
  await page.waitForSelector('#decrees [data-asset=icon-treasury] img');
  await page.screenshot({path:path.join(output,'crown-decrees.png')});
  assert.deepEqual(errors,[]);
  checks.push('Sound room plays all '+ids.length+' scores once, preserves mute and independent levels, closes on exit and starts the correct crown loop');
  await page.close();
  if(offline)return;
  // Loss of a new long-form loop must still allow a fresh title and cues
  // to be reconstructed by the same Worker used for legacy material.
  const fallback=await browser.newPage();
  const missing=[];
  await fallback.route(/\.(ogg|wav)$/,route=>{
    missing.push(route.request().url());return route.fulfill({status:404,body:''});
  });
  await fallback.addInitScript(()=>{
    window.loops=[];window.oneShots=[];
    const start=AudioBufferSourceNode.prototype.start;
    AudioBufferSourceNode.prototype.start=function(...args){
      (this.loop?window.loops:window.oneShots).push(this.buffer.duration);
      return start.apply(this,args);
    };
  });
  fallback.on('pageerror',e=>errors.push(e.message));
  await fallback.goto(base+'?mode=crown');
  await fallback.waitForSelector('#resources img');await fallback.click('#zoom-in');
  await fallback.waitForFunction(()=>window.loops.some(n=>Math.abs(n-60)<.001));
  await fallback.click('.hud-nav [data-hud-open=menu]');
  await fallback.selectOption('#listen-track','se-wave');await fallback.click('#listen');
  const wave=SCORE_BANK['se-wave'];
  await fallback.waitForFunction(d=>window.oneShots.some(n=>Math.abs(n-d)<.001),wave.frames/wave.sampleRate);
  assert.match(await fallback.textContent('#audio-status'), /内蔵の音符/);
  assert.ok(missing.some(url=>url.includes('/bgm-crown-dawn/')));
  assert.ok(missing.some(url=>url.includes('/se-wave/')));
  assert.deepEqual(errors,[]);
  await fallback.close();
  checks.push('404 fallback regenerates the full crown dawn loop and the magic wave from their scores');
}
