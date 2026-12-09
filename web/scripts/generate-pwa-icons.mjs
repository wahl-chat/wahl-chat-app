// Renders the installed-app icons for both environments from app/icon.svg.
// The outputs are committed; rerun after the logo changes:
//   cd web && node scripts/generate-pwa-icons.mjs
import { copyFile, mkdir, readFile } from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import sharp from 'sharp';

const WEB_DIR = path.join(path.dirname(fileURLToPath(import.meta.url)), '..');
const OUT_DIR = path.join(WEB_DIR, 'public', 'pwa');

const source = await readFile(path.join(WEB_DIR, 'app', 'icon.svg'), 'utf8');
// The file wraps the mark in an outer <svg> with a colour-scheme <style>; only
// the two paths are wanted.
const LOGO_PATHS = source.match(/<path[^>]*><\/path>/g)?.join('');
if (!LOGO_PATHS) throw new Error('No paths found in app/icon.svg');
const LOGO_WIDTH = 349;
const LOGO_HEIGHT = 350;

const DEV_FILL = '#F59E0B';

/**
 * One icon on a 100×100 canvas.
 * - `rounded`: a white tile with rounded corners, for places that show the
 *   icon as it is (desktop app windows, "any" icons).
 * - `logo`: the mark's share of the canvas width. Maskable icons keep it
 *   inside the 80% safe circle, since launchers crop to their own shape.
 * The dev build lifts the mark and puts an amber DEV pill under it, so a dev
 * install never passes for the real app on a home screen.
 */
function iconSvg({ rounded, logo, dev }) {
  const width = logo * 100;
  const height = (width * LOGO_HEIGHT) / LOGO_WIDTH;
  const centerY = dev ? 44 : 50;
  const x = 50 - width / 2;
  const y = centerY - height / 2;
  const scale = width / LOGO_WIDTH;
  const pillWidth = rounded ? 46 : 40;
  const pillHeight = rounded ? 16 : 14;
  const pillY = y + height - pillHeight / 3;

  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 100 100">
  <rect width="100" height="100" rx="${rounded ? 22 : 0}" fill="#fff"/>
  <g transform="translate(${x} ${y}) scale(${scale})">${LOGO_PATHS}</g>
  ${
    dev
      ? `<rect x="${50 - pillWidth / 2}" y="${pillY}" width="${pillWidth}" height="${pillHeight}" rx="${pillHeight / 2}" fill="${DEV_FILL}"/>
  <text x="50" y="${pillY + pillHeight / 2}" dominant-baseline="central" text-anchor="middle" font-family="Helvetica, Arial, sans-serif" font-weight="700" font-size="${pillHeight * 0.72}" fill="#000">DEV</text>`
      : ''
  }
</svg>`;
}

const VARIANTS = [
  { file: 'icon-192.png', size: 192, rounded: true, logo: 0.66 },
  { file: 'icon-512.png', size: 512, rounded: true, logo: 0.66 },
  { file: 'maskable-192.png', size: 192, rounded: false, logo: 0.54 },
  { file: 'maskable-512.png', size: 512, rounded: false, logo: 0.54 },
  // iOS draws its own rounded corners and fills transparency with black.
  { file: 'apple-touch-icon.png', size: 180, rounded: false, logo: 0.66 },
];

for (const env of ['prod', 'dev']) {
  const dir = path.join(OUT_DIR, env);
  await mkdir(dir, { recursive: true });
  for (const { file, size, rounded, logo } of VARIANTS) {
    const svg = iconSvg({ rounded, logo, dev: env === 'dev' });
    await sharp(Buffer.from(svg), { density: (72 * size) / 100 })
      .resize(size, size)
      .png()
      .toFile(path.join(dir, file));
    console.log(`${env}/${file}`);
  }
}

// iOS asks the site root for these when a page links no apple-touch-icon (a
// tab loaded before a deploy, a page outside the app layout). Only prod's
// mark: a dev page always links its own badged icon, which wins.
for (const file of [
  'apple-touch-icon.png',
  'apple-touch-icon-precomposed.png',
]) {
  await copyFile(
    path.join(OUT_DIR, 'prod', 'apple-touch-icon.png'),
    path.join(WEB_DIR, 'public', file),
  );
  console.log(file);
}

// The small status bar icon of an Android push: Android keeps only the alpha
// channel, so the whole mark in one colour on transparency. Same in both
// environments: the notification's large icon already says which app it is.
const BADGE_SIZE = 96;
const badgeLogo = 0.84 * 100;
const badgeSvg = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 100 100">
  <g transform="translate(${50 - badgeLogo / 2} ${50 - (badgeLogo * LOGO_HEIGHT) / LOGO_WIDTH / 2}) scale(${badgeLogo / LOGO_WIDTH})">${LOGO_PATHS.replace(/fill="[^"]*"/g, 'fill="#fff"')}</g>
</svg>`;
await sharp(Buffer.from(badgeSvg), { density: (72 * BADGE_SIZE) / 100 })
  .resize(BADGE_SIZE, BADGE_SIZE)
  .png()
  .toFile(path.join(OUT_DIR, 'badge-96.png'));
console.log('badge-96.png');
