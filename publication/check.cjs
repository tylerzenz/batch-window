// Exercise the static package offline using the project's isolated browser test setup.
const {chromium}=require('playwright-core');
const {resolve}=require('node:path');
const {pathToFileURL}=require('node:url');
const {mkdirSync}=require('node:fs');
const assert=require('node:assert/strict');
const out=resolve('build');
mkdirSync(out,{recursive:true});
process.env.TMPDIR=out;
(async()=>{
 const browser=await chromium.launch({channel:'chrome',headless:true,args:['--disable-background-networking']});
 try {
   const page=await browser.newPage({offline:true,viewport:{width:1440,height:1000}});
   const errors=[];
   page.setDefaultTimeout(5000);
   page.on('pageerror',e=>errors.push(e.message));
   page.on('request',r=>{if(/^https?:/.test(r.url())) errors.push(r.url());});
   const home=pathToFileURL(resolve(process.argv.includes('--release')?'dist/index.html':'cloudflare-preview-v1/index.html')).href;
   const screenshot=name=>page.screenshot({path:resolve(out,'web-'+name+'.png')});
   await page.goto(home);
   await screenshot('desktop');
   assert.match(await page.locator('#lanes').innerText(),/37 ms · 4 ms late/);
   assert.match(await page.locator('#lanes').innerText(),/30 ms · 3 ms early/);
   await page.click('[data-arrival="5"]');
   assert.match(await page.locator('#lanes').innerText(),/37 ms · on time/);
   assert.match(await page.locator('#lanes').innerText(),/38 ms · 1 ms late/);
   await page.click('#watch');
   await page.waitForSelector('#lanes.running');
   await page.click('#watch');
   for(const width of [320,375,390,720,768,890,1024,1280]){
     await page.setViewportSize({width,height:900});
     assert.ok(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth),'Overflow at '+width);
     if (width===390||width===768) await screenshot(width);
   }
   for(const [hash,selector] of [['memory','#mMap button'],['calibration','#cChart svg'],['drift','#dChart svg'],['decisions','#sChart svg'],['bench','#board'],['tokens','#gpuTracks'],['findings','#futures'],['loss','#verdict'],['burst','#verdict']]) {
     await page.click('a[href="lab.html#'+hash+'"]');
     await page.waitForSelector(selector);
     if(hash==='memory') assert.match(await page.locator('#mStory').innerText(),/11\.11 ms/);
     if(hash==='calibration') assert.match(await page.locator('#cFocus').innerText(),/5 late gaps/);
     if(hash==='drift'){
       assert.match(await page.locator('#dFinding').innerText(),/31 more/);
       await page.fill('#dCap','0');
       assert.match(await page.locator('#dFinding').innerText(),/126 → 0/);
     }
     if(hash==='tokens'){
       await page.selectOption('#tokenSource','azure');
       await page.selectOption('#traceChoice','all');
       assert.equal(await page.locator('#tokenCount').innerText(),'1,536 requests');
     }
     if(hash==='decisions'){
       assert.match(await page.locator('#sFinding').innerText(),/4 more passes/);
       await page.click('#sMore');
       assert.match(await page.locator('#sFinding').innerText(),/Equal pass/);
     }
     if(hash==='burst'||hash==='loss') assert.equal(await page.inputValue('#seed'),hash==='burst'?'300634':'300229');
     await page.click('.brand');
     await page.waitForSelector('#lanes');
   }
   await page.click('a[href^="original/"]');
   await page.waitForSelector('#graph svg');
   assert.deepEqual(errors,[]);
   console.log('Passed both outcomes, playback, nine lab links, memory, drift, Azure, decision edit, return links, original, eight widths and offline checks.');
 } finally {await browser.close();}
})().catch(e=>{console.error(e);process.exitCode=1;});
