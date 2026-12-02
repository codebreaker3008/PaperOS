/// <reference lib="webworker" />
import { prepareZXingModule } from 'zxing-wasm/reader';
import wasmUrl from 'zxing-wasm/reader/zxing_reader.wasm?url';
import { detectCodes } from '@/core/optical/decode';

// Load the decoder from our own origin (works offline, no CDN).
prepareZXingModule({
  overrides: {
    locateFile: (path: string, prefix: string) => (path.endsWith('.wasm') ? new URL(wasmUrl, self.location.href).href : prefix + path),
  },
});

export interface VisionRequest {
  id: number;
  data: Uint8ClampedArray;
  width: number;
  height: number;
  imageIndex: number;
  thorough: boolean;
}

self.onmessage = async (e: MessageEvent<VisionRequest>) => {
  const { id, data, width, height, imageIndex, thorough } = e.data;
  try {
    const r = await detectCodes({ data, width, height }, imageIndex, { extraPasses: thorough });
    (self as unknown as Worker).postMessage({ id, ok: true, ...r });
  } catch (err) {
    (self as unknown as Worker).postMessage({ id, ok: false, error: err instanceof Error ? err.message : String(err) });
  }
};
