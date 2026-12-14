import { test } from 'node:test';
import assert from 'node:assert/strict';
import { isPublic, metadata, previewFilename } from '../scripts/preview-source.mjs';

test('previews use the page heading when social tags describe the whole site', () => {
  const page = metadata(`<title>2026 STANDINGS</title>
    <meta property="og:title" content="Home">
    <meta property="og:description" content="Welcome to the site">
    <svg><title>Menu</title></svg><h1>2026 <span>Standings</span></h1>`, 'https://example.org/');
  assert.equal(page.title, '2026 Standings');
  assert.equal(page.summary, undefined);
});

test('preview metadata resolves relative images and decodes entities', () => {
  const page = metadata(`<title>Home</title><link rel="icon" href="/icon.png">
    <meta name="twitter:image" content="images/race.jpg">
    <meta property="og:title" content="Race &amp; Sprint">
    <meta name="description" content="Sunday results">`, 'https://example.org/article/');
  assert.deepEqual(page, {title:'Race & Sprint', summary:'Sunday results',
    image:'https://example.org/article/images/race.jpg', icon:'https://example.org/icon.png'});
});

test('preview downloads reject local and reserved addresses including mapped IPv4', () => {
  for (const address of ['127.0.0.1','10.0.0.2','169.254.169.254','::1','::ffff:192.168.1.1','fd00::1'])
    assert.equal(isPublic(address), false);
  assert.equal(isPublic('8.8.8.8'), true);
});

test('preview paths identify the source, document and page', () => {
  const url = new URL('https://www.example.org/Final_Grid.pdf');
  assert.equal(previewFilename(url, '123456789ab', 2), 'example.org/final-grid-p2-12345678.webp');
});

test('Formula guide covers are distinct static sharing images in both languages', async () => {
  const { readFile } = await import('node:fs/promises');
  const { createHash } = await import('node:crypto');
  const images = new Set();
  for (const root of ['public/formula', 'public/el/formula']) {
    for (const name of ['grid', 'points', 'penalties', 'racecraft', 'champions']) {
      const png = await readFile(`${root}/${name}/share.png`);
      assert.equal(png.toString('ascii', 1, 4), 'PNG');
      assert.equal(png.readUInt32BE(16), 1200);
      assert.equal(png.readUInt32BE(20), 630);
      images.add(createHash('sha256').update(png).digest('hex'));
    }
  }
  assert.equal(images.size, 10);
});
