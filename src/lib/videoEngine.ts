import type { CaptionStyle, ColorGrade, ExportOptions, Scene } from "../types";
import { dataUrlToArrayBuffer, getExportDimensions } from "./mediaUtils";

export interface TimelineEntry {
  scene: Scene;
  index: number;
  startSec: number;
  endSec: number;
  durationSec: number;
}

export function buildTimeline(scenes: Scene[]): { entries: TimelineEntry[]; totalDuration: number } {
  const entries: TimelineEntry[] = [];
  let cursor = 0;
  scenes.forEach((scene, index) => {
    const durationSec = Math.max(1.5, Number(scene.durationSec || 4));
    entries.push({
      scene,
      index,
      startSec: cursor,
      endSec: cursor + durationSec,
      durationSec,
    });
    cursor += durationSec;
  });
  return { entries, totalDuration: cursor };
}

function getGradeFilter(grade: ColorGrade, scene: Scene): string {
  const adj = scene.adjustments;
  let b = adj.brightness;
  let c = adj.contrast;
  let s = adj.saturation;
  let sepia = 0;
  let hue = 0;

  if (grade === "warm-cinema") {
    b *= 1.02;
    c *= 1.08;
    s *= 1.04;
    sepia = 0.14;
  } else if (grade === "cool-slate") {
    c *= 1.09;
    s *= 0.88;
    hue = -8;
  } else if (grade === "vivid") {
    c *= 1.12;
    s *= 1.26;
  } else if (grade === "noir") {
    c *= 1.22;
    s = 0;
  }

  return `brightness(${b.toFixed(2)}) contrast(${c.toFixed(2)}) saturate(${s.toFixed(2)}) sepia(${sepia.toFixed(2)}) hue-rotate(${hue}deg)`;
}

function wrapTextLines(ctx: CanvasRenderingContext2D, text: string, maxWidth: number): string[] {
  const words = text.trim().split(/\s+/).filter(Boolean);
  if (words.length === 0) return [];
  const lines: string[] = [];
  let current = words[0];

  for (let i = 1; i < words.length; i++) {
    const candidate = `${current} ${words[i]}`;
    if (ctx.measureText(candidate).width <= maxWidth) {
      current = candidate;
    } else {
      lines.push(current);
      current = words[i];
    }
  }
  lines.push(current);
  return lines;
}

function easeInOutSine(t: number): number {
  return -(Math.cos(Math.PI * t) - 1) / 2;
}

