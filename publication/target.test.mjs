import {test} from 'node:test';
import assert from 'node:assert/strict';
import {resolveTarget} from './target.mjs';

const credentials = {CLOUDFLARE_ACCOUNT_ID: 'a'.repeat(32), CLOUDFLARE_API_TOKEN: 'dummy'};
const answer = (subdomain = 'my-lab') => Response.json({success: true, result: {subdomain}});
const origin = 'https://batch-window.my-lab.workers.dev';

test('preflight uses only GET and keeps the credential at the API host', async () => {
  for (const exists of [false,true]) {
    const requests = [];
    const found = await resolveTarget(credentials, async (url,options) => {
      requests.push(new URL(url).pathname);
      assert.equal(options.method, 'GET');
      assert.equal(options.redirect, 'error');
      if (url === origin+'/') {
        assert.equal(options.headers, undefined);
        return new Response('<meta property="og:title" content="Batch Window · AI inference scheduling">');
      }
      assert.equal(new URL(url).origin, 'https://api.cloudflare.com');
      assert.equal(options.headers.Authorization, 'Bearer dummy');
      if (url.endsWith('/subdomain')) return answer();
      assert.ok(url.endsWith('/workers/scripts/batch-window/script-settings'));
      return new Response('', {status: exists ? 200 : 404});
    });
    assert.equal(found, origin);
    assert.equal(requests.length, exists ? 3 : 2);
  }
});

test('preflight refuses missing secrets, invalid destinations and existing unrelated Workers', async () => {
  await assert.rejects(resolveTarget({}, assert.fail), /production environment/);
  await assert.rejects(resolveTarget(credentials, () => new Response('', {status: 403})), /HTTP 403/);
  for (const bad of ['invalid.dev','good\norigin=evil','-bad',null]) {
    await assert.rejects(resolveTarget(credentials, () => answer(bad)), /Your subdomain/);
  }
  await assert.rejects(resolveTarget(credentials, url => url.endsWith('/subdomain') ? answer() :
    new Response('', {status: 500})), /HTTP 500/);
  await assert.rejects(resolveTarget(credentials, url => url.endsWith('/subdomain') ? answer() :
    new Response('A different site')), /already uses this name/);
});
