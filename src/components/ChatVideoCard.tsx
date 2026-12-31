import { useEffect, useMemo, useRef, useState } from "react";
import {
  Play,
  Pause,
  RotateCcw,
  Volume2,
  VolumeX,
  Download,
  Loader2,
  Mic,
  ChevronDown,
  ChevronUp,
  Subtitles,
  ImagePlus,
} from "lucide-react";
import type { AspectRatio, CaptionStyle, Scene } from "../types";
import { ASPECT_RATIO_META } from "../types";
import { buildTimeline, loadImageCached, renderTimelineAtTime } from "../lib/videoEngine";
import { formatTimecode } from "../lib/mediaUtils";

interface ChatVideoCardProps {
  title: string;
  detectedStyle: string;
  styleReason?: string;
  scenes: Scene[];
  aspectRatio: AspectRatio;
  showCaptions: boolean;
  showHeadlines: boolean;
  captionStyle: CaptionStyle;
  currentTimeSec: number;
  isPlaying: boolean;
  isMuted: boolean;
  isSynthesizingVoices: boolean;
  isExporting: boolean;
  exportProgress: number;
  exportLabel: string;
  onTogglePlay: () => void;
  onRestart: () => void;
  onSeek: (t: number) => void;
  onToggleMute: () => void;
  onToggleCaptions: () => void;
  onGenerateVoices: () => void;
  onDownloadVideo: () => void;
  onAddImagesToCurrentVideo: (files: FileList) => void;
  onUpdateSceneNarration: (sceneId: string, narration: string) => void;
}

