import { readdir, readFile } from "node:fs/promises";
import { join } from "node:path";

async function* htmlFiles(directory) {
  for (const entry of await readdir(directory, { withFileTypes: true })) {
    const path = join(directory, entry.name);
    if (entry.isDirectory()) yield* htmlFiles(path);
    else if (entry.name.endsWith(".html")) yield path;
  }
}

const formulaImages = new Set();
let checked = 0;
for await (const path of htmlFiles("dist")) {
  const html = await readFile(path, "utf8");
  const descriptions = [...html.matchAll(/<meta\s+name="description"\s+content="([^"]*)"\s*\/?\s*>/gi)];
  if (descriptions.length !== 1 || !descriptions[0][1].trim()) {
    throw new Error(`${path}: expected exactly one nonempty meta description`);
  }
  if (/^dist\/(el\/)?formula\//.test(path)) {
    const tags = Object.fromEntries([...html.matchAll(/<meta (?:property|name)="([^"]+)" content="([^"]*)"/g)]
      .map(([, property, content]) => [property, content]));
    const image = new URL(tags['og:image']);
    const route = path.slice('dist'.length).replace(/index\.html$/, '');
    const expected = route.replace(/\/champions\/.*$/, '/champions/');
    if (image.origin !== 'https://mpalaourg.dev' || image.href !== tags['twitter:image'] ||
        !tags['og:image:alt'] || tags['og:image:alt'] !== tags['twitter:image:alt'] ||
        image.pathname !== expected + 'share.png') {
      throw Error(path + ' needs the correct sharing image with matching metadata');
    }
    const png = await readFile(join('dist', image.pathname));
    const source = await readFile(join('public', image.pathname));
    if (!png.equals(source)) throw Error(path + ' must use the original static image');
    if (png.toString('ascii', 1, 4) !== 'PNG' || png.readUInt32BE(16) !== 1200 || png.readUInt32BE(20) !== 630)
      throw Error(path + ' needs a 1200 × 630 PNG');
    formulaImages.add(image.href);
  }
  checked++;
}
if (!checked) throw new Error("No generated HTML pages found in dist");
console.log(`Verified meta descriptions on ${checked} generated HTML pages.`);
console.log(`Verified ${formulaImages.size} Formula 1 sharing images.`);
