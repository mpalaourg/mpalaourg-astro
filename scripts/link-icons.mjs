import { existsSync } from 'node:fs';
import { mkdir, writeFile } from 'node:fs/promises';
import sharp from 'sharp';
import { download } from './preview-source.mjs';

// Keep icon URLs stable so article links can render before previews are ready.
export async function buildIcons(hosts, directory, preferred = new Map(), refresh = false) {
  await mkdir(directory, { recursive: true });
  const pending = [...new Set(hosts)];
  const worker = async () => {
    while (pending.length) {
      const host = pending.shift();
      if (!/^[a-z0-9.-]+$/.test(host)) continue;
      const file = directory + '/' + host + '.png';
      if (!refresh && existsSync(file)) continue;
      const candidates = [
        preferred.get(host),
        'https://www.google.com/s2/favicons?domain=' + host + '&sz=64',
        'https://' + host + '/favicon.ico',
      ];
      // A subdomain may share the parent institution's icon.
      const parts = host.split('.');
      if (parts.length > 3 || (parts.length === 3 && !host.startsWith('www.'))) {
        candidates.push('https://www.google.com/s2/favicons?domain=' + parts.slice(1).join('.') + '&sz=64');
      }
      for (const candidate of new Set(candidates.filter(Boolean))) {
        try {
          const { bytes } = await download(candidate, 2_000_000);
          const png = await sharp(bytes, { limitInputPixels: 4e6 })
            .resize(40, 40, { fit: 'contain', background: '#0000' }).png().toBuffer();
          await writeFile(file, png);
          break;
        } catch { /* Try the next source and keep any working local copy. */ }
      }
      if (!existsSync(file)) console.warn('Using the external link symbol for', host);
    }
  };
  await Promise.all(Array.from({ length: 5 }, worker));
}
