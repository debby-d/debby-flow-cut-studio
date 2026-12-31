import type { AspectRatio, MediaAsset } from "../types";

export function uid(prefix = "id"): string {
  return typeof crypto !== "undefined" && "randomUUID" in crypto ? crypto.randomUUID() : `${prefix}_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 8)}`;
}

export function formatTimecode(seconds: number): string {
  const safe = Math.max(0, Number.isFinite(seconds) ? seconds : 0);
  const mins = Math.floor(safe / 60);
  const secs = Math.floor(safe % 60);
  const tenths = Math.floor((safe % 1) * 10);
  return `${String(mins).padStart(2, "0")}:${String(secs).padStart(2, "0")}.${tenths}`;
}

export function getExportDimensions(aspectRatio: AspectRatio, resolution: "720p" | "1080p"): { width: number; height: number } {
  const scale = resolution === "1080p" ? 1 : 2 / 3;
  if (aspectRatio === "9:16") {
    return {
      width: Math.round((1080 * scale) / 2) * 2,
      height: Math.round((1920 * scale) / 2) * 2,
    };
  }
  if (aspectRatio === "1:1") {
    const size = Math.round((1080 * scale) / 2) * 2;
    return { width: size, height: size };
  }
  return {
    width: Math.round((1920 * scale) / 2) * 2,
    height: Math.round((1080 * scale) / 2) * 2,
  };
}

/**
 * Resize and convert an uploaded image file to a clean JPEG/WebP data URL
 * so API payloads stay fast and IndexedDB stays responsive.
 */
export async function processImageFile(file: File, maxDimension = 1600): Promise<MediaAsset> {
  const rawUrl = await new Promise<string>((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(String(reader.result));
    reader.onerror = () => reject(new Error(`Could not read ${file.name}`));
    reader.readAsDataURL(file);
  });

  const img = await new Promise<HTMLImageElement>((resolve, reject) => {
    const el = new Image();
    el.onload = () => resolve(el);
    el.onerror = () => reject(new Error(`Invalid image file: ${file.name}`));
    el.src = rawUrl;
  });

  let width = img.naturalWidth || 1280;
  let height = img.naturalHeight || 720;
  if (width > maxDimension || height > maxDimension) {
    const ratio = Math.min(maxDimension / width, maxDimension / height);
    width = Math.round(width * ratio);
    height = Math.round(height * ratio);
  }

  const canvas = document.createElement("canvas");
  canvas.width = width;
  canvas.height = height;
  const ctx = canvas.getContext("2d");
  if (!ctx) throw new Error("Canvas context unavailable.");
  ctx.drawImage(img, 0, 0, width, height);

  const mimeType = file.type === "image/png" ? "image/png" : "image/jpeg";
  const dataUrl = canvas.toDataURL(mimeType, 0.88);

  return {
    id: uid("img"),
    name: file.name,
    mimeType,
    dataUrl,
    width,
    height,
  };
}

/**
 * Convert a URL (including relative local demo images or data URLs) into a compact base64 JPEG
 * payload suitable for /api/analyze.
 */
export async function imageUrlToApiPayload(dataUrl: string, maxDimension = 1024): Promise<{ mimeType: string; base64: string }> {
  const img = await new Promise<HTMLImageElement>((resolve, reject) => {
    const el = new Image();
    el.crossOrigin = "anonymous";
    el.onload = () => resolve(el);
    el.onerror = () => reject(new Error("Could not load image for analysis."));
    el.src = dataUrl;
  });

  let width = img.naturalWidth || 1024;
  let height = img.naturalHeight || 576;
  if (width > maxDimension || height > maxDimension) {
    const ratio = Math.min(maxDimension / width, maxDimension / height);
    width = Math.round(width * ratio);
    height = Math.round(height * ratio);
  }

  const canvas = document.createElement("canvas");
  canvas.width = width;
  canvas.height = height;
  const ctx = canvas.getContext("2d");
  if (!ctx) throw new Error("Canvas context unavailable.");
  ctx.drawImage(img, 0, 0, width, height);

  const compressedUrl = canvas.toDataURL("image/jpeg", 0.82);
  const base64 = compressedUrl.split(",")[1] || "";
  return { mimeType: "image/jpeg", base64 };
}

/**
 * Convert a data URL (`data:audio/wav;base64,...`) to an ArrayBuffer.
 */
export function dataUrlToArrayBuffer(dataUrl: string): ArrayBuffer {
  const base64 = dataUrl.includes(",") ? dataUrl.split(",")[1] : dataUrl;
  const binary = atob(base64);
  const len = binary.length;
  const bytes = new Uint8Array(len);
  for (let i = 0; i < len; i++) {
    bytes[i] = binary.charCodeAt(i);
  }
  return bytes.buffer;
}

/**
 * Decode a WAV data URL via Web Audio API to obtain the exact spoken duration in seconds.
 */
export async function measureAudioDuration(dataUrl: string): Promise<number> {
  const AudioCtx = window.AudioContext || (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
  if (!AudioCtx) return 4;

  const ctx = new AudioCtx();
  try {
    const buffer = dataUrlToArrayBuffer(dataUrl);
    const decoded = await ctx.decodeAudioData(buffer);
    return Math.max(0.8, Number(decoded.duration.toFixed(2)));
  } finally {
    await ctx.close().catch(() => undefined);
  }
}

export function estimateNarrationDuration(text: string): number {
  const words = text.trim().split(/\s+/).filter(Boolean).length;
  if (words === 0) return 4;
  return Math.max(3, Math.min(14, Number((words / 2.4 + 0.8).toFixed(1))));
}