export function drawSceneFrame(
  ctx: CanvasRenderingContext2D,
  img: HTMLImageElement | undefined,
  scene: Scene,
  width: number,
  height: number,
  progress: number, // 0..1 inside the scene
  alpha: number,
  options: {
    showCaptions: boolean;
    showHeadlines: boolean;
    captionStyle: CaptionStyle;
  }
): void {
  if (alpha <= 0.005) return;

  ctx.save();
  ctx.globalAlpha = Math.max(0, Math.min(1, alpha));

  if (scene.frameType === "title-card") {
    // Draw softly blurred, darkened backdrop from matched image
    if (img && img.naturalWidth > 0 && img.naturalHeight > 0) {
      const imgRatio = img.naturalWidth / img.naturalHeight;
      const canvasRatio = width / height;
      let drawW = width;
      let drawH = height;
      if (imgRatio > canvasRatio) {
        drawH = height * 1.12;
        drawW = drawH * imgRatio;
      } else {
        drawW = width * 1.12;
        drawH = drawW / imgRatio;
      }
      ctx.filter = "blur(18px) brightness(0.42) saturate(0.85)";
      ctx.drawImage(img, (width - drawW) / 2, (height - drawH) / 2, drawW, drawH);
      ctx.filter = "none";
    } else {
      ctx.fillStyle = "#0F1216";
      ctx.fillRect(0, 0, width, height);
    }

    const wash = ctx.createLinearGradient(0, 0, 0, height);
    wash.addColorStop(0, "rgba(11, 13, 16, 0.45)");
    wash.addColorStop(0.5, "rgba(11, 13, 16, 0.58)");
    wash.addColorStop(1, "rgba(11, 13, 16, 0.78)");
    ctx.fillStyle = wash;
    ctx.fillRect(0, 0, width, height);

    const cardTitle = scene.headline?.trim() || scene.narration?.trim().slice(0, 42) || "";
    if (cardTitle) {
      const enter = Math.min(1, progress / 0.22);
      const fontSize = Math.max(22, Math.round(Math.min(width, height) * 0.068));
      ctx.save();
      ctx.globalAlpha *= enter;
      ctx.font = `600 ${fontSize}px "Plus Jakarta Sans", system-ui, sans-serif`;
      ctx.textAlign = "center";
      ctx.textBaseline = "middle";
      const lines = wrapTextLines(ctx, cardTitle, width * 0.8).slice(0, 3);
      const lh = fontSize * 1.24;
      const startY = height * 0.46 - ((lines.length - 1) * lh) / 2;

      ctx.fillStyle = "#E5A93C";
      ctx.fillRect(width / 2 - 22, startY - fontSize * 0.9, 44, 2);

      ctx.fillStyle = "#F5F7FA";
      lines.forEach((line, i) => {
        ctx.fillText(line, width / 2, startY + i * lh + (1 - enter) * 8);
      });
      ctx.restore();
    }
  } else if (img && img.naturalWidth > 0 && img.naturalHeight > 0) {
    const eased = easeInOutSine(Math.max(0, Math.min(1, progress)));
    const baseZoom = Math.max(1.0, scene.adjustments.zoomScale || 1.08);
    let scale = baseZoom;
    let panX = 0;
    let panY = 0;

    if (scene.motionPreset === "zoom-in") {
      scale = 1.0 + (baseZoom - 0.94) * (0.15 + eased * 0.85);
    } else if (scene.motionPreset === "zoom-out") {
      scale = baseZoom + 0.08 - eased * 0.1;
    } else if (scene.motionPreset === "pan-left") {
      scale = Math.max(1.1, baseZoom);
      panX = (0.5 - eased) * 0.07;
    } else if (scene.motionPreset === "pan-right") {
      scale = Math.max(1.1, baseZoom);
      panX = (eased - 0.5) * 0.07;
    } else {
      scale = Math.max(1.0, baseZoom * 0.98);
    }

    const imgRatio = img.naturalWidth / img.naturalHeight;
    const canvasRatio = width / height;
    let drawW = width;
    let drawH = height;

    if (imgRatio > canvasRatio) {
      drawH = height * scale;
      drawW = drawH * imgRatio;
    } else {
      drawW = width * scale;
      drawH = drawW / imgRatio;
    }

    const overflowX = Math.max(0, drawW - width);
    const overflowY = Math.max(0, drawH - height);

    const focusX = Math.max(-1, Math.min(1, scene.adjustments.focusX || 0));
    const focusY = Math.max(-1, Math.min(1, scene.adjustments.focusY || 0));

    const offsetX = -overflowX / 2 - focusX * (overflowX / 2) + panX * width;
    const offsetY = -overflowY / 2 - focusY * (overflowY / 2) + panY * height;

    const clampedX = Math.max(-overflowX, Math.min(0, offsetX));
    const clampedY = Math.max(-overflowY, Math.min(0, offsetY));

    ctx.filter = getGradeFilter(scene.colorGrade, scene);
    ctx.drawImage(img, clampedX, clampedY, drawW, drawH);
    ctx.filter = "none";

    // Optional manual warmth wash
    if (scene.adjustments.warmth > 0.01) {
      ctx.fillStyle = `rgba(229, 158, 60, ${Math.min(0.28, scene.adjustments.warmth).toFixed(3)})`;
      ctx.fillRect(0, 0, width, height);
    }

    // Subtle cinema vignette
    const vignette = Math.max(0, Math.min(0.75, scene.adjustments.vignette ?? 0.22));
    if (vignette > 0.01) {
      const grad = ctx.createRadialGradient(
        width / 2,
        height / 2,
        Math.min(width, height) * 0.28,
        width / 2,
        height / 2,
        Math.hypot(width, height) * 0.62
      );
      grad.addColorStop(0, "rgba(0,0,0,0)");
      grad.addColorStop(1, `rgba(6,7,10,${vignette.toFixed(3)})`);
      ctx.fillStyle = grad;
      ctx.fillRect(0, 0, width, height);
    }
  } else {
    ctx.fillStyle = "#12151A";
    ctx.fillRect(0, 0, width, height);
  }

  // Headline overlay (gentle fade-in at scene start, skip on dedicated title-card frames)
  const headlineText = scene.headline?.trim();
  if (scene.frameType !== "title-card" && options.showHeadlines && headlineText && progress < 0.72) {
    const enter = Math.min(1, progress / 0.14);
    const exit = progress > 0.56 ? Math.max(0, (0.72 - progress) / 0.16) : 1;
    const hAlpha = enter * exit;
    const fontSize = Math.max(18, Math.round(Math.min(width, height) * 0.056));
    const yPos = Math.round(height * (width < height ? 0.14 : 0.12));

    ctx.save();
    ctx.globalAlpha *= hAlpha;
    const topScrim = ctx.createLinearGradient(0, 0, 0, height * 0.28);
    topScrim.addColorStop(0, "rgba(8, 10, 14, 0.55)");
    topScrim.addColorStop(1, "rgba(8, 10, 14, 0)");
    ctx.fillStyle = topScrim;
    ctx.fillRect(0, 0, width, height * 0.28);

    ctx.font = `600 ${fontSize}px "Plus Jakarta Sans", system-ui, sans-serif`;
    ctx.textAlign = "center";
    ctx.textBaseline = "middle";
    ctx.fillStyle = "#F5F7FA";
    ctx.shadowColor = "rgba(0,0,0,0.45)";
    ctx.shadowBlur = Math.round(fontSize * 0.45);
    ctx.fillText(headlineText, width / 2, yPos + (1 - enter) * 10);
    ctx.restore();
  }

  // Bottom caption scrim + narration subtitle
  const narrationText = scene.narration?.trim();
  if (options.showCaptions && narrationText) {
    const bottomScrim = ctx.createLinearGradient(0, height * 0.64, 0, height);
    bottomScrim.addColorStop(0, "rgba(8, 10, 14, 0)");
    bottomScrim.addColorStop(1, "rgba(8, 10, 14, 0.78)");
    ctx.fillStyle = bottomScrim;
    ctx.fillRect(0, height * 0.64, width, height * 0.36);

    const isPortrait = width < height;
    const fontSize =
      options.captionStyle === "bold"
        ? Math.max(15, Math.round(Math.min(width, height) * (isPortrait ? 0.044 : 0.042)))
        : options.captionStyle === "minimal"
          ? Math.max(12, Math.round(Math.min(width, height) * 0.03))
          : Math.max(13, Math.round(Math.min(width, height) * (isPortrait ? 0.036 : 0.034)));

    const maxTextWidth = width * (isPortrait ? 0.84 : 0.78);
    ctx.font = `${options.captionStyle === "bold" ? 700 : 500} ${fontSize}px "DM Sans", system-ui, sans-serif`;
    ctx.textAlign = "center";
    ctx.textBaseline = "middle";

    const lines = wrapTextLines(ctx, narrationText, maxTextWidth).slice(0, 3);
    const lineHeight = fontSize * 1.38;
    const blockHeight = lines.length * lineHeight;
    const baseBottom = height - Math.round(height * (isPortrait ? 0.11 : 0.085));
    const startY = baseBottom - blockHeight + lineHeight / 2;

    if (options.captionStyle === "cinema") {
      ctx.fillStyle = "#F5F7FA";
      ctx.shadowColor = "rgba(0,0,0,0.6)";
      ctx.shadowBlur = Math.round(fontSize * 0.35);
      lines.forEach((line, i) => {
        ctx.fillText(line, width / 2, startY + i * lineHeight);
      });
    } else if (options.captionStyle === "bold") {
      lines.forEach((line, i) => {
        const y = startY + i * lineHeight;
        ctx.lineWidth = Math.max(3, fontSize * 0.18);
        ctx.strokeStyle = "rgba(10, 12, 16, 0.9)";
        ctx.lineJoin = "round";
        ctx.strokeText(line, width / 2, y);
        ctx.fillStyle = "#F8FAFC";
        ctx.fillText(line, width / 2, y);
      });
    } else {
      const padX = fontSize * 0.65;
      const padY = fontSize * 0.36;
      const widest = Math.max(...lines.map((l) => ctx.measureText(l).width), 0);
      const boxW = widest + padX * 2;
      const boxH = blockHeight + padY * 1.6;
      const boxX = (width - boxW) / 2;
      const boxY = startY - lineHeight / 2 - padY * 0.8;
      ctx.fillStyle = "rgba(11, 13, 16, 0.72)";
      ctx.beginPath();
      ctx.roundRect(boxX, boxY, boxW, boxH, 8);
      ctx.fill();
      ctx.fillStyle = "#F1F3F5";
      lines.forEach((line, i) => {
        ctx.fillText(line, width / 2, startY + i * lineHeight);
      });
    }
  }

  ctx.restore();
}

