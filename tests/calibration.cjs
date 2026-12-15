const {chromium}=require('playwright-core');
const assert=require('node:assert/strict');
const fs=require('node:fs');
const {resolve}=require('node:path');
const {pathToFileURL}=require('node:url');
const out=resolve('build/calibration/ui');
fs.mkdirSync(out,{recursive:true});
process.env.TMPDIR=out;
(async()=>{
  const browser=await chromium.launch({channel:'chrome',headless:true,args:['--disable-background-networking']});
  try{
    const page=await browser.newPage({offline:true,viewport:{width:1440,height:1050}});
    page.setDefaultTimeout(6000);
    const errors=[];
    page.on('pageerror',e=>{errors.push(e.message);console.error(e.message);});
    page.on('request',r=>{if(/^https?:/.test(r.url()))errors.push(r.url());});
    const el=id=>page.locator('#'+id),txt=id=>el(id).innerText();
    const shot=name=>page.screenshot({path:resolve(out,name+'.png')});
    const goto=process.argv.includes('--release')?'dist/lab.html':'index.html';
    await page.goto(pathToFileURL(resolve(goto)).href+'#calibration');
    await page.waitForSelector('#cChart svg');
    assert.match(await txt('cFocus'),/5 late gaps/);
    assert.match(await txt('cIndex'),/10 \/ 141/);
    assert.match(await txt('cRun'),/4\/24/);
    assert.match(await txt('cRun'),/20/);
    await shot('timing');
    await el('cNext').click();assert.match(await txt('cIndex'),/11 \//);
    await el('cBack').click();await el('cLate').click();
    await el('cZoom').click();assert.equal(await txt('cZoom'),'Zoom in');
    await el('cChart').click({position:{x:60,y:80}});
    await el('cFeatured').click();
    const clock=await txt('cClock');
    await el('cGap').fill('97');
    assert.match(await txt('cFocus'),/0 µs to spare/);
    assert.equal(await txt('cClock'),clock);
    await el('cStep').fill('0');
    await el('cGap').fill('95');
    await el('cLate').click();assert.match(await txt('cIndex'),/10 \//);
    await page.locator('#cJobs button[data-job="2"]').last().click();
    const [csv]=await Promise.all([page.waitForEvent('download'),el('cExport').click()]);
    const rows=fs.readFileSync(await csv.path(),'utf8').trim().split('\n');
    assert.equal(rows.length,142);
    assert.match(rows[10],/94,97,3,95,5$/);
    await el('cSeed').selectOption('14100018');
    await el('cRule').selectOption('upper');
    await el('cModel').selectOption('grid');await el('cModel').selectOption('attention');
    await page.click('[data-fit="additive"]');
    assert.equal(await el('cModel').inputValue(),'additive');
    await el('cPairs').click({position:{x:140,y:130}});
    await el('cWorst').click();
    await el('cPairs').scrollIntoViewIfNeeded();
    await shot('models');
    await el('cIntervals').click({position:{x:126,y:45}});
    await el('cEpisode').fill('6');
    assert.match(await txt('cRiskStory'),/20 \/ 11/);
    await el('cRisk').selectOption('upper');assert.match(await txt('cRiskLead'),/increased/);
    await page.click('[data-risk="point"]');assert.match(await txt('cRiskLead'),/38 of 64/);
    await el('cCompare').scrollIntoViewIfNeeded();await shot('uncertainty');
    assert.match(await txt('cScores'),/60 \/ 64/);
    await page.click('[data-band="raw"]');assert.match(await txt('cScores'),/25 \/ 64/);
    await page.click('[data-band="fixed"]');assert.match(await txt('cScores'),/63 \/ 64/);
    await page.click('[data-band="symmetric"]');assert.match(await txt('cScores'),/55 \/ 64/);
    await el('cBelow').fill('24');await el('cAbove').fill('24');
    assert.match(await txt('cScores'),/64 \/ 64/);
    await page.click('[data-band="separate"]');
    await el('cCoverage').click({position:{x:110,y:43}});
    await el('cTrial').fill('4');assert.match(await txt('cProbe'),/#5/);
    await el('cLimits').scrollIntoViewIfNeeded();await shot('interval');
    await el('cFeatured').click();
    for(const w of [320,360,390,445,570,620,621,720,790,820,950,956,1041,1189,1191,1270,1415,1421,1540]){
      await page.setViewportSize({width:w,height:980});
      await page.evaluate(()=>new Promise(done=>requestAnimationFrame(()=>requestAnimationFrame(done))));
      const layout=await page.evaluate(()=>({
        width:document.documentElement.scrollWidth,
        clipped:[...document.querySelectorAll('nav button')].filter(b=>b.scrollWidth>b.clientWidth+2).map(b=>b.textContent),
        chart:document.getElementById('cChart').clientWidth
      }));
      assert.ok(layout.width<=w,JSON.stringify({w,layout}));
      assert.deepEqual(layout.clipped,[],'Nav at '+w);
      assert.ok(layout.chart>=230);
      if(w===390||w===956){
        await page.evaluate(()=>window.scrollTo(0,0));await shot('timing-'+w);
      }
    }
    await page.click('[data-page="tokens"]');await page.click('[data-page="calibration"]');
    await page.waitForSelector('#cChart svg');
    assert.deepEqual(errors,[]);
    console.log('CPU calibration, gap rescoring, native observations, ensemble ranges, launch CSV and 19 layout widths passed.');
  }finally{await browser.close();}
})().catch(e=>{console.error(e);process.exitCode=1;});