export function ChatVideoCard({
  title,
  detectedStyle,
  styleReason,
  scenes,
  aspectRatio,
  showCaptions,
  showHeadlines,
  captionStyle,
  currentTimeSec,
  isPlaying,
  isMuted,
  isSynthesizingVoices,
  isExporting,
  exportProgress,
  exportLabel,
  onTogglePlay,
  onRestart,
  onSeek,
  onToggleMute,
  onToggleCaptions,
  onGenerateVoices,
  onDownloadVideo,
  onAddImagesToCurrentVideo,
  onUpdateSceneNarration,
}: ChatVideoCardProps) {
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const addImgRef = useRef<HTMLInputElement>(null);
  const imageCacheRef = useRef<Map<string, HTMLImageElement>>(new Map());
  const [showScenes, setShowScenes] = useState(false);

  const { entries, totalDuration } = useMemo(() => buildTimeline(scenes), [scenes]);
  const voicedCount = useMemo(() => scenes.filter((s) => Boolean(s.audioDataUrl)).length, [scenes]);
  const autoFilledCount = useMemo(() => scenes.filter((s) => s.isAutoVariant).length, [scenes]);
  const meta = ASPECT_RATIO_META[aspectRatio];

  const canvasSize = useMemo(() => {
    if (aspectRatio === "9:16") return { width: 540, height: 960 };
    if (aspectRatio === "1:1") return { width: 720, height: 720 };
    return { width: 960, height: 540 };
  }, [aspectRatio]);

  useEffect(() => {
    let alive = true;
    const paint = () => {
      const canvas = canvasRef.current;
      if (!canvas) return;
      const ctx = canvas.getContext("2d");
      if (!ctx) return;
      renderTimelineAtTime(ctx, entries, imageCacheRef.current, currentTimeSec, canvasSize.width, canvasSize.height, {
        showCaptions,
        showHeadlines,
        captionStyle,
      });
    };
    Promise.all(scenes.map((s) => loadImageCached(s.imageUrl, imageCacheRef.current).catch(() => null))).then(() => {
      if (alive) paint();
    });
    return () => {
      alive = false;
    };
  }, [scenes, entries, currentTimeSec, canvasSize, showCaptions, showHeadlines, captionStyle]);

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext("2d");
    if (!ctx) return;
    renderTimelineAtTime(ctx, entries, imageCacheRef.current, currentTimeSec, canvasSize.width, canvasSize.height, {
      showCaptions,
      showHeadlines,
      captionStyle,
    });
  }, [entries, currentTimeSec, canvasSize, showCaptions, showHeadlines, captionStyle]);

  return (
    <div className="rounded-xl border border-[#232832] bg-[#12151A] overflow-hidden">
      {/* Header summary */}
      <div className="px-4 py-3 border-b border-[#232832] flex flex-wrap items-center justify-between gap-2">
        <div className="min-w-0">
          <h3 className="text-sm font-semibold text-[#F1F3F5] truncate">{title}</h3>
          <p className="text-[11px] text-[#8C95A6] mt-0.5">
            {detectedStyle} · {aspectRatio} · {scenes.length} scene{scenes.length === 1 ? "" : "s"}
            {autoFilledCount > 0 ? ` (${autoFilledCount} auto-completed)` : ""} ·{" "}
            <span className="font-mono tabular-nums">{formatTimecode(totalDuration)}</span>
          </p>
        </div>
        <span className="text-[11px] font-mono tabular-nums text-[#8C95A6]">
          {voicedCount}/{scenes.length} voiced
        </span>
      </div>

      {styleReason && (
        <p className="px-4 pt-3 text-xs text-[#8C95A6] leading-relaxed">{styleReason}</p>
      )}

      {/* Live preview monitor */}
      <div className="px-4 py-4 flex justify-center">
        <div
          className="relative w-full rounded-lg overflow-hidden border border-[#232832] bg-[#080A0D]"
          style={{
            aspectRatio: `${meta.w} / ${meta.h}`,
            maxWidth: aspectRatio === "9:16" ? "260px" : aspectRatio === "1:1" ? "380px" : "600px",
          }}
        >
          <canvas
            ref={canvasRef}
            width={canvasSize.width}
            height={canvasSize.height}
            className="w-full h-full block object-contain"
          />
        </div>
      </div>

      {/* Transport controls */}
      <div className="px-4 py-2.5 border-t border-[#232832] bg-[#0F1216] flex items-center gap-2.5">
        <button
          type="button"
          onClick={onRestart}
          aria-label="Restart video"
          className="p-1.5 rounded-md text-[#8C95A6] hover:text-[#F1F3F5] cursor-pointer"
        >
          <RotateCcw className="w-3.5 h-3.5" />
        </button>

        <button
          type="button"
          onClick={onTogglePlay}
          aria-label={isPlaying ? "Pause video" : "Play video"}
          className="w-8 h-8 rounded-md bg-[#E5A93C] text-[#0B0D10] hover:bg-[#F0BC59] flex items-center justify-center shrink-0 cursor-pointer"
        >
          {isPlaying ? <Pause className="w-3.5 h-3.5 fill-current" /> : <Play className="w-3.5 h-3.5 fill-current ml-0.5" />}
        </button>

        <span className="text-[11px] font-mono tabular-nums text-[#F1F3F5] shrink-0">
          {formatTimecode(currentTimeSec)}
          <span className="text-[#8C95A6]"> / {formatTimecode(totalDuration)}</span>
        </span>

        <input
          type="range"
          min={0}
          max={Math.max(0.1, totalDuration)}
          step={0.05}
          value={Math.min(currentTimeSec, totalDuration)}
          onChange={(e) => onSeek(Number(e.target.value))}
          aria-label="Seek video"
          className="flex-1 min-w-[60px] accent-[#E5A93C] cursor-pointer"
        />

        <button
          type="button"
          onClick={onToggleCaptions}
          aria-label="Toggle captions"
          className={`p-1.5 rounded-md transition-colors cursor-pointer ${
            showCaptions ? "text-[#E5A93C]" : "text-[#8C95A6] hover:text-[#F1F3F5]"
          }`}
        >
          <Subtitles className="w-3.5 h-3.5" />
        </button>

        <button
          type="button"
          onClick={onToggleMute}
          aria-label={isMuted ? "Unmute" : "Mute"}
          className="p-1.5 rounded-md text-[#8C95A6] hover:text-[#F1F3F5] cursor-pointer"
        >
          {isMuted ? <VolumeX className="w-3.5 h-3.5" /> : <Volume2 className="w-3.5 h-3.5" />}
        </button>
      </div>

      {/* Export progress */}
      {isExporting && (
        <div className="px-4 py-2.5 border-t border-[#232832] bg-[#12151A] space-y-1.5">
          <div className="flex items-center justify-between text-[11px]">
            <span className="text-[#F1F3F5] flex items-center gap-1.5">
              <Loader2 className="w-3 h-3 animate-spin text-[#E5A93C]" />
              {exportLabel}
            </span>
            <span className="font-mono tabular-nums text-[#8C95A6]">{Math.round(exportProgress * 100)}%</span>
          </div>
          <div className="h-1.5 rounded-full bg-[#232832] overflow-hidden">
            <div
              className="h-full bg-[#E5A93C] transition-all duration-150"
              style={{ width: `${Math.round(exportProgress * 100)}%` }}
            />
          </div>
        </div>
      )}

      {/* Primary actions */}
      <div className="px-4 py-3 border-t border-[#232832] bg-[#12151A] flex flex-wrap items-center justify-between gap-2">
        <div className="flex items-center gap-2 flex-wrap">
          <button
            type="button"
            disabled={isSynthesizingVoices || isExporting}
            onClick={onGenerateVoices}
            className="inline-flex items-center gap-1.5 px-3 py-2 rounded-md border border-[#2B3240] bg-[#171B22] text-xs font-medium text-[#F1F3F5] hover:border-[#E5A93C] disabled:opacity-40 transition-colors whitespace-nowrap cursor-pointer"
          >
            {isSynthesizingVoices ? (
              <>
                <Loader2 className="w-3.5 h-3.5 animate-spin text-[#E5A93C]" />
                Generating Voice…
              </>
            ) : (
              <>
                <Mic className="w-3.5 h-3.5 text-[#E5A93C]" />
                {voicedCount === scenes.length ? "Redo Voice" : "Generate Voice"}
              </>
            )}
          </button>

          <button
            type="button"
            disabled={isSynthesizingVoices || isExporting}
            onClick={() => addImgRef.current?.click()}
            className="inline-flex items-center gap-1.5 px-2.5 py-2 rounded-md border border-[#232832] bg-[#0B0D10] text-xs font-medium text-[#8C95A6] hover:text-[#F1F3F5] hover:border-[#3A4456] disabled:opacity-40 transition-colors whitespace-nowrap cursor-pointer"
          >
            <ImagePlus className="w-3.5 h-3.5" />
            Add Frames
          </button>
          <input
            ref={addImgRef}
            type="file"
            accept="image/png,image/jpeg,image/webp"
            multiple
            className="hidden"
            onChange={(e) => {
              if (e.target.files?.length) {
                onAddImagesToCurrentVideo(e.target.files);
                e.target.value = "";
              }
            }}
          />

          <button
            type="button"
            onClick={() => setShowScenes((s) => !s)}
            className="inline-flex items-center gap-1 px-2 py-2 rounded-md text-xs font-medium text-[#8C95A6] hover:text-[#F1F3F5] whitespace-nowrap cursor-pointer"
          >
            {showScenes ? <ChevronUp className="w-3.5 h-3.5" /> : <ChevronDown className="w-3.5 h-3.5" />}
            Script ({scenes.length})
          </button>
        </div>

        <button
          type="button"
          disabled={isExporting || scenes.length === 0}
          onClick={onDownloadVideo}
          className="inline-flex items-center gap-1.5 px-4 py-2 rounded-md bg-[#E5A93C] text-[#0B0D10] text-xs font-semibold hover:bg-[#F0BC59] disabled:opacity-40 transition-colors whitespace-nowrap cursor-pointer"
        >
          {isExporting ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Download className="w-3.5 h-3.5" />}
          Download MP4
        </button>
      </div>

      {/* Expandable scene script editor */}
      {showScenes && (
        <div className="border-t border-[#232832] divide-y divide-[#232832] bg-[#0B0D10]">
          {scenes.map((scene, idx) => (
            <div key={scene.id} className="p-3 flex items-start gap-3">
              <img
                src={scene.imageUrl}
                alt={scene.headline || scene.imageName}
                referrerPolicy="no-referrer"
                className="w-16 h-11 rounded object-cover border border-[#232832] shrink-0"
              />
              <div className="min-w-0 flex-1 space-y-1">
                <div className="flex items-center justify-between text-[11px] text-[#8C95A6]">
                  <span>
                    Scene {idx + 1}
                    {scene.headline ? ` · ${scene.headline}` : ""}
                    {scene.frameType === "title-card"
                      ? " · Title card"
                      : scene.isAutoVariant
                        ? " · Auto reframe"
                        : ""}
                  </span>
                  <span className="font-mono tabular-nums">{scene.durationSec.toFixed(1)}s</span>
                </div>
                <textarea
                  rows={2}
                  value={scene.narration}
                  onChange={(e) => onUpdateSceneNarration(scene.id, e.target.value)}
                  className="w-full rounded border border-[#232832] bg-[#12151A] px-2.5 py-1.5 text-xs text-[#F1F3F5] focus:outline-none focus:border-[#E5A93C] resize-none"
                />
              </div>
            </div>
          ))}
        </div>
      )}
    </div>
  );
}
