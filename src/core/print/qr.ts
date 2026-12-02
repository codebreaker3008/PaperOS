import QRCode from 'qrcode';

export interface QRMatrix {
  size: number;
  get(x: number, y: number): boolean;
  version: number;
}

/** QR module matrix (no quiet zone). Error correction M (~15% damage recovery). */
export function qrMatrix(text: string, ecc: 'L' | 'M' | 'Q' | 'H' = 'M'): QRMatrix {
  const qr = QRCode.create(text, { errorCorrectionLevel: ecc });
  const m = qr.modules;
  return { size: m.size, get: (x, y) => !!m.get(y, x), version: qr.version };
}

/**
 * SVG path for the dark modules, in module units. Rendered with
 * `transform="translate(x y) scale(moduleSize)"`. Runs of modules are merged per row.
 */
export function qrPath(m: QRMatrix): string {
  let d = '';
  for (let y = 0; y < m.size; y++) {
    let x = 0;
    while (x < m.size) {
      if (!m.get(x, y)) {
        x++;
        continue;
      }
      let run = 1;
      while (x + run < m.size && m.get(x + run, y)) run++;
      d += `M${x} ${y}h${run}v1h-${run}z`;
      x += run;
    }
  }
  return d;
}

/** Minimum module size (mm) we consider printable and scannable with a phone or webcam. */
export const MIN_MODULE_MM = 0.5;
