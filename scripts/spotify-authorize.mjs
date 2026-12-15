import { createServer } from 'node:http';
import { randomBytes } from 'node:crypto';
import { execFile } from 'node:child_process';
import { readFile, writeFile, rename } from 'node:fs/promises';

const { SPOTIFY_CLIENT_ID: id, SPOTIFY_CLIENT_SECRET: secret } = process.env;
if (!id || !secret) throw new Error('Set SPOTIFY_CLIENT_ID and SPOTIFY_CLIENT_SECRET in .env');
const redirect = 'http://127.0.0.1:8888/callback';
const state = randomBytes(32).toString('hex');
const query = new URLSearchParams({
  client_id: id, response_type: 'code', redirect_uri: redirect, state,
  scope: 'user-read-currently-playing user-read-recently-played user-top-read',
});
let used = false;
const server = createServer(async (req, res) => {
  res.setHeader('Cache-Control', 'no-store');
  res.setHeader('Referrer-Policy', 'no-referrer');
  const url = new URL(req.url, redirect);
  if (req.headers.host !== '127.0.0.1:8888' || req.method !== 'GET' || used) return res.writeHead(400).end();
  if (url.pathname === '/start') {
    return res.writeHead(302, { Location: 'https://accounts.spotify.com/authorize?' + query }).end();
  }
  if (url.pathname !== '/callback' || url.searchParams.get('state') !== state) return res.writeHead(400).end();
  used = true;
  try {
    const code = url.searchParams.get('code');
    if (!code) throw new Error();
    const response = await fetch('https://accounts.spotify.com/api/token', {
      method: 'POST', signal: AbortSignal.timeout(15000),
      headers: { Authorization: 'Basic ' + Buffer.from(id + ':' + secret).toString('base64') },
      body: new URLSearchParams({ grant_type: 'authorization_code', code, redirect_uri: redirect }),
    });
    const { refresh_token: token } = await response.json();
    if (!response.ok || !token || !/^[\w.~-]+$/.test(token)) throw new Error();
    const env = await readFile('.env', 'utf8');
    const line = 'SPOTIFY_REFRESH_TOKEN=' + token;
    const pattern = /^SPOTIFY_REFRESH_TOKEN=.*$/m;
    const temp = '.env.' + randomBytes(10).toString('hex') + '.local';
    await writeFile(temp, pattern.test(env) ? env.replace(pattern, line) : env + '\n' + line + '\n', { mode: 0o600, flag: 'wx' });
    await rename(temp, '.env');
    console.log('Spotify authorization saved locally.');
    res.end('Spotify connected. You can close this tab.');
  } catch {
    process.exitCode = 1;
    console.error('Spotify authorization failed or declined.');
    res.writeHead(400).end('Authorization failed or declined. You can close this tab.');
  } finally {
    server.close();
  }
});
server.listen(8888, '127.0.0.1', () => {
  const start = 'http://127.0.0.1:8888/start';
  console.log('Authorize Spotify at ' + start);
  if (process.platform === 'darwin') execFile('open', [start], () => {});
});
setTimeout(() => server.close(), 15 * 60_000).unref();
