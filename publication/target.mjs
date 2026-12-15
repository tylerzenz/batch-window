// Only the manually started preflight job receives credentials. Never log the
// provider's response body or pass the token to the browser, build or tests.
import {appendFileSync} from 'node:fs';
import {pathToFileURL} from 'node:url';

export async function resolveTarget(env, get = fetch) {
  const account = env.CLOUDFLARE_ACCOUNT_ID?.trim();
  const token = env.CLOUDFLARE_API_TOKEN?.trim();
  if (!/^[a-f0-9]{32}$/i.test(account || '') || !token) {
    throw new Error('Set CLOUDFLARE_ACCOUNT_ID and CLOUDFLARE_API_TOKEN in the production environment.');
  }
  const request = (path) => get('https://api.cloudflare.com/client/v4/accounts/'+account+'/workers/'+path, {
    method: 'GET', redirect: 'error', signal: AbortSignal.timeout(15000),
    headers: {Authorization: 'Bearer '+token}
  });
  const response = await request('subdomain');
  if (!response.ok) throw new Error('Cloudflare subdomain lookup failed (HTTP '+response.status+'). Check the account, token and workers.dev setup.');
  const {success, result} = await response.json();
  const subdomain = result?.subdomain;
  if (!success || typeof subdomain !== 'string' || subdomain.length > 63 ||
      !/^[a-z0-9]+(?:-[a-z0-9]+)*$/.test(subdomain)) {
    throw new Error('Check Your subdomain in Cloudflare Workers & Pages before retrying.');
  }
  const origin = 'https://batch-window.'+subdomain+'.workers.dev';
  // Only a vacant name or a previous copy of this site can be a target.
  const existing = await request('scripts/batch-window/script-settings');
  if (existing.status !== 404) {
    if (!existing.ok) throw new Error('Could not check the Worker name (HTTP '+existing.status+').');
    const home = await get(origin+'/', {method: 'GET', redirect: 'error', signal: AbortSignal.timeout(15000)});
    if (!home.ok || !(await home.text()).includes('property="og:title" content="Batch Window · AI inference scheduling"')) {
      throw new Error('A different or unreachable Worker already uses this name. No changes made.');
    }
  }
  return origin;
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  const origin = await resolveTarget(process.env);
  appendFileSync(process.env.GITHUB_OUTPUT, 'origin='+origin+'\n');
  appendFileSync(process.env.GITHUB_STEP_SUMMARY, 'Checked the Cloudflare destination '+origin+' with read-only requests.\n');
}
