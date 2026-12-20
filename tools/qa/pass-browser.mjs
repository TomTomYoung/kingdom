import assert from 'node:assert/strict';
import path from 'node:path';

// Exercise the campaign in an isolated browser context. Keep the existing
// game's fake clock and records out of the campaign and vice versa.
export async function verifyPass(browser, url, output, checks) {
  const page=await browser.newPage({viewport:{width:1440,height:900}});
  const errors=[];
  page.on('pageerror',e=>errors.push(e.message));
  page.on('response',r=>{if(r.status()>=400&&!r.url().endsWith('favicon.ico'))errors.push(r.url());});
  const click=selector=>page.locator(selector).click({timeout:5000});
  const saved=()=>page.evaluate(()=>JSON.parse(localStorage.getItem('kingdom-pass-v1-auto')));
  const shot=name=>page.screenshot({path:path.join(output,'pass-'+name+'.png'),fullPage:true});
  try{
    await page.goto(new URL('/pass.html',url).href,{waitUntil:'networkidle'});
    await page.waitForSelector('[data-party="b"]',{timeout:5000});
    await page.evaluate(()=>localStorage.setItem('kingdom-chronicle-v1','preserved'));
    const map=page.locator('#field'),rect=await map.boundingBox();
    await map.click({position:{x:rect.width*426/1080,y:rect.height*76/652}});
    assert.equal(await page.inputValue('#destination'),'tower');
    await click('[data-tab="capital"]');
    await page.selectOption('#policy','culture');
    await page.selectOption('#project','company');
    await click('[data-tab="army"]');
    await shot('opening');
    for(let t=0;t<3;t++)await click('#next');
    assert.equal((await saved()).rounds[0].orders.b,'tower');
    await click('[data-party="a"]');
    await click('[data-act="explore"]');
    assert.equal(await page.inputValue('#destination'),'altar');
    await click('#next');
    await click('[data-panel="menu"]');await click('[data-act="save"]');
    await page.goto(new URL('/pass.html?start=16',url).href,{waitUntil:'networkidle'});
    await click('[data-act="operate"]');
    for(const id of ['c','d']){await click('[data-party="'+id+'"]');await click('[data-act="mine"]');}
    await shot('orders');
    await click('[data-act="compare"]');
    assert.match(await page.innerText('#content'),/開通/);
    assert.match(await page.innerText('#content'),/水没/);
    await click('#dismiss');await click('#next');
    assert.deepEqual((await saved()).rounds[15].orders,{a:'operate',c:'mine',d:'mine'});
    await page.setViewportSize({width:390,height:844});
    await click('[data-act="shatter"]');await click('#next');
    assert.equal((await saved()).rounds[16].shatter,true);
    for(const width of [390,320]){
      await page.setViewportSize({width,height:844});
      await click('[data-pan="mine"]');
      assert.ok(await page.locator('.viewport').evaluate(el=>el.scrollLeft>0));
      const viewport=await page.evaluate(()=>({
        content:document.documentElement.scrollWidth,window:window.innerWidth,
        scores:[...document.querySelectorAll('#score div')].map(el=>el.getBoundingClientRect().right)
      }));
      assert.ok(viewport.content<=viewport.window+1&&viewport.scores.every(x=>x<=viewport.window),JSON.stringify(viewport));
      await shot('mobile-'+width);
    }
    await click('[data-panel="menu"]');await click('[data-act="load"]');
    assert.equal((await saved()).rounds.length,4);
    assert.equal(await page.evaluate(()=>localStorage.getItem('kingdom-chronicle-v1')),'preserved');
    assert.deepEqual(errors,[]);
    checks.push('Sluice Crown: canvas orders, city, expedition, gate preview, two columns, mobile seal and independent save');
  }catch(error){
    await shot('failure');throw error;
  }finally{await page.close();}
}
