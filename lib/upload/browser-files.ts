/** Browser-only helpers for reading dropped folders and taking a picture from a local video. */
import type { FolderEntry } from './folder-plan';

function readAllEntries(reader: FileSystemDirectoryReader): Promise<FileSystemEntry[]> {
  return new Promise((resolve, reject) => {
    const all: FileSystemEntry[] = [];
    // readEntries returns at most 100 entries per call, so it is called until empty
    const next = () =>
      reader.readEntries((batch) => {
        if (batch.length === 0) return resolve(all);
        all.push(...batch);
        next();
      }, reject);
    next();
  });
}

async function walkEntry(entry: FileSystemEntry, parentPath: string, out: FolderEntry<File>[]): Promise<void> {
  const path = parentPath ? `${parentPath}/${entry.name}` : entry.name;
  if (entry.isFile) {
    const file = await new Promise<File>((resolve, reject) => (entry as FileSystemFileEntry).file(resolve, reject));
    out.push({ file, path });
    return;
  }
  for (const child of await readAllEntries((entry as FileSystemDirectoryEntry).createReader())) {
    await walkEntry(child, path, out);
  }
}

/**
 * Entries of a drop that includes at least one folder, or null for a plain file drop.
 * Must be called synchronously inside the drop event: the browser clears the data afterwards.
 */
export function getDroppedFolderEntries(dataTransfer: DataTransfer): FileSystemEntry[] | null {
  const entries = Array.from(dataTransfer.items)
    .map((item) => (item.kind === 'file' ? item.webkitGetAsEntry?.() : null))
    .filter((e): e is FileSystemEntry => Boolean(e));
  return entries.some((e) => e.isDirectory) ? entries : null;
}

export async function readFolderEntries(entries: FileSystemEntry[]): Promise<FolderEntry<File>[]> {
  const out: FolderEntry<File>[] = [];
  for (const entry of entries) await walkEntry(entry, '', out);
  return out;
}

export interface VideoFrame {
  blob: Blob;
  durationSeconds: number | null;
}

const FRAME_MAX_WIDTH = 960;
const FRAME_TIMEOUT_MS = 15000;
/** Points of the video that are compared; identity clips often open and close on an empty background. */
const FRAME_POSITIONS = [0.5, 0.2, 0.35, 0.65, 0.8];

function seekTo(video: HTMLVideoElement, time: number): Promise<void> {
  return new Promise((resolve, reject) => {
    video.addEventListener('seeked', () => resolve(), { once: true });
    video.addEventListener('error', () => reject(new Error('seek failed')), { once: true });
    video.currentTime = time;
  });
}

/**
 * How much detail a frame has: the average difference between neighbouring pixels of a small copy.
 * Empty backgrounds, fades and blurred close-ups score low; full scenes and text score high.
 */
function frameDetail(source: HTMLCanvasElement): number {
  const width = 160;
  const height = Math.max(2, Math.round((source.height / source.width) * width));
  const small = document.createElement('canvas');
  small.width = width;
  small.height = height;
  const ctx = small.getContext('2d', { willReadFrequently: true });
  if (!ctx) return 0;
  ctx.drawImage(source, 0, 0, width, height);
  const { data } = ctx.getImageData(0, 0, width, height);
  const luma = (x: number, y: number) => {
    const i = (y * width + x) * 4;
    return 0.299 * data[i] + 0.587 * data[i + 1] + 0.114 * data[i + 2];
  };
  let sum = 0;
  for (let y = 0; y < height - 1; y++) {
    for (let x = 0; x < width - 1; x++) {
      sum += Math.abs(luma(x, y) - luma(x + 1, y)) + Math.abs(luma(x, y) - luma(x, y + 1));
    }
  }
  return sum / ((width - 1) * (height - 1));
}

/**
 * Takes the most detailed of a few frames from a local video as a JPEG.
 * Returns null when the browser cannot decode the file: the upload goes on without it.
 */
export async function captureVideoFrame(file: File): Promise<VideoFrame | null> {
  const url = URL.createObjectURL(file);
  const video = document.createElement('video');
  video.muted = true;
  video.playsInline = true;
  video.preload = 'auto';

  const capture = async (): Promise<VideoFrame | null> => {
    await new Promise<void>((resolve, reject) => {
      video.addEventListener('loadeddata', () => resolve(), { once: true });
      video.addEventListener('error', () => reject(new Error('decode failed')), { once: true });
      video.src = url;
    });
    if (!video.videoWidth || !Number.isFinite(video.duration)) return null;

    const scale = Math.min(1, FRAME_MAX_WIDTH / video.videoWidth);
    const width = Math.round(video.videoWidth * scale);
    const height = Math.round(video.videoHeight * scale);
    let best: { canvas: HTMLCanvasElement; detail: number } | null = null;

    for (const position of FRAME_POSITIONS) {
      await seekTo(video, video.duration * position);
      const canvas = document.createElement('canvas');
      canvas.width = width;
      canvas.height = height;
      const ctx = canvas.getContext('2d');
      if (!ctx) return null;
      ctx.drawImage(video, 0, 0, width, height);
      const detail = frameDetail(canvas);
      if (!best || detail > best.detail) best = { canvas, detail };
    }

    const blob = await new Promise<Blob | null>((resolve) => best!.canvas.toBlob(resolve, 'image/jpeg', 0.82));
    return blob ? { blob, durationSeconds: Math.max(1, Math.round(video.duration)) } : null;
  };

  let timer: ReturnType<typeof setTimeout> | undefined;
  try {
    return await Promise.race([
      capture(),
      new Promise<null>((resolve) => {
        timer = setTimeout(() => resolve(null), FRAME_TIMEOUT_MS);
      }),
    ]);
  } catch {
    return null;
  } finally {
    clearTimeout(timer);
    video.removeAttribute('src');
    video.load();
    URL.revokeObjectURL(url);
  }
}
