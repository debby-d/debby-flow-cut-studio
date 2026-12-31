import { useState } from "react";
import { Check, Copy } from "lucide-react";
import type { PublishKit } from "../types";

interface PublishKitCardProps {
  kit: PublishKit;
  exportedFilename?: string;
}

type PlatformKey = "youtube" | "tiktok" | "instagram";

export function PublishKitCard({ kit, exportedFilename }: PublishKitCardProps) {
  const [platform, setPlatform] = useState<PlatformKey>("youtube");
  const [copiedKey, setCopiedKey] = useState<string | null>(null);

  const copy = async (key: string, text: string) => {
    await navigator.clipboard.writeText(text).catch(() => undefined);
    setCopiedKey(key);
    setTimeout(() => setCopiedKey(null), 1800);
  };

  const activeData =
    platform === "youtube"
      ? {
          title: kit.youtube.title,
          bodyLabel: "Description",
          body: kit.youtube.description,
          hashtags: kit.youtube.hashtags,
        }
      : platform === "tiktok"
        ? {
            title: kit.tiktok.title,
            bodyLabel: "Caption",
            body: kit.tiktok.caption,
            hashtags: kit.tiktok.hashtags,
          }
        : {
            title: kit.instagram.title,
            bodyLabel: "Caption",
            body: kit.instagram.caption,
            hashtags: kit.instagram.hashtags,
          };

  const hashtagLine = (activeData.hashtags || []).join(" ");
  const fullBlock = `${activeData.title}\n\n${activeData.body}\n\n${hashtagLine}`;

  return (
    <div className="rounded-xl border border-[#2B3240] bg-[#12151A] overflow-hidden">
      <div className="px-4 py-3 border-b border-[#232832] flex flex-wrap items-center justify-between gap-3">
        <div>
          <h3 className="text-xs font-semibold text-[#F1F3F5]">Ready to Post — Publish Kit</h3>
          {exportedFilename && (
            <p className="text-[11px] font-mono text-[#8C95A6] mt-0.5">Downloaded: {exportedFilename}</p>
          )}
        </div>
        <button
          type="button"
          onClick={() => void copy("all", fullBlock)}
          className="inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-md border border-[#2B3240] bg-[#171B22] text-[11px] font-medium text-[#F1F3F5] hover:border-[#E5A93C] cursor-pointer"
        >
          {copiedKey === "all" ? <Check className="w-3 h-3 text-emerald-400" /> : <Copy className="w-3 h-3" />}
          {copiedKey === "all" ? "Copied All" : "Copy All"}
        </button>
      </div>

      {/* Platform tabs */}
      <div className="px-4 pt-3 flex items-center gap-1 border-b border-[#232832]">
        {(
          [
            { id: "youtube", label: "YouTube" },
            { id: "tiktok", label: "TikTok" },
            { id: "instagram", label: "Instagram" },
          ] as Array<{ id: PlatformKey; label: string }>
        ).map((tab) => (
          <button
            key={tab.id}
            type="button"
            onClick={() => setPlatform(tab.id)}
            className={`px-3 py-2 text-xs font-medium border-b-2 transition-colors whitespace-nowrap cursor-pointer ${
              platform === tab.id
                ? "text-[#E5A93C] border-[#E5A93C]"
                : "text-[#8C95A6] border-transparent hover:text-[#F1F3F5]"
            }`}
          >
            {tab.label}
          </button>
        ))}
      </div>

      <div className="p-4 space-y-3.5">
        <div className="space-y-1">
          <div className="flex items-center justify-between">
            <span className="text-[11px] text-[#8C95A6]">Title</span>
            <button
              type="button"
              onClick={() => void copy("title", activeData.title)}
              className="inline-flex items-center gap-1 text-[11px] text-[#F1F3F5] hover:text-[#E5A93C] cursor-pointer"
            >
              {copiedKey === "title" ? <Check className="w-3 h-3 text-emerald-400" /> : <Copy className="w-3 h-3" />}
              {copiedKey === "title" ? "Copied" : "Copy"}
            </button>
          </div>
          <p className="text-sm font-medium text-[#F1F3F5] bg-[#0B0D10] border border-[#232832] rounded-md px-3 py-2">
            {activeData.title}
          </p>
        </div>

        <div className="space-y-1">
          <div className="flex items-center justify-between">
            <span className="text-[11px] text-[#8C95A6]">{activeData.bodyLabel}</span>
            <button
              type="button"
              onClick={() => void copy("body", activeData.body)}
              className="inline-flex items-center gap-1 text-[11px] text-[#F1F3F5] hover:text-[#E5A93C] cursor-pointer"
            >
              {copiedKey === "body" ? <Check className="w-3 h-3 text-emerald-400" /> : <Copy className="w-3 h-3" />}
              {copiedKey === "body" ? "Copied" : "Copy"}
            </button>
          </div>
          <p className="text-xs leading-relaxed text-[#E2E8F0] bg-[#0B0D10] border border-[#232832] rounded-md px-3 py-2">
            {activeData.body}
          </p>
        </div>

        {hashtagLine && (
          <div className="space-y-1">
            <div className="flex items-center justify-between">
              <span className="text-[11px] text-[#8C95A6]">Hashtags</span>
              <button
                type="button"
                onClick={() => void copy("tags", hashtagLine)}
                className="inline-flex items-center gap-1 text-[11px] text-[#F1F3F5] hover:text-[#E5A93C] cursor-pointer"
              >
                {copiedKey === "tags" ? <Check className="w-3 h-3 text-emerald-400" /> : <Copy className="w-3 h-3" />}
                {copiedKey === "tags" ? "Copied" : "Copy"}
              </button>
            </div>
            <p className="text-xs font-mono text-[#E5A93C] bg-[#0B0D10] border border-[#232832] rounded-md px-3 py-2">
              {hashtagLine}
            </p>
          </div>
        )}
      </div>
    </div>
  );
}