export function renderTimelineAtTime(
  ctx: CanvasRenderingContext2D,
  entries: TimelineEntry[],
  imageCache: Map<string, HTMLImageElement>,
  timeSec: number,
  width: number,
  height: number,
  options: {
    showCaptions: boolean;
    showHeadlines: boolean;
    captionStyle: CaptionStyle;
  }
): { activeIndex: number } {
  ctx.fillStyle = "#080A0D";
  ctx.fillRect(0, 0, width, height);

  if (entries.length === 0) return { activeIndex: -1 };

  const safeTime = Math.max(0, timeSec);
  let active = entries[entries.length - 1];
  for (const entry of entries) {
    if (safeTime >= entry.startSec && safeTime < entry.endSec) {
      active = entry;
      break;
    }
  }

  const localTime = Math.max(0, safeTime - active.startSec);
  const progress = Math.min(1, localTime / active.durationSec);
  const transitionDur = Math.min(0.65, active.durationSec * 0.2);

  // Incoming transition from previous scene
  if (active.index > 0 && active.scene.transition !== "cut" && localTime < transitionDur) {
    const prev = entries[active.index - 1];
    const t = localTime / transitionDur;

    if (active.scene.transition === "crossfade") {
      drawSceneFrame(ctx, imageCache.get(prev.scene.imageUrl), prev.scene, width, height, 1, 1, options);
      drawSceneFrame(ctx, imageCache.get(active.scene.imageUrl), active.scene, width, height, progress, t, options);
      return { activeIndex: active.index };
    }

    if (active.scene.transition === "fade-black") {
      if (t < 0.5) {
        drawSceneFrame(ctx, imageCache.get(prev.scene.imageUrl), prev.scene, width, height, 1, 1 - t * 2, options);
      } else {
        drawSceneFrame(
          ctx,
          imageCache.get(active.scene.imageUrl),
          active.scene,
          width,
          height,
          progress,
          (t - 0.5) * 2,
          options
        );
      }
      return { activeIndex: active.index };
    }
  }

  drawSceneFrame(ctx, imageCache.get(active.scene.imageUrl), active.scene, width, height, progress, 1, options);
  return { activeIndex: active.index };
}

