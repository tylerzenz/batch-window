// Verify a complete release directory independently of the packer.
import {readFileSync, readdirSync, lstatSync} from 'node:fs';
import assert from 'node:assert/strict';
import {join} from 'node:path';
import {createHash} from 'node:crypto';

const files=['index.html','lab.html','original/Batch_Window_Experiment.html','batch-window-preview.png','404.html','_headers'];
const read=(f)=>readFileSync(join('dist',f));
const entries=readdirSync('dist',{recursive:true});
assert.deepEqual(entries.sort(),[...files,'original'].sort());
for(const f of entries) assert.ok(!lstatSync(join('dist',f)).isSymbolicLink(),f);
const config=JSON.parse(readFileSync('wrangler.jsonc','utf8'));
assert.equal(config.name,'batch-window');
assert.equal(config.assets.directory,'./dist');
assert.equal(config.workers_dev,true);
assert.equal(config.preview_urls,false);
assert.ok(!config.main && !config.routes && !config.route && !config.assets.run_worker_first);
const origin=process.env.SITE_ORIGIN;
assert.match(origin,/^https:\/\/batch-window\.[a-z0-9-]+\.workers\.dev$/);
assert.equal(read('_headers').toString(),'/*\n  X-Robots-Tag: noindex\n');
assert.ok(read(files[2]).equals(readFileSync(files[2])));
const image=read(files[3]);
assert.ok(image.equals(readFileSync('publication/batch-window-preview.png')));
assert.equal(image.readUInt32BE(16),1200);
assert.equal(image.readUInt32BE(20),630);
for(const f of files.slice(0,2)) {
  const html=read(f).toString();
  assert.ok(html.includes('content="'+origin+'/batch-window-preview.png"'));
  assert.ok(html.includes('content="'+origin+'/"'));
  assert.ok(html.includes('name="robots" content="noindex,nofollow"'));
  assert.doesNotMatch(html,/tz-batch-window-preview\.pages\.dev|\/Users\/|file:\/\/|localhost:|\.env\b|CLOUDFLARE_API_TOKEN/);
  for(const m of html.matchAll(/<a\s+[^>]*?href="([^"]+)"/gi)){
    const {pathname,origin:host}=new URL(m[1],origin+'/'+f);
    assert.equal(host,origin);
    assert.ok(files.includes(pathname.slice(1)),m[1]);
  }
}
for(const f of files) console.log(createHash('sha256').update(read(f)).digest('hex'),f);
