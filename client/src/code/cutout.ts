// Finds the person in a photo and returns just their shape. It runs in the photo owner's own browser: the tool is
// downloaded to the photo, so the photo itself never goes to another service. About 20 MB, fetched once when first used.
import wasmLoaderPath from '@mediapipe/tasks-vision/vision_wasm_internal.js?url';
import wasmBinaryPath from '@mediapipe/tasks-vision/vision_wasm_internal.wasm?url';

const MODEL = 'https://storage.googleapis.com/mediapipe-models/image_segmenter/selfie_multiclass_256x256/float32/1/selfie_multiclass_256x256.tflite';
/** The photo is shown to the tool, and the outline worked out, at this size. */
const SIDE = 512;

/** Hears how much of the download is in, from 0 to 1. */
type Progress = (share: number) => void;
const watching = new Set<Progress>();

/** Kept in the browser's own store, because the download is only marked as fresh for an hour. */
async function modelBytes(): Promise<Uint8Array> {
  // the store is missing on plain http pages, such as a test over the home network
  const store = 'caches' in window ? await caches.open('crack-cutout').catch(() => null) : null;
  const kept = await store?.match(MODEL);
  if (kept) return new Uint8Array(await kept.arrayBuffer());
  const got = await fetch(MODEL);
  if (!got.ok || !got.body) throw new Error('The cut-out tool did not download.');
  const total = Number(got.headers.get('content-length')) || 16_371_837;
  const parts: Uint8Array<ArrayBuffer>[] = [];
  let size = 0;
  for (const reader = got.body.getReader(); ; ) {
    const { done, value } = await reader.read();
    if (done) break;
    parts.push(value);
    size += value.length;
    watching.forEach((w) => w(Math.min(1, size / total)));
  }
  const all = new Blob(parts);
  await store?.put(MODEL, new Response(all)).catch(() => {});
  return new Uint8Array(await all.arrayBuffer());
}
async function load() {
  const [{ ImageSegmenter }, modelAssetBuffer] = await Promise.all([import('@mediapipe/tasks-vision'), modelBytes()]);
  return ImageSegmenter.createFromOptions(
    { wasmLoaderPath, wasmBinaryPath },
    { baseOptions: { modelAssetBuffer, delegate: 'CPU' }, runningMode: 'IMAGE', outputConfidenceMasks: true, outputCategoryMask: false },
  );
}
let tool: ReturnType<typeof load> | null = null;

/** Clear every patch that is tiny next to the biggest one, so stray specks don't show. Returns the share of the picture left. */
function dropSpecks(sure: Float32Array, w: number, h: number) {
  const patch = new Int32Array(w * h).fill(-1);
  const sizes: number[] = [];
  for (let start = 0; start < sure.length; start++) {
    if (patch[start] >= 0 || sure[start] < 0.5) continue;
    const id = sizes.length;
    const todo = [start];
    patch[start] = id;
    let size = 0;
    while (todo.length) {
      const i = todo.pop()!;
      size++;
      const x = i % w;
      for (const j of [x > 0 ? i - 1 : -1, x < w - 1 ? i + 1 : -1, i - w, i + w]) {
        if (j < 0 || j >= sure.length || patch[j] >= 0 || sure[j] < 0.5) continue;
        patch[j] = id;
        todo.push(j);
      }
    }
    sizes.push(size);
  }
  const floor = Math.max(0, ...sizes) * 0.04;
  let left = 0;
  for (let i = 0; i < sure.length; i++) {
    if (patch[i] < 0) continue;
    if (sizes[patch[i]] < floor) sure[i] = 0;
    else left++;
  }
  return left / sure.length;
}

/** How sure the tool is that each spot is part of a person, with the photo turned a quarter clockwise (1), back (-1) or not (0). */
function look(finder: Awaited<ReturnType<typeof load>>, photo: HTMLImageElement, turn: number) {
  const view = document.createElement('canvas');
  view.width = view.height = SIDE;
  const g = view.getContext('2d')!;
  g.translate(SIDE / 2, SIDE / 2);
  g.rotate((turn * Math.PI) / 2);
  g.drawImage(photo, -SIDE / 2, -SIDE / 2, SIDE, SIDE);
  const { confidenceMasks } = finder.segment(view);
  const back = confidenceMasks?.[0]; // the first kind is background, the rest are hair, skin, clothes and so on
  if (!back || back.width !== SIDE || back.height !== SIDE) throw new Error('No outline came back.');
  const sure = back.getAsFloat32Array().map((v) => 1 - v);
  confidenceMasks.forEach((m) => m.close());
  return sure;
}

/** The person's shape in solid black on a clear canvas the size of the photo. Throws if it can't: see `cutOutProblem`. */
export async function cutOut(src: string, onProgress?: Progress): Promise<HTMLCanvasElement> {
  const photo = new Image();
  photo.src = src;
  await photo.decode();
  tool ??= load();
  if (onProgress) watching.add(onProgress);
  const finder = await tool
    .catch((e) => {
      tool = null; // let the next try download it again
      throw e;
    })
    .finally(() => onProgress && watching.delete(onProgress));
  // the tool expects people upright, so it also looks with the photo turned each way, for someone lying down
  const sure = new Float32Array(SIDE * SIDE);
  for (const turn of [0, 1, -1]) {
    const seen = look(finder, photo, turn);
    for (let y = 0; y < SIDE; y++) {
      for (let x = 0; x < SIDE; x++) {
        const from = turn === 0 ? y * SIDE + x : turn === 1 ? x * SIDE + (SIDE - 1 - y) : (SIDE - 1 - x) * SIDE + y;
        sure[y * SIDE + x] = Math.max(sure[y * SIDE + x], seen[from]);
      }
    }
  }
  const w = SIDE;
  const h = SIDE;
  if (dropSpecks(sure, w, h) < 0.01) throw new Error('nobody');

  const little = document.createElement('canvas');
  little.width = w;
  little.height = h;
  const lg = little.getContext('2d')!;
  const px = lg.createImageData(w, h);
  sure.forEach((v, i) => (px.data[i * 4 + 3] = v * 255));
  lg.putImageData(px, 0, 0);
  // scaled up softly, then made crisp again, which leaves smooth edges instead of steps
  const out = document.createElement('canvas');
  out.width = photo.naturalWidth;
  out.height = photo.naturalHeight;
  const g = out.getContext('2d')!;
  g.imageSmoothingQuality = 'high';
  g.filter = `blur(${out.width / 320}px)`;
  g.drawImage(little, 0, 0, out.width, out.height);
  const big = g.getImageData(0, 0, out.width, out.height);
  for (let i = 0; i < big.data.length; i += 4) {
    big.data[i] = big.data[i + 1] = big.data[i + 2] = 0;
    big.data[i + 3] = (big.data[i + 3] - 127) * 6 + 127;
  }
  g.putImageData(big, 0, 0);
  return out;
}

export const cutOutProblem = (e: unknown) =>
  e instanceof Error && e.message === 'nobody' ? "Couldn't find a person in this photo." : "The cut-out tool didn't load. Check your connection.";

export const toPng = (c: HTMLCanvasElement) => new Promise<Blob | null>((done) => c.toBlob(done, 'image/png'));