export function loadImageCached(url: string, cache: Map<string, HTMLImageElement>): Promise<HTMLImageElement> {
  const existing = cache.get(url);
  if (existing && existing.complete && existing.naturalWidth > 0) {
    return Promise.resolve(existing);
  }
  return new Promise((resolve, reject) => {
    const img = new Image();
    img.crossOrigin = "anonymous";
    img.onload = () => {
      cache.set(url, img);
      resolve(img);
    };
    img.onerror = () => reject(new Error(`Failed to load frame: ${url}`));
    img.src = url;
  });
}

function pickSupportedMimeType(): { mimeType: string; extension: string } {
  const candidates = [
    { mimeType: "video/mp4;codecs=avc1,mp4a.40.2", extension: "mp4" },
    { mimeType: "video/mp4", extension: "mp4" },
    { mimeType: "video/webm;codecs=vp9,opus", extension: "webm" },
    { mimeType: "video/webm;codecs=vp8,opus", extension: "webm" },
    { mimeType: "video/webm", extension: "webm" },
  ];
  for (const c of candidates) {
    if (typeof MediaRecorder !== "undefined" && MediaRecorder.isTypeSupported(c.mimeType)) {
      return c;
    }
  }
  return { mimeType: "", extension: "webm" };
}

/**
 * Render and record the full timeline (visual canvas + muxed Web Audio narration)
 * directly in the browser with zero server compute cost.
 */
