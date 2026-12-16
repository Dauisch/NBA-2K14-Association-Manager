// Gesichtspunkte (MediaPipe Face Landmarker) im Browser. Wird erst beim ersten Gebrauch geladen:
// Programm (WASM) von jsDelivr, Modell (3,7 MB) von Google. Bilder verlassen den Rechner nicht.
import type { Pt } from '../world/headface';

const WASM = 'https://cdn.jsdelivr.net/npm/@mediapipe/tasks-vision@1.4.0/wasm';
const MODEL = 'https://storage.googleapis.com/mediapipe-models/face_landmarker/face_landmarker/float16/1/face_landmarker.task';
let det: Promise<any> | null = null;

async function detector() {
  det ??= (async () => {
    const { FilesetResolver, FaceLandmarker } = await import('@mediapipe/tasks-vision');
    const fs = await FilesetResolver.forVisionTasks((window as any).__bmMpWasm ?? WASM);
    return FaceLandmarker.createFromOptions(fs, { baseOptions: { modelAssetPath: (window as any).__bmMpModel ?? MODEL }, runningMode: 'IMAGE', numFaces: 1 });
  })().catch(e => { det = null; throw e; });
  return det;
}

/** Gesichtspunkte in Pixeln des Bildes; null = kein Gesicht gefunden */
export async function landmarks(img: HTMLCanvasElement | ImageBitmap | HTMLImageElement): Promise<Pt[] | null> {
  const d = await detector();
  const r = d.detect(img);
  const w = (img as any).width, h = (img as any).height;
  return r.faceLandmarks?.length ? r.faceLandmarks[0].map((p: any) => [p.x * w, p.y * h] as Pt) : null;
}
