// The picture inside an invite's link preview: who it's from, that a seat is saved, and a drawn button. Plain SVG,
// so it can be checked without the function around it. Usernames are the only text that varies, and they're checked
// against USERNAME before they get here, so nothing needs escaping.
export const WIDTH = 1080;
export const HEIGHT = 1260;
export const USERNAME = /^[a-z0-9_]{3,24}$/;

/** Height of a pop-out photo over its width (lib/cutoutPage.ts). The disc fills the bottom square. */
const POP_RATIO = 1.22;
const DISC = 600;
const DISC_TOP = 212;
const LABEL_Y = DISC_TOP + DISC + 4;

const TEXT = '#F8F4EA';
const GOLD = '#E9C987';
const INK = '#10201D';

// How wide each letter of Newsreader Medium is, in thousandths of the type size. The label is sized from these.
const LETTERS: Record<string, number> = {
  a: 474, b: 556, c: 448, d: 566, e: 471, f: 360, g: 507, h: 574, i: 291, j: 261, k: 559, l: 280, m: 848, n: 586,
  o: 534, p: 574, q: 555, r: 411, s: 397, t: 360, u: 553, v: 538, w: 762, x: 519, y: 538, z: 444, _: 410,
};

/** The label's type size and width: as big as it can be while the longest username still fits. */
export function labelSize(username: string): { font: number; width: number } {
  const ems = [...username].reduce((sum, letter) => sum + (LETTERS[letter] ?? 588), 0) / 1000;
  const font = Math.min(116, Math.floor((WIDTH - 260) / ems));
  return { font, width: Math.max(260, Math.round(ems * font) + 112) };
}

export type Photo = { href: string; pop: boolean };

export function cardSvg(username: string, photo: Photo | null): string {
  if (!USERNAME.test(username)) throw new Error('not a username');
  const cx = WIDTH / 2;
  const cy = DISC_TOP + DISC / 2;
  const left = cx - DISC / 2;
  const { font, width } = labelSize(username);
  const height = Math.round(font * 0.62) + 92;
  const x = cx - width / 2;
  const y = LABEL_Y - height / 2;

  const face = !photo
    ? `<circle cx="${cx}" cy="${cy}" r="${DISC / 2}" fill="#0B5F54"/>` +
      `<text x="${cx}" y="${cy + 92}" text-anchor="middle" font-family="Newsreader" font-size="320" fill="${GOLD}">${username[0]}</text>`
    : photo.pop
      ? `<image x="${left}" y="${DISC_TOP + DISC - DISC * POP_RATIO}" width="${DISC}" height="${DISC * POP_RATIO}" href="${photo.href}"/>`
      : `<image x="${left}" y="${DISC_TOP}" width="${DISC}" height="${DISC}" clip-path="url(#disc)" href="${photo.href}"/>`;

  return `<svg xmlns="http://www.w3.org/2000/svg" width="${WIDTH}" height="${HEIGHT}" viewBox="0 0 ${WIDTH} ${HEIGHT}">
<defs>
<linearGradient id="bg" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#0E6F62"/><stop offset="0.55" stop-color="#0A4A42"/><stop offset="1" stop-color="#07332E"/></linearGradient>
<radialGradient id="glow" gradientUnits="userSpaceOnUse" cx="${cx}" cy="${cy}" r="560"><stop offset="0.45" stop-color="#5FD6BF" stop-opacity="0.55"/><stop offset="1" stop-color="#5FD6BF" stop-opacity="0"/></radialGradient>
<linearGradient id="gold" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#F6DFA9"/><stop offset="1" stop-color="#E3BD73"/></linearGradient>
<clipPath id="disc"><circle cx="${cx}" cy="${cy}" r="${DISC / 2}"/></clipPath>
</defs>
<rect width="${WIDTH}" height="${HEIGHT}" fill="url(#bg)"/>
<rect width="${WIDTH}" height="${HEIGHT}" fill="url(#glow)"/>
${face}
<path d="M${cx - 96} ${y + 14}q22 -20 30 -48q14 34 58 48z" fill="#FFFFFF"/>
<rect x="${x}" y="${y}" width="${width}" height="${height}" rx="${Math.min(66, height / 2)}" fill="#FFFFFF"/>
<text x="${cx}" y="${LABEL_Y + font * 0.23}" text-anchor="middle" font-family="Newsreader" font-size="${font}" fill="${INK}">${username}</text>
<text x="${cx}" y="1000" text-anchor="middle" font-family="DM Sans" font-size="58" fill="${TEXT}">saved you a seat</text>
<rect x="60" y="1056" width="${WIDTH - 120}" height="148" rx="74" fill="url(#gold)"/>
<text x="${cx}" y="1149" text-anchor="middle" font-family="DM Sans" font-size="54" fill="${INK}">take your seat</text>
</svg>`;
}
