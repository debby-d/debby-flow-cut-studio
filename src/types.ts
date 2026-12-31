export type AspectRatio = "9:16" | "16:9" | "1:1";
export type VideoStyleChoice = "auto" | "cinematic" | "documentary" | "social-reel" | "editorial" | "storybook";
export type MotionPreset = "zoom-in" | "zoom-out" | "pan-left" | "pan-right" | "static";
export type TransitionType = "crossfade" | "fade-black" | "cut";
export type ColorGrade = "natural" | "warm-cinema" | "cool-slate" | "vivid" | "noir";
export type VoiceName = "Kore" | "Puck" | "Charon" | "Fenrir" | "Zephyr";
export type SceneStatus = "idle" | "synthesizing" | "ready" | "error";
export type CaptionStyle = "cinema" | "bold" | "minimal";
export type CropFocus = "center" | "left" | "right" | "top" | "bottom";
export type FrameType = "photo" | "title-card";

export interface ManualAdjustments {
  focusX: number;
  focusY: number;
  zoomScale: number;
  brightness: number;
  contrast: number;
  saturation: number;
  warmth: number;
  vignette: number;
}

export interface MediaAsset {
  id: string;
  name: string;
  mimeType: string;
  dataUrl: string;
  width: number;
  height: number;
}

export interface Scene {
  id: string;
  imageId: string;
  imageUrl: string;
  imageName: string;
  imageSummary: string;
  frameType?: FrameType;
  isAutoVariant?: boolean;
  cropFocus?: CropFocus;
  headline: string;
  narration: string;
  motionPreset: MotionPreset;
  transition: TransitionType;
  colorGrade: ColorGrade;
  adjustments: ManualAdjustments;
  durationSec: number;
  paddingSec: number;
  audioDataUrl?: string;
  audioDurationSec?: number;
  audioStatus: SceneStatus;
  audioError?: string;
}

export interface PublishKit {
  youtube: {
    title: string;
    description: string;
    hashtags: string[];
  };
  tiktok: {
    title: string;
    caption: string;
    hashtags: string[];
  };
  instagram: {
    title: string;
    caption: string;
    hashtags: string[];
  };
}

export interface ChatMessage {
  id: string;
  role: "user" | "assistant";
  kind: "text" | "upload" | "video_result" | "publish_kit";
  text?: string;
  images?: MediaAsset[];
  aspectRatio?: AspectRatio;
  videoStyleLabel?: string;
  styleReason?: string;
  autoFilledCount?: number;
  publishKit?: PublishKit;
  timestamp: number;
}

export interface Project {
  id: string;
  title: string;
  updatedAt: number;
  aspectRatio: AspectRatio;
  requestedStyle: VideoStyleChoice;
  detectedStyle: string;
  prompt: string;
  voice: VoiceName;
  voiceStyle: string;
  showCaptions: boolean;
  captionStyle: CaptionStyle;
  showHeadlines: boolean;
  assets: MediaAsset[];
  scenes: Scene[];
  publishKit: PublishKit | null;
  messages: ChatMessage[];
}

export interface ExportOptions {
  aspectRatio: AspectRatio;
  resolution: "720p" | "1080p";
  fps: 24 | 30;
  includeCaptions: boolean;
  includeHeadlines: boolean;
  captionStyle: CaptionStyle;
}

export interface ToastMessage {
  id: string;
  text: string;
  tone: "info" | "success" | "error";
}

export const DEFAULT_ADJUSTMENTS: ManualAdjustments = {
  focusX: 0,
  focusY: 0,
  zoomScale: 1.08,
  brightness: 1.0,
  contrast: 1.04,
  saturation: 1.0,
  warmth: 0,
  vignette: 0.22,
};

export const VOICE_OPTIONS: Array<{ id: VoiceName; label: string; note: string }> = [
  { id: "Kore", label: "Kore", note: "Warm & balanced" },
  { id: "Puck", label: "Puck", note: "Bright & energetic" },
  { id: "Charon", label: "Charon", note: "Deep & cinematic" },
  { id: "Fenrir", label: "Fenrir", note: "Crisp & dramatic" },
  { id: "Zephyr", label: "Zephyr", note: "Airy & calm" },
];

export const VIDEO_STYLE_OPTIONS: Array<{ id: VideoStyleChoice; label: string; desc: string }> = [
  { id: "auto", label: "Auto Style", desc: "Matches your images automatically" },
  { id: "cinematic", label: "Cinematic", desc: "Slow motion & warm film grade" },
  { id: "documentary", label: "Documentary", desc: "Calm narration & steady framing" },
  { id: "social-reel", label: "Social Reel", desc: "Tight pacing & bold captions" },
  { id: "editorial", label: "Editorial", desc: "Clean minimal look & subtle zoom" },
  { id: "storybook", label: "Storybook", desc: "Soft crossfades & narrative pace" },
];

export const ASPECT_RATIO_META: Record<AspectRatio, { label: string; hint: string; w: number; h: number }> = {
  "9:16": { label: "9:16", hint: "TikTok / Reels", w: 9, h: 16 },
  "16:9": { label: "16:9", hint: "YouTube", w: 16, h: 9 },
  "1:1": { label: "1:1", hint: "Square", w: 1, h: 1 },
};

export function cropFocusToOffsets(focus?: CropFocus): { focusX: number; focusY: number; zoomScale: number } {
  switch (focus) {
    case "left":
      return { focusX: -0.75, focusY: 0, zoomScale: 1.24 };
    case "right":
      return { focusX: 0.75, focusY: 0, zoomScale: 1.24 };
    case "top":
      return { focusX: 0, focusY: -0.75, zoomScale: 1.24 };
    case "bottom":
      return { focusX: 0, focusY: 0.75, zoomScale: 1.24 };
    default:
      return { focusX: 0, focusY: 0, zoomScale: 1.08 };
  }
}