export async function exportTimelineVideo(
  scenes: Scene[],
  options: ExportOptions,
  onProgress: (fraction: number, statusLabel: string) => void,
  signal?: AbortSignal
): Promise<{ blob: Blob; url: string; extension: string; mimeType: string }> {
  if (scenes.length === 0) {
    throw new Error("Add at least one scene before exporting.");
  }

  const { entries, totalDuration } = buildTimeline(scenes);
  const { width, height } = getExportDimensions(options.aspectRatio, options.resolution);

  onProgress(0.02, "Preparing high-resolution frames...");
  const imageCache = new Map<string, HTMLImageElement>();
  for (const scene of scenes) {
    if (signal?.aborted) throw new Error("Export cancelled.");
    await loadImageCached(scene.imageUrl, imageCache).catch(() => undefined);
  }

  const canvas = document.createElement("canvas");
  canvas.width = width;
  canvas.height = height;
  const ctx = canvas.getContext("2d");
  if (!ctx) throw new Error("Could not initialize offscreen canvas.");

  // Mix narration audio clips onto a MediaStreamDestination
  const AudioCtx = window.AudioContext || (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
  const audioCtx = new AudioCtx();
  if (audioCtx.state === "suspended") {
    await audioCtx.resume().catch(() => undefined);
  }
  const dest = audioCtx.createMediaStreamDestination();

  onProgress(0.05, "Synchronizing narration audio...");
  const scheduledSources: AudioBufferSourceNode[] = [];
  let hasAudioTrack = false;

  for (const entry of entries) {
    if (!entry.scene.audioDataUrl) continue;
    try {
      const arr = dataUrlToArrayBuffer(entry.scene.audioDataUrl);
      const decoded = await audioCtx.decodeAudioData(arr);
      const src = audioCtx.createBufferSource();
      src.buffer = decoded;
      src.connect(dest);
      scheduledSources.push(src);
      // Store start offset on node via map below
      (src as unknown as { __startOffset: number }).__startOffset = entry.startSec;
      hasAudioTrack = true;
    } catch {
      // Skip unreadable clip cleanly rather than crashing export
    }
  }

  const canvasStream = canvas.captureStream(options.fps);
  const combinedTracks: MediaStreamTrack[] = [...canvasStream.getVideoTracks()];
  if (hasAudioTrack) {
    combinedTracks.push(...dest.stream.getAudioTracks());
  }
  const combinedStream = new MediaStream(combinedTracks);

  const chosen = pickSupportedMimeType();
  const recorder = new MediaRecorder(combinedStream, {
    ...(chosen.mimeType ? { mimeType: chosen.mimeType } : {}),
    videoBitsPerSecond: options.resolution === "1080p" ? 6_000_000 : 3_200_000,
    audioBitsPerSecond: 128_000,
  });

  const chunks: BlobPart[] = [];
  recorder.ondataavailable = (ev) => {
    if (ev.data && ev.data.size > 0) chunks.push(ev.data);
  };

  const renderOpts = {
    showCaptions: options.includeCaptions,
    showHeadlines: options.includeHeadlines,
    captionStyle: options.captionStyle,
  };

  // Paint frame 0 before starting capture
  renderTimelineAtTime(ctx, entries, imageCache, 0, width, height, renderOpts);

  const recordingPromise = new Promise<Blob>((resolve, reject) => {
    recorder.onerror = () => reject(new Error("Video encoding failed in browser."));
    recorder.onstop = () => {
      const blob = new Blob(chunks, { type: chosen.mimeType || "video/webm" });
      resolve(blob);
    };
  });

  recorder.start(250);

  const startWall = performance.now();
  const audioStartAt = audioCtx.currentTime + 0.04;
  for (const src of scheduledSources) {
    const offset = (src as unknown as { __startOffset: number }).__startOffset || 0;
    src.start(audioStartAt + offset);
  }

  let cancelled = false;
  await new Promise<void>((resolve) => {
    const tick = () => {
      if (signal?.aborted) {
        cancelled = true;
        resolve();
        return;
      }
      const elapsedSec = (performance.now() - startWall) / 1000;
      const clamped = Math.min(totalDuration, elapsedSec);

      renderTimelineAtTime(ctx, entries, imageCache, clamped, width, height, renderOpts);
      const pct = 0.08 + (clamped / totalDuration) * 0.9;
      onProgress(Math.min(0.98, pct), `Encoding frame (${clamped.toFixed(1)}s / ${totalDuration.toFixed(1)}s)`);

      if (elapsedSec >= totalDuration) {
        resolve();
      } else {
        requestAnimationFrame(tick);
      }
    };
    requestAnimationFrame(tick);
  });

  scheduledSources.forEach((s) => {
    try {
      s.stop();
    } catch {
      // Ignore already-stopped nodes
    }
  });

  if (recorder.state !== "inactive") {
    recorder.stop();
  }

  const blob = await recordingPromise;
  await audioCtx.close().catch(() => undefined);

  if (cancelled) {
    throw new Error("Export cancelled.");
  }

  onProgress(1, "Video ready to download.");
  const url = URL.createObjectURL(blob);
  return {
    blob,
    url,
    extension: chosen.extension,
    mimeType: chosen.mimeType || "video/webm",
  };
}
