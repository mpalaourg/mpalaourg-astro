// Manual artwork export. The website build only reads the checked-in PNGs and WebPs.
import { createCanvas, GlobalFonts, loadImage } from '@napi-rs/canvas';
import { mkdir, readdir, writeFile } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';
import sharp from 'sharp';

for (const script of ['latin', 'greek']) {
  for (const [family, weight, name] of [['roboto-condensed', 900, 'Display'], ['inter', 700, 'Label']]) {
    const file = import.meta.resolve(`@fontsource/${family}/files/${family}-${script}-${weight}-normal.woff`);
    GlobalFonts.registerFromPath(fileURLToPath(file), name + script);
  }
}
const sheet = fileURLToPath(new URL('./assets/formula-covers.png', import.meta.url));
const illustrations = await loadImage(await sharp(sheet).png().toBuffer());
function panelBounds(panel) {
  const w = illustrations.width / 2, h = illustrations.height / 3;
  return { left: (panel % 2) * w + 2, top: Math.floor(panel / 2) * h + 2, width: w - 4, height: h - 4 };
}

// Rows of the illustrated cover sheet, left to right. Short cover lines leave
// the full headline and summary to the Open Graph and Twitter metadata.
const covers = [
  ['grid', ['Starting', 'grid'], ['Σειρά', 'εκκίνησης']],
  ['points', ['Points', 'system'], ['Σύστημα', 'βαθμών']],
  ['penalties', ['Penalties'], ['Ποινές']],
  ['racecraft', ['Racecraft'], ['Διαβάζοντας', 'τον αγώνα']],
  ['champions', ['Hall of', 'champions'], ['Αίθουσα', 'πρωταθλητών']],
  ['', ['Formula 1'], ['Formula 1']],
  ['compare', ['Compare', 'seasons'], ['Σύγκριση', 'σεζόν']],
  ['articles', ['Race', 'stories'], ['Ιστορίες', 'αγώνων']],
];
const seasons = (await readdir('public/formula')).filter(name => /^\d{4}-season$/.test(name)).sort();
const width = 1200, height = 630;

async function render(slug, headlines, panel, el) {
  const season = slug.endsWith('-season');
  const root = 'public/' + (el ? 'el/' : '') + 'formula';
  const directory = slug ? root + '/' + slug : root;
  const canvas = createCanvas(width, height);
  const c = canvas.getContext('2d');
  // Shift the photograph to keep the winning driver clear of the year.
  const inset = ({ '2020-season': 140, '2021-season': 502, '2023-season': 380,
    '2024-season': 378 })[slug] ?? (season ? 290 : 170);
  const navy = '#001328';
  const orange = '#ff873b';
  c.fillStyle = navy;
  c.fillRect(0, 0, width, height);
  if (panel >= 0 && panel < 6) {
    const crop = panelBounds(panel);
    c.drawImage(illustrations, crop.left, crop.top, crop.width, crop.height, 0, 0, width, height);
  } else {
    const file = season ? 'public/formula/' + slug + '/featured.webp' : 'public/media/images/f1.webp';
    const photoWidth = Math.max(910, width - inset);
    const photo = await loadImage(await sharp(file).resize(photoWidth, height, {position:'centre'}).png().toBuffer());
    c.drawImage(photo, inset, 0);
  }
  const shade = c.createLinearGradient(0, 0, width, 0);
  shade.addColorStop(0, navy);
  if (season) {
    const start = slug === '2020-season' ? .445 : Math.max(.29, inset / width);
    shade.addColorStop(start, navy);
    const fade = ['2020-season', '2021-season'].includes(slug) ? .135 : .24;
    shade.addColorStop(start + fade * .4, '#001328c4');
    shade.addColorStop(start + fade, '#00132800');
  } else {
    shade.addColorStop(.22, '#001328de');
    shade.addColorStop(.43, '#0013288a');
    shade.addColorStop(.63, '#00132800');
  }
  c.fillStyle = shade;
  c.fillRect(0, 0, width, height);

  const font = (size, family = 'Display') => {
    c.font = `${size}px ${family}latin, ${family}greek`;
  };
  const upper = s => s.toLocaleUpperCase(el ? 'el' : 'en');
  const label = el ? 'Ανασκόπηση' : 'Season review';
  c.save();
  c.translate(77, 77);
  c.transform(1, 0, -.38, 1, 0, 0);
  c.fillStyle = orange;
  for (let i = 0; i < 3; i++) c.fillRect(i * 19, -22, 12, 27);
  c.restore();
  c.fillStyle = '#fff5e3';
  c.letterSpacing = '3px';
  font(26, 'Label');
  if (slug) c.fillText('FORMULA 1', 149, 83);

  const lines = headlines.map(upper);
  let size = season ? 213 : lines.length > 1 ? 125 : 132;
  const limit = season ? 480 : ({
    champions: 528, points: 455, grid: 462, racecraft: 526, penalties: 526,
  })[slug] ?? 552;
  c.letterSpacing = '-2px';
  font(size);
  while (lines.some(line => c.measureText(line).width > limit)) font(--size);
  c.save();
  c.translate(64, season ? 371 : 327 + size * (.35 - .445 * (lines.length - 1)));
  c.transform(1, 0, -.115, 1, 0, 0);
  c.fillStyle = '#fff8eb';
  lines.forEach((line, i) => c.fillText(line, 0, i * size * .89));
  c.restore();

  if (season) {
    c.letterSpacing = '2px';
    font(40);
    c.fillStyle = orange;
    c.fillText(upper(label), 72, 438);
  }
  c.letterSpacing = '0px';
  font(29, 'Label');
  c.fillStyle = '#fff8eb';
  c.fillText('mpalaourg.dev', 72, 569);

  await mkdir(directory, { recursive: true });
  const png = await sharp(canvas.toBuffer('image/png')).png({ compressionLevel: 9, adaptiveFiltering: true }).toBuffer();
  await writeFile(directory + '/share.png', png);
}

// Both languages share the original, text-free guide illustrations.
for (const [panel, [slug]] of covers.entries()) {
  if (panel >= 6 || !slug) continue;
  const directory = 'public/formula/' + slug;
  await mkdir(directory, { recursive: true });
  await sharp(sheet)
    .extract(panelBounds(panel))
    .webp({ quality: 84 })
    .toFile(directory + '/guide.webp');
}

if (!process.argv.includes('--guides-only')) {
  for (const el of [false, true]) {
    for (const [panel, cover] of covers.entries()) await render(cover[0], cover[el ? 2 : 1], panel, el);
    for (const slug of seasons) await render(slug, [slug.slice(0, 4)], -1, el);
  }
}
