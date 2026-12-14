import { parse } from 'parse5';
import { lookup } from 'node:dns/promises';
import { get as httpsGet } from 'node:https';
import { get as httpGet } from 'node:http';
import ipaddr from 'ipaddr.js';

export function* elements(node) {
  if (node.tagName) yield node;
  for (const child of node.childNodes ?? []) yield* elements(child);
}
export const attr = (node, name) => node?.attrs?.find(a => a.name === name)?.value;
const clean = value => value?.replace(/\s+/g, ' ').trim();

export function metadata(html, url) {
  const values = new Map();
  let title, icon, heading;
  const text = node => node.value ?? node.childNodes?.map(text).join('') ?? '';
  for (const node of elements(parse(html))) {
    if (node.tagName === 'h1') { heading = clean(text(node)); break; }
    if (node.tagName === 'title' && node.parentNode.tagName === 'head') title = node.childNodes[0]?.value;
    if (node.tagName === 'link' && /\bicon\b/i.test(attr(node, 'rel'))) icon ||= attr(node, 'href');
    if (node.tagName !== 'meta') continue;
    const key = (attr(node, 'property') || attr(node, 'name'))?.toLowerCase();
    if (key && !values.get(key)) values.set(key, clean(attr(node, 'content')));
  }
  const absolute = path => {
    try { if (path) return new URL(path, url).href; } catch { /* malformed publisher URL */ }
  };
  // Some publishers use the same social title for every results page.
  const specific = heading && clean(title)?.toLowerCase() === heading.toLowerCase();
  return {
    title: clean((specific && heading) || values.get('og:title') || values.get('twitter:title') || title || heading)?.replace(/^\|\s*/, '').slice(0, 180),
    summary: specific && heading !== values.get('og:title') ? undefined : (values.get('og:description') || values.get('description') || values.get('twitter:description'))?.slice(0, 320),
    image: absolute(values.get('og:image') || values.get('twitter:image') || values.get('twitter:image:src')),
    icon: absolute(icon || '/favicon.ico'),
  };
}

// A publisher controls its redirects and image URLs. Validate each hop and
// pin the connection to the public address we checked, including IPv6 literals.
export function isPublic(address) {
  return ipaddr.process(address).range() === 'unicast';
}

export async function download(input, limit = 12_000_000, hops = 0) {
  const url = new URL(input);
  if (!['https:', 'http:'].includes(url.protocol) || url.port || url.username || url.password || hops > 6)
    throw Error('Unsupported address or redirect');
  const { address, family } = await lookup(url.hostname.replace(/^\[|\]$/g, ''), { order: 'ipv4first' });
  if (!isPublic(address)) throw Error('Non-public destination');
  const get = url.protocol === 'https:' ? httpsGet : httpGet;
  const response = await new Promise((resolve, reject) => {
    get(url, {
      agent: false, family, lookup: (_, options, done) => done(null, address, family),
      signal: AbortSignal.timeout(14000),
      headers: { 'User-Agent': 'Mozilla/5.0 (compatible; mpalaourg.dev link preview)', 'Accept-Encoding': 'identity' },
    }, resolve).on('error', reject);
  });
  const status = response.statusCode;
  if (status >= 300 && status < 400 && response.headers.location) {
    response.destroy();
    return download(new URL(response.headers.location, url), limit, hops + 1);
  }
  if (status !== 200 || Number(response.headers['content-length']) > limit) {
    response.destroy();
    throw Error(status !== 200 ? 'HTTP ' + status : 'Size limit');
  }
  let size = 0;
  const chunks = [];
  for await (const chunk of response) {
    size += chunk.length;
    if (size > limit) throw Error('Size limit');
    chunks.push(chunk);
  }
  return { bytes: Buffer.concat(chunks), url };
}

export function previewFilename(url, hash, page) {
  const host = url.hostname.replace(/^www\./, '');
  const slug = url.pathname.replace(/\.pdf$/i, '').toLowerCase()
    .replace(/^\/(system\/files\/[^/]+|en\/latest\/article)\//, '')
    .replace(/[^a-z0-9]+/g, '-').slice(0, 68).replace(/^-|-$/g, '');
  return host + '/' + (slug || 'home') +
    (page ? '-p' + page : '') + '-' + hash.slice(0, 8) + '.webp';
}
