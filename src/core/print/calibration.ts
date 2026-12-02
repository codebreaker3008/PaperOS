import { encodeCard } from '../optical/payload';
import { qrMatrix, qrPath } from './qr';
import { PAPER, type PaperSize } from './geometry';

/** Calibration page: one code per size. Scanning it reports which sizes your camera reads. */
export const CALIBRATION_SIZES = [16, 20, 25, 30, 40];

export function calibrationPage(paper: PaperSize = 'A4'): string {
  const P = PAPER[paper];
  let b = `<rect width="100%" height="100%" fill="#fff"/>`;
  b += `<text x="15" y="22" font-family="Space Grotesk, Arial, sans-serif" font-size="7" font-weight="700">PaperOS calibration page</text>`;
  b += `<text x="15" y="30" font-family="Inter, Arial, sans-serif" font-size="3.4" fill="#444">Print at 100% scale (no “fit to page”). Measure the 100 mm ruler, then scan this page in Scan &amp; Compile.</text>`;
  b += `<text x="15" y="35" font-family="Inter, Arial, sans-serif" font-size="3.4" fill="#444">The scan reports which code sizes your camera reads at your usual distance. Cards use 40 mm codes; sheets use 29 mm.</text>`;
  // ruler
  b += `<g transform="translate(15 44)"><rect width="100" height="0.4" fill="#000"/>`;
  for (let k = 0; k <= 100; k += 10) b += `<rect x="${k}" y="-${k % 50 === 0 ? 4 : 2.5}" width="0.3" height="${k % 50 === 0 ? 4 : 2.5}" fill="#000"/><text x="${k}" y="5" font-size="2.4" text-anchor="middle" font-family="Inter, Arial">${k}</text>`;
  b += `</g>`;
  let x = 15;
  let y = 62;
  for (const s of CALIBRATION_SIZES) {
    if (x + s > P.width - 15) {
      x = 15;
      y += 52;
    }
    const m = qrMatrix(encodeCard({ instruction: { id: `cal${s}`, op: 'START', args: {} } }));
    const mm = s / (m.size + 4);
    b += `<rect x="${x}" y="${y}" width="${s}" height="${s}" fill="#fff" stroke="#ddd" stroke-width="0.2"/><path transform="translate(${x + 2 * mm} ${y + 2 * mm}) scale(${mm})" d="${qrPath(m)}"/>`;
    b += `<text x="${x}" y="${y + s + 5}" font-family="IBM Plex Mono, monospace" font-size="3">${s} mm · ${mm.toFixed(2)} mm modules</text>`;
    x += s + 14;
  }
  return `<svg xmlns="http://www.w3.org/2000/svg" width="${P.width}mm" height="${P.height}mm" viewBox="0 0 ${P.width} ${P.height}">${b}</svg>`;
}
