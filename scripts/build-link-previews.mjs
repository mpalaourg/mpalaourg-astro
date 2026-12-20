import { buildIcons } from './link-icons.mjs';
import { createHash } from 'node:crypto';
import { existsSync } from 'node:fs';
import { mkdir, readFile, readdir, writeFile, cp } from 'node:fs/promises';
import { parse } from 'parse5';
import sharp from 'sharp';
import { attr, download, elements, metadata, previewFilename } from './preview-source.mjs';

const root = 'public/link-previews';
const site = 'https://mpalaourg.dev';
const refresh = process.argv.includes('--refresh');
await mkdir(root, { recursive: true });
const old = existsSync(root + '/index.json') ? JSON.parse(await readFile(root + '/index.json', 'utf8')) : {};
const pages = new Map(), targets = new Map(), catalogue = {}, favicons = new Map();
const internal = url => /(^|\.)mpalaourg\.(dev|me)$/.test(url.hostname);
for (const file of await readdir('dist', { recursive: true })) {
  if (!file.endsWith('index.html')) continue;
  const path = '/' + file.slice(0, -10);
  const html = await readFile('dist/' + file, 'utf8');
  const pageInfo = metadata(html, site + path);
  pages.set(path, pageInfo);
  for (const node of elements(parse(html))) {
    // On case-insensitive disks an asset directory can dictate the page folder's casing.
    if (node.tagName === 'link' && attr(node, 'rel') === 'canonical') {
      const canonical = new URL(attr(node, 'href'), site);
      if (internal(canonical) && canonical.pathname.toLowerCase() === path.toLowerCase()) {
        pages.set(canonical.pathname, pageInfo);
      }
    }
    pageInfo.cover ||= attr(node, 'data-preview-image');
    if (node.tagName === 'img' && attr(node, 'src')?.endsWith('/card.webp')) pageInfo.firstCard ||= attr(node, 'src');
    if (node.tagName !== 'a' || !attr(node, 'href') || attr(node, 'href').startsWith('#')) continue;
    let parent = node.parentNode;
    while (parent && !(parent.tagName === 'article' && parent.parentNode?.tagName === 'main') &&
      !(attr(parent, 'class')?.split(' ').includes('sources') && attr(parent.parentNode, 'class')?.split(' ').includes('champions-page'))) {
      parent = parent.parentNode;
    }
    if (!parent && !attr(node, 'data-preview')) continue;
    let url;
    try { url = new URL(attr(node, 'href'), site + path); } catch { continue; }
    if (!['https:', 'http:'].includes(url.protocol)) continue;
    if (url.username || url.password) continue;
    const local = internal(url);
    const pdf = /\.pdf$/i.test(url.pathname);
    if (local && !pdf && (!url.pathname.endsWith('/') || url.pathname === path)) continue;
    const page = pdf ? Number(url.hash.match(/^#page=(\d+)$/)?.[1]) || 1 : 1;
    url.hash = '';
    const key = local ? url.pathname : url.href;
    if (!targets.has(key)) targets.set(key, { url, local, pdf, pages: new Set() });
    targets.get(key).pages.add(page);
  }
}

async function save(bytes, url, page) {
  const data = await sharp(bytes, { limitInputPixels: 32e6 }).rotate()
    .resize(640, 820, { fit: 'inside', withoutEnlargement: true }).webp({ quality: 80 }).toBuffer();
  const file = previewFilename(url, createHash('sha256').update(data).digest('hex'), page);
  await mkdir(root + '/' + file.split('/')[0], { recursive: true });
  await writeFile(root + '/' + file, data);
  return file;
}
const images = new Map();
function remoteImage(url, source) {
  const id = url;
  if (!images.has(id)) images.set(id, download(url).then(({ bytes }) => save(bytes, source)).catch(() => undefined));
  return images.get(id);
}

async function documentPreviews(bytes, numbers, url) {
  const { getDocument } = await import('pdfjs-dist/legacy/build/pdf.mjs');
  const { createCanvas } = await import('@napi-rs/canvas');
  const task = getDocument({ data: new Uint8Array(bytes), isEvalSupported: false, useSystemFonts: true,
    maxImageSize: 16e6, verbosity: 0, standardFontDataUrl: process.cwd() + '/node_modules/pdfjs-dist/standard_fonts/' });
  try {
    const pdf = await task.promise;
    const { info } = await pdf.getMetadata();
    const title = info.Title?.trim().replace(/^Microsoft (Word|PowerPoint) - /, '').replace(/\.(pptx?|docx?)$/i, '');
    const entries = {};
    for (const number of numbers) {
      if (number > pdf.numPages) continue;
      const page = await pdf.getPage(number);
      const base = page.getViewport({ scale: 1 });
      const viewport = page.getViewport({ scale: Math.min(640 / base.width, 820 / base.height) });
      const canvas = createCanvas(Math.ceil(viewport.width), Math.ceil(viewport.height));
      await page.render({ canvas, canvasContext: canvas.getContext('2d'), viewport }).promise;
      // Table cells and running headers make poor excerpts. Keep the actual page
      // alongside the link label and any usable document title.
      entries[number] = { title: title && !/^(untitled|document|powerpoint)/i.test(title) ? title.slice(0, 150) : undefined,
        image: await save(canvas.toBuffer('image/png'), url, number), page: number, count: pdf.numPages };
      page.cleanup();
    }
    return entries;
  } finally { await task.destroy(); }
}

function cached(key) {
  const item = old[key];
  return item && (!item.image || existsSync(root + '/' + item.image)) ? item : undefined;
}
async function generate([key, target]) {
  const { url, local, pages: numbers, pdf } = target;
  const pageKey = n => key + (n === 1 ? '' : '#page=' + n);
  const keys = [...numbers].map(pageKey);
  if (!refresh && (!local || pdf) && keys.every(cached)) {
    for (const k of keys) catalogue[k] = cached(k);
    return;
  }
  try {
    if (local && !pdf) {
      const entry = pages.get(key);
      if (!entry) return;
      const canonical = key.replace(/^\/el\//, '/');
      const social = entry.image && new URL(entry.image);
      const share = social?.pathname.endsWith('/share.png') ? social.pathname : undefined;
      const image = [share, entry.cover, canonical + 'card.webp', entry.firstCard, social?.pathname, '/media/share-preview.png']
        .find(file => file?.startsWith('/') && !file.startsWith('//') && existsSync('dist' + file));
      catalogue[key] = { title: entry.title, summary: entry.summary, image };
      return;
    }
    const source = local ? { bytes: await readFile('dist' + url.pathname), url } : await download(url, pdf ? 45e6 : 8e6);
    if (source.bytes.subarray(0, 5).toString() === '%PDF-') {
      const rendered = await documentPreviews(source.bytes, numbers, url);
      for (const [n, data] of Object.entries(rendered)) catalogue[pageKey(Number(n))] = data;
      return;
    }
    if (pdf) throw Error('Expected PDF');
    const data = metadata(source.bytes.toString(), source.url);
    if (!data.title || /^(verifying|client challenge|- YouTube$|just a moment|access denied|attention required|forbidden|robot check|captcha|error |404 |sign in)/i.test(data.title))
      throw Error('No usable title');
    const image = data.image && await remoteImage(data.image, url);
    if (data.icon) favicons.set(url.hostname, data.icon);
    catalogue[key] = { title: data.title, summary: data.summary, image: image || cached(key)?.image };
  } catch (error) {
    console.warn(error.message.slice(0, 100), url.hostname, url.pathname.slice(-65));
    for (const k of keys) catalogue[k] = cached(k) || { fallback: true };
  }
}
const queue = [...targets].sort();
await Promise.all(Array.from({ length: 5 }, async () => {
  while (queue.length) await generate(queue.shift());
}));
const hosts = [...targets.values()].filter(target => !target.local).map(target => target.url.hostname);
await buildIcons(hosts, root + '/icons', favicons, refresh);
const sorted = Object.fromEntries(Object.keys(catalogue).sort().map(key => [key, catalogue[key]]));
await writeFile(root + '/index.json', JSON.stringify(sorted, null, 2) + '\n');
await cp(root, 'dist/link-previews', { recursive: true });
const entries = Object.values(sorted);
console.log('Link previews:', entries.length, 'destinations,', entries.filter(e => e.image).length, 'images,', entries.filter(e => e.fallback).length, 'fallbacks.');
