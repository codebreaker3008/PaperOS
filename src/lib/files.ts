/** Browser file helpers: downloads, uploads, images, SVG rasterization. */

export function downloadText(filename: string, content: string, mime = 'text/plain') {
  downloadBlob(filename, new Blob([content], { type: `${mime};charset=utf-8` }));
}

export function downloadBlob(filename: string, blob: Blob) {
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  a.rel = 'noopener';
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 2000);
}

export function readFileText(file: File, maxBytes = 10 * 1024 * 1024): Promise<string> {
  if (file.size > maxBytes) return Promise.reject(new Error(`“${file.name}” is ${(file.size / 1024 / 1024).toFixed(1)} MB; the limit is ${maxBytes / 1024 / 1024} MB.`));
  return file.text();
}

export function svgDataUrl(svg: string): string {
  return 'data:image/svg+xml;charset=utf-8,' + encodeURIComponent(svg);
}

const MAX_SCAN_DIM = 2600;

/** Decodes an image file/blob into ImageData, downscaling very large photos. */
export async function imageDataFromBlob(blob: Blob, maxDim = MAX_SCAN_DIM): Promise<{ data: ImageData; blob: Blob }> {
  if (!/^image\/(png|jpe?g|webp|gif|bmp)$/.test(blob.type) && blob.type !== '') throw new Error('Please choose a PNG, JPEG or WebP image.');
  if (blob.size > 25 * 1024 * 1024) throw new Error('The image is larger than 25 MB.');
  const bmp = await createImageBitmap(blob).catch(() => {
    throw new Error('The image could not be decoded.');
  });
  const scale = Math.min(1, maxDim / Math.max(bmp.width, bmp.height));
  const w = Math.round(bmp.width * scale);
  const h = Math.round(bmp.height * scale);
  const canvas = document.createElement('canvas');
  canvas.width = w;
  canvas.height = h;
  const ctx = canvas.getContext('2d', { willReadFrequently: true })!;
  ctx.drawImage(bmp, 0, 0, w, h);
  bmp.close();
  const stored = await new Promise<Blob>((res) => canvas.toBlob((b) => res(b ?? blob), 'image/jpeg', 0.88));
  return { data: ctx.getImageData(0, 0, w, h), blob: stored };
}

/** Rasterizes an SVG (in mm) to PNG at the given DPI. */
export async function svgToPng(svg: string, widthMM: number, heightMM: number, dpi = 300): Promise<Blob> {
  const img = new Image();
  img.decoding = 'async';
  img.src = svgDataUrl(svg);
  await img.decode();
  const w = Math.round((widthMM / 25.4) * dpi);
  const h = Math.round((heightMM / 25.4) * dpi);
  const canvas = document.createElement('canvas');
  canvas.width = w;
  canvas.height = h;
  const ctx = canvas.getContext('2d')!;
  ctx.fillStyle = '#fff';
  ctx.fillRect(0, 0, w, h);
  ctx.drawImage(img, 0, 0, w, h);
  return new Promise((res, rej) => canvas.toBlob((b) => (b ? res(b) : rej(new Error('PNG export failed'))), 'image/png'));
}

/** Renders pages into the hidden print root and opens the browser print dialog. */
export function printPages(pages: Array<{ svg: string; widthMM: number; heightMM: number }>) {
  let root = document.getElementById('print-root');
  if (!root) {
    root = document.createElement('div');
    root.id = 'print-root';
    document.body.appendChild(root);
  }
  root.replaceChildren(
    ...pages.map((p) => {
      const div = document.createElement('div');
      div.className = 'print-page';
      const img = document.createElement('img');
      img.src = svgDataUrl(p.svg);
      img.style.width = `${p.widthMM}mm`;
      img.style.height = `${p.heightMM}mm`;
      img.alt = '';
      div.appendChild(img);
      return div;
    }),
  );
  const imgs = Array.from(root.querySelectorAll('img'));
  Promise.all(imgs.map((i) => i.decode().catch(() => undefined))).then(() => window.print());
}

export function formatBytes(n: number): string {
  if (n < 1024) return `${n} B`;
  if (n < 1024 * 1024) return `${(n / 1024).toFixed(1)} KB`;
  return `${(n / 1024 / 1024).toFixed(1)} MB`;
}

export function formatDuration(ms: number): string {
  if (ms < 1000) return `${Math.round(ms)} ms`;
  return `${(ms / 1000).toFixed(ms < 10_000 ? 2 : 1)} s`;
}

export function timeAgo(iso: string): string {
  const d = (Date.now() - Date.parse(iso)) / 1000;
  if (!Number.isFinite(d)) return '';
  if (d < 45) return 'just now';
  if (d < 3600) return `${Math.round(d / 60)} min ago`;
  if (d < 86400) return `${Math.round(d / 3600)} h ago`;
  if (d < 86400 * 30) return `${Math.round(d / 86400)} d ago`;
  return new Date(iso).toLocaleDateString();
}
