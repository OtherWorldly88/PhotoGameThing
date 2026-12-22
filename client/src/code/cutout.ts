// Finds the person in a photo and returns just their shape. It runs in the photo owner's own browser: the tool is
// downloaded to the photo, so the photo itself never goes to another service. About 30 MB, fetched once when first used.
import wasmLoaderPath from '@mediapipe/tasks-vision/vision_wasm_internal.js?url';
import wasmBinaryPath from '@mediapipe/tasks-vision/vision_wasm_internal.wasm?url';

const MODEL = 'https://storage.googleapis.com/mediapipe-models/image_segmenter/selfie_multiclass_256x256/float32/1/selfie_multiclass_256x256.tflite';
const SIDE = 256;

/** Kept in the browser's own store, because the download is only marked as fresh for an hour. */
async function modelBytes(): Promise<Uint8Array> {
  const store = await caches.open('crack-cutout').catch(() => null);
  const kept = await store?.match(MODEL);
  if (kept) return new Uint8Array(await kept.arrayBuffer());
  const got = await fetch(MODEL);
  if (!got.ok) throw new Error('The cut-out tool did not download.');
  await store?.put(MODEL, got.clone()).catch(() => {});
  return new Uint8Array(await got.arrayBuffer());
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

/** The person's shape in solid black on a clear canvas the size of the photo. Throws a message for the player if it can't. */
export async function cutOut(src: string): Promise<HTMLCanvasElement> {
  const photo = new Image();
  photo.src = src;
  await photo.decode();
  tool ??= load();
  const finder = await tool.catch((e) => {
    tool = null; // let the next try download it again
    throw e;
  });
  const { confidenceMasks } = finder.segment(photo);
  const back = confidenceMasks?.[0]; // the first kind is background, the rest are hair, skin, clothes and so on
  if (!back) throw new Error('No outline came back.');
  const { width: w, height: h } = back;
  const sure = back.getAsFloat32Array().map((v) => 1 - v);
  confidenceMasks.forEach((m) => m.close());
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
  g.filter = `blur(${(out.width / SIDE) * 0.8}px)`;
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
