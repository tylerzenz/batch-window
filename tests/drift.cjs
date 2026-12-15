const {chromium}=require('playwright-core');
const assert=require('node:assert/strict');
const fs=require('node:fs');
const {resolve}=require('node:path');
const {pathToFileURL}=require('node:url');
const out=resolve('build/drift');
fs.mkdirSync(out,{recursive:true});
process.env.TMPDIR=out;
(async()=>{
  const browser=await chromium.launch({channel:'chrome',headless:true,args:['--disable-background-networking']});
  try {
    const page=await browser.newPage({offline:true,viewport:{width:1440,height:1050}});
    const errors=[];
    page.setDefaultTimeout(5500);
    page.on('pageerror',e=>{errors.push(e.message);console.error(e.message)});
    page.on('request',r=>{if(/^https?:/.test(r.url())) errors.push(r.url());});
    const pick=(id,value)=>page.selectOption('#'+id,value);
    const press=id=>page.click('#'+id);
    const label=id=>page.locator('#'+id).innerText();
    const shot=name=>page.screenshot({path:resolve(out,name+'.png')});
    const size=async width=>{
      await page.setViewportSize({width,height:940});
      await page.evaluate(()=>new Promise(r=>requestAnimationFrame(()=>requestAnimationFrame(()=>r()))));
      if(!await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth)){
        console.log(await page.evaluate(()=>[...document.querySelectorAll('*')].filter(e=>e.getBoundingClientRect().right>innerWidth).map(e=>[e.tagName,e.id]).slice(0,15)));
        throw Error('Overflow at '+width);
      }
    };
    const url=pathToFileURL(resolve(process.argv.includes('--release')?'dist/lab.html':'index.html')).href;
    await page.goto(url+'#drift');await page.waitForSelector('#dChart svg');
    await shot('shock');
    assert.match(await label('dFinding'),/31 more/);
    assert.match(await label('dFinding'),/126 → 1/);
    assert.match(await label('dStory'),/43 µs/);
    await press('dSignal');
    assert.match(await label('dClock'),/14.696 ms/);
    await press('dReset');
    await press('dPlay');await page.waitForFunction(()=>+document.querySelector('#dTime').value>14000);
    await press('dPlay');await press('dNext');await press('dBack');await press('dZoom');await press('dMiss');
    await press('dOther');assert.match(await label('dStory'),/1 of 1/);
    await page.fill('#dCap','0');assert.match(await label('dFinding'),/126 → 0/);
    await pick('dScene','pair');assert.match(await label('dReadings'),/2185 µs/);
    await shot('pair');
    await pick('dScene','slow');await pick('dScene','timer');await pick('dScene','invalid');
    assert.match(await label('dSummary'),/126 of 128/);
    await pick('dStudy','primary');assert.match(await label('dCI'),/24,576/);
    await page.locator('#dTable').scrollIntoViewIfNeeded();await shot('study');
    await page.click('[data-d-rule="pace"] button');
    assert.equal(await page.inputValue('#dAlt'),'pace');
    await press('dSettings');await pick('dShape','1');
    await page.fill('#dSeed','531');await page.fill('#dExtra','5');await press('dApply');
    assert.match(await label('dContext'),/531/);
    await pick('dScene','shock');
    const [csv]=await Promise.all([page.waitForEvent('download'),press('dExport')]);
    const lines=fs.readFileSync(await csv.path(),'utf8').trim().split('\n');
    assert.ok(lines.length>500&&lines[0].includes('nominal')&&lines[1].startsWith('A,track,'));
    for(const w of [320,375,390,620,710,780,810,892,950,970,1040,1080,1180,1260,1290,1380]){
      await size(w);
      if([390,810].includes(w))await shot('drift-'+w);
    }
    await page.click('[data-page="tokens"]');await pick('tokenSource','azure');
    assert.match(await label('traceInfo'),/329,266/);
    assert.match(await label('gpuStats'),/281.7|281.8/);
    assert.match(await label('traceLast'),/#126/);
    await shot('azure');
    await page.locator('#traceWindows').scrollIntoViewIfNeeded();await shot('windows');
    await press('fullTrace');
    assert.equal(await label('tokenCount'),'1,536 requests');
    assert.match(await label('gpuVerdict'),/0.0%/);
    assert.match(await label('gpuStats'),/315.9/);
    await page.click('[data-window="1"]');
    assert.equal(await page.inputValue('#traceChoice'),'1');
    await pick('traceChoice','0');
    await pick('gpus','1');assert.match(await label('gpuVerdict'),/\+/);
    for(const w of [320,390,620,850,990,1100,1380]){
      await size(w);
      if(w===390)await shot('azure-mobile');
    }
    const open=text=>page.setInputFiles('#traceFile',{name:'input.csv',mimeType:'text/csv',buffer:Buffer.from(text)});
    await open('ArrivalUs,ContextTokens,GeneratedTokens\n0,8500,1');
    await page.waitForSelector('#traceWarning:not([hidden])');
    assert.match(await label('traceWarning'),/line 2/);
    assert.match(await label('traceInfo'),/329,266/);
    await open('ArrivalUs,ContextTokens,GeneratedTokens\n2,10,2\n4,60,5');
    await page.waitForFunction(()=>document.querySelector('#tokenCount').textContent==='2 requests');
    assert.match(await label('traceInfo'),/Local CSV/);
    await page.click('[data-page="drift"]');await page.click('[data-page="tokens"]');
    assert.equal(await page.inputValue('#tokenSource'),'synthetic');
    assert.ok(await page.locator('#tokenSource [value="local"]').isDisabled());
    assert.deepEqual(errors,[]);
    console.log('Drift, paired launch playback, gap caps, exposure, CSV export, frontier, Azure, private import and mobile tests passed.');
  }finally{await browser.close();}
})().catch(e=>{console.error(e);process.exitCode=1;});
