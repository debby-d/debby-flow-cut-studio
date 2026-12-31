import { useEffect, useRef, useState } from "react";
import { ArrowUp, Plus, Loader2, SlidersHorizontal, X } from "lucide-react";
import type { AspectRatio, MediaAsset, VideoStyleChoice, VoiceName } from "../types";
import { VIDEO_STYLE_OPTIONS, VOICE_OPTIONS } from "../types";

interface ChatComposerProps {
  pendingImages: MediaAsset[];
  text: string;
  aspectRatio: AspectRatio;
  requestedStyle: VideoStyleChoice;
  voice: VoiceName;
  voiceStyle: string;
  isBusy: boolean;
  hasExistingScenes: boolean;
  onTextChange: (val: string) => void;
  onUploadFiles: (files: FileList) => void;
  onRemoveImage: (id: string) => void;
  onAspectRatioChange: (ratio: AspectRatio) => void;
  onStyleChange: (style: VideoStyleChoice) => void;
  onVoiceChange: (voice: VoiceName) => void;
  onVoiceStyleChange: (style: string) => void;
  onSubmit: () => void;
}

export function ChatComposer({
  pendingImages,
  text,
  aspectRatio,
  requestedStyle,
  voice,
  voiceStyle,
  isBusy,
  hasExistingScenes,
  onTextChange,
  onUploadFiles,
  onRemoveImage,
  onAspectRatioChange,
  onStyleChange,
  onVoiceChange,
  onVoiceStyleChange,
  onSubmit,
}: ChatComposerProps) {
  const fileRef = useRef<HTMLInputElement>(null);
  const popoverRef = useRef<HTMLDivElement>(null);
  const triggerRef = useRef<HTMLButtonElement>(null);
  const [showOptions, setShowOptions] = useState(false);
  const [isDragging, setIsDragging] = useState(false);

  const canSend = !isBusy && (pendingImages.length > 0 || (hasExistingScenes && text.trim().length > 0));
  const styleShort =
    requestedStyle === "auto"
      ? "Auto"
      : VIDEO_STYLE_OPTIONS.find((s) => s.id === requestedStyle)?.label || "Auto";

  useEffect(() => {
    if (!showOptions) return;
    const handleClickOutside = (e: MouseEvent) => {
      const target = e.target as Node;
      if (
        popoverRef.current &&
        !popoverRef.current.contains(target) &&
        triggerRef.current &&
        !triggerRef.current.contains(target)
      ) {
        setShowOptions(false);
      }
    };
    document.addEventListener("mousedown", handleClickOutside);
    return () => document.removeEventListener("mousedown", handleClickOutside);
  }, [showOptions]);

  const handleKeyDown = (e: React.KeyboardEvent<HTMLTextAreaElement>) => {
    if (e.key === "Enter" && !e.shiftKey) {
      e.preventDefault();
      if (canSend) onSubmit();
    }
  };

  return (
    <div className="shrink-0 px-3 sm:px-4 pb-4 pt-2 bg-gradient-to-t from-[#0B0D10] via-[#0B0D10] to-transparent">
      <div className="max-w-3xl mx-auto relative">
        {/* Clean single popover for Aspect Ratio, Video Style & Voice */}
        {showOptions && (
          <div
            ref={popoverRef}
            className="absolute bottom-full left-0 mb-2 w-[min(320px,calc(100vw-24px))] rounded-xl border border-[#2B3240] bg-[#161A22] p-4 space-y-4 z-30 shadow-2xl"
          >
            <div className="flex items-center justify-between">
              <span className="text-xs font-semibold text-[#F1F3F5]">Video Settings</span>
              <button
                type="button"
                onClick={() => setShowOptions(false)}
                aria-label="Close settings"
                className="p-0.5 text-[#8C95A6] hover:text-[#F1F3F5] cursor-pointer"
              >
                <X className="w-3.5 h-3.5" />
              </button>
            </div>

            <div className="space-y-1.5">
              <span className="block text-[11px] text-[#8C95A6]">Aspect Ratio</span>
              <div className="grid grid-cols-3 gap-1 p-1 rounded-lg bg-[#0B0D10] border border-[#232832]">
                {(["9:16", "16:9", "1:1"] as AspectRatio[]).map((ratio) => (
                  <button
                    key={ratio}
                    type="button"
                    onClick={() => onAspectRatioChange(ratio)}
                    className={`py-1.5 text-xs font-mono tabular-nums font-medium rounded-md transition-colors cursor-pointer ${
                      aspectRatio === ratio
                        ? "bg-[#1F2530] text-[#E5A93C]"
                        : "text-[#8C95A6] hover:text-[#F1F3F5]"
                    }`}
                  >
                    {ratio}
                  </button>
                ))}
              </div>
            </div>

            <div className="space-y-1.5">
              <label htmlFor="composer-style" className="block text-[11px] text-[#8C95A6]">
                Video Style
              </label>
              <select
                id="composer-style"
                value={requestedStyle}
                onChange={(e) => onStyleChange(e.target.value as VideoStyleChoice)}
                className="w-full rounded-lg border border-[#232832] bg-[#0B0D10] px-3 py-2 text-xs text-[#F1F3F5] focus:outline-none focus:border-[#E5A93C]"
              >
                {VIDEO_STYLE_OPTIONS.map((opt) => (
                  <option key={opt.id} value={opt.id}>
                    {opt.label} — {opt.desc}
                  </option>
                ))}
              </select>
            </div>

            <div className="grid grid-cols-1 gap-2.5 pt-2 border-t border-[#232832]">
              <div className="space-y-1">
                <label htmlFor="composer-voice" className="block text-[11px] text-[#8C95A6]">
                  Voiceover Narrator
                </label>
                <select
                  id="composer-voice"
                  value={voice}
                  onChange={(e) => onVoiceChange(e.target.value as VoiceName)}
                  className="w-full rounded-lg border border-[#232832] bg-[#0B0D10] px-3 py-2 text-xs text-[#F1F3F5] focus:outline-none focus:border-[#E5A93C]"
                >
                  {VOICE_OPTIONS.map((v) => (
                    <option key={v.id} value={v.id}>
                      {v.label} — {v.note}
                    </option>
                  ))}
                </select>
              </div>
              <div className="space-y-1">
                <label htmlFor="composer-voice-style" className="block text-[11px] text-[#8C95A6]">
                  Delivery Tone
                </label>
                <input
                  id="composer-voice-style"
                  type="text"
                  value={voiceStyle}
                  onChange={(e) => onVoiceStyleChange(e.target.value)}
                  placeholder="Calm, warm storyteller"
                  className="w-full rounded-lg border border-[#232832] bg-[#0B0D10] px-3 py-2 text-xs text-[#F1F3F5] placeholder:text-[#667085] focus:outline-none focus:border-[#E5A93C]"
                />
              </div>
            </div>
          </div>
        )}

        <div
          onDragOver={(e) => {
            e.preventDefault();
            setIsDragging(true);
          }}
          onDragLeave={() => setIsDragging(false)}
          onDrop={(e) => {
            e.preventDefault();
            setIsDragging(false);
            if (e.dataTransfer.files?.length) onUploadFiles(e.dataTransfer.files);
          }}
          className={`rounded-2xl border transition-colors bg-[#12151A] shadow-lg ${
            isDragging ? "border-[#E5A93C] bg-[#171B22]" : "border-[#252B36] focus-within:border-[#3A4456]"
          }`}
        >
          {/* Attached thumbnails */}
          {pendingImages.length > 0 && (
            <div className="flex items-center gap-2 px-3.5 pt-3 overflow-x-auto">
              {pendingImages.map((img) => (
                <div key={img.id} className="relative shrink-0">
                  <img
                    src={img.dataUrl}
                    alt={img.name}
                    referrerPolicy="no-referrer"
                    className="w-12 h-12 rounded-lg object-cover border border-[#2B3240]"
                  />
                  <button
                    type="button"
                    onClick={() => onRemoveImage(img.id)}
                    aria-label={`Remove ${img.name}`}
                    className="absolute -top-1.5 -right-1.5 w-4 h-4 rounded-full bg-[#0B0D10] border border-[#2B3240] text-[#F1F3F5] hover:text-red-400 flex items-center justify-center cursor-pointer"
                  >
                    <X className="w-2.5 h-2.5" />
                  </button>
                </div>
              ))}
            </div>
          )}

          {/* Clean textarea */}
          <textarea
            value={text}
            onChange={(e) => onTextChange(e.target.value)}
            onKeyDown={handleKeyDown}
            rows={pendingImages.length > 0 ? 1 : 2}
            placeholder={
              hasExistingScenes
                ? "Refine script or drop new images…"
                : "Paste your script and attach images…"
            }
            className="w-full bg-transparent px-4 pt-3.5 pb-1.5 text-sm text-[#F1F3F5] placeholder:text-[#667085] focus:outline-none resize-none leading-relaxed"
          />

          {/* Single-row toolbar — NEVER wraps on mobile */}
          <div className="px-2.5 pb-2.5 pt-1 flex items-center justify-between gap-2">
            <div className="flex items-center gap-1.5 min-w-0">
              <button
                type="button"
                onClick={() => fileRef.current?.click()}
                aria-label="Attach images"
                title="Attach images"
                className="w-9 h-9 rounded-full border border-[#2B3240] bg-[#171B22] text-[#F1F3F5] hover:border-[#E5A93C] hover:text-[#E5A93C] transition-colors flex items-center justify-center shrink-0 cursor-pointer"
              >
                <Plus className="w-4 h-4" />
              </button>
              <input
                ref={fileRef}
                type="file"
                accept="image/png,image/jpeg,image/webp"
                multiple
                className="hidden"
                onChange={(e) => {
                  if (e.target.files?.length) {
                    onUploadFiles(e.target.files);
                    e.target.value = "";
                  }
                }}
              />

              <button
                ref={triggerRef}
                type="button"
                onClick={() => setShowOptions((s) => !s)}
                aria-label="Video settings"
                className={`h-9 px-3 rounded-full border text-xs font-medium inline-flex items-center gap-1.5 transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                  showOptions
                    ? "border-[#E5A93C] text-[#E5A93C] bg-[#E5A93C]/10"
                    : "border-[#232832] bg-[#171B22] text-[#B8C0CC] hover:text-[#F1F3F5] hover:border-[#3A4456]"
                }`}
              >
                <SlidersHorizontal className="w-3.5 h-3.5 shrink-0" />
                <span className="font-mono tabular-nums">{aspectRatio}</span>
                <span className="text-[#667085]" aria-hidden="true">·</span>
                <span>{styleShort}</span>
              </button>
            </div>

            <button
              type="button"
              onClick={onSubmit}
              disabled={!canSend}
              aria-label="Create video"
              className="w-9 h-9 rounded-full bg-[#E5A93C] text-[#0B0D10] hover:bg-[#F0BC59] disabled:opacity-30 disabled:cursor-not-allowed transition-colors flex items-center justify-center shrink-0 cursor-pointer"
            >
              {isBusy ? <Loader2 className="w-4 h-4 animate-spin" /> : <ArrowUp className="w-4 h-4 stroke-[2.25]" />}
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}
