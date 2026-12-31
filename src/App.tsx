import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { Loader2, Film, ArrowRight, PanelLeftOpen, SquarePen } from "lucide-react";
import type {
  AspectRatio,
  ChatMessage,
  ColorGrade,
  CropFocus,
  FrameType,
  MediaAsset,
  MotionPreset,
  Project,
  PublishKit,
  Scene,
  ToastMessage,
  TransitionType,
  VideoStyleChoice,
} from "./types";
import { cropFocusToOffsets, DEFAULT_ADJUSTMENTS, VIDEO_STYLE_OPTIONS } from "./types";
import { ChatSidebar } from "./components/ChatSidebar";
import { ChatComposer } from "./components/ChatComposer";
import { ChatVideoCard } from "./components/ChatVideoCard";
import { PublishKitCard } from "./components/PublishKitCard";
import { ToastStack } from "./components/Toast";
import { createDemoProject, createEmptyProject } from "./lib/demoData";
import {
  dataUrlToArrayBuffer,
  estimateNarrationDuration,
  imageUrlToApiPayload,
  measureAudioDuration,
  processImageFile,
  uid,
} from "./lib/mediaUtils";
import { deleteProjectById, loadAllProjects, loadPrefs, savePrefs, saveProject } from "./lib/storage";
import { buildTimeline, exportTimelineVideo } from "./lib/videoEngine";

interface AnalyzeApiResponse {
  title?: string;
  detectedStyle?: string;
  styleReason?: string;
  assistantReply?: string;
  autoFilledCount?: number;
  scenes?: Array<{
    imageId: string;
    frameType?: FrameType;
    isAutoVariant?: boolean;
    cropFocus?: CropFocus;
    imageSummary: string;
    headline: string;
    narration: string;
    motionPreset: MotionPreset;
    transition: TransitionType;
    colorGrade: ColorGrade;
    suggestedDurationSec: number;
  }>;
  publishKit?: PublishKit | null;
  error?: string;
}

export default function App() {
  const [sidebarOpen, setSidebarOpen] = useState(() =>
    typeof window !== "undefined" ? window.innerWidth >= 768 : true
  );
  const [projects, setProjects] = useState<Project[]>([]);
  const [project, setProject] = useState<Project>(() => createEmptyProject());
  const [isBooting, setIsBooting] = useState(true);

  const [pendingImages, setPendingImages] = useState<MediaAsset[]>([]);
  const [composerText, setComposerText] = useState("");

  const [isPlaying, setIsPlaying] = useState(false);
  const [isMuted, setIsMuted] = useState(false);
  const [currentTimeSec, setCurrentTimeSec] = useState(0);

  const [isAnalyzing, setIsAnalyzing] = useState(false);
  const [isSynthesizingVoices, setIsSynthesizingVoices] = useState(false);
  const [isExporting, setIsExporting] = useState(false);
  const [exportProgress, setExportProgress] = useState(0);
  const [exportLabel, setExportLabel] = useState("");
  const [exportedFilename, setExportedFilename] = useState<string | undefined>(undefined);
  const [toasts, setToasts] = useState<ToastMessage[]>([]);

  const activeProjectIdRef = useRef(project.id);
  activeProjectIdRef.current = project.id;

  const threadEndRef = useRef<HTMLDivElement>(null);
  const rafRef = useRef<number | null>(null);
  const playStartWallRef = useRef(0);
  const playStartTimeRef = useRef(0);
  const audioCtxRef = useRef<AudioContext | null>(null);
  const activeAudioNodesRef = useRef<AudioBufferSourceNode[]>([]);

  const notify = useCallback((text: string, tone: ToastMessage["tone"] = "info") => {
    const id = uid("toast");
    setToasts((prev) => [...prev.slice(-3), { id, text, tone }]);
    setTimeout(() => {
      setToasts((prev) => prev.filter((t) => t.id !== id));
    }, 4500);
  }, []);

  const dismissToast = useCallback((id: string) => {
    setToasts((prev) => prev.filter((t) => t.id !== id));
  }, []);

  useEffect(() => {
    let mounted = true;
    loadAllProjects()
      .then((saved) => {
        if (!mounted) return;
        const clean = saved.filter((p) => Array.isArray(p.messages));
        setProjects(clean);
        const prefs = loadPrefs();
        const found = clean.find((p) => p.id === prefs.lastProjectId);
        if (found) {
          setProject(found);
        } else {
          setProject(createEmptyProject());
        }
      })
      .catch(() => {
        if (mounted) setProject(createEmptyProject());
      })
      .finally(() => {
        if (mounted) setIsBooting(false);
      });
    return () => {
      mounted = false;
    };
  }, []);

  useEffect(() => {
    if (isBooting) return;
    if (project.messages.length === 0 && project.scenes.length === 0) return;

    const timer = setTimeout(() => {
      saveProject(project)
        .then(() => {
          savePrefs({ lastProjectId: project.id });
          setProjects((prev) => {
            const exists = prev.some((p) => p.id === project.id);
            const updated = { ...project, updatedAt: Date.now() };
            const next = exists ? prev.map((p) => (p.id === project.id ? updated : p)) : [updated, ...prev];
            return [...next].sort((a, b) => b.updatedAt - a.updatedAt);
          });
        })
        .catch(() => undefined);
    }, 550);
    return () => clearTimeout(timer);
  }, [project, isBooting]);

  useEffect(() => {
    if (project.messages.length > 0) {
      threadEndRef.current?.scrollIntoView({ behavior: "smooth", block: "end" });
    }
  }, [project.messages.length]);

  const { entries, totalDuration } = useMemo(() => buildTimeline(project.scenes), [project.scenes]);

  const stopScheduledAudio = useCallback(() => {
    activeAudioNodesRef.current.forEach((node) => {
      try {
        node.stop();
      } catch {
        // Already stopped
      }
    });
    activeAudioNodesRef.current = [];
    if (rafRef.current !== null) {
      cancelAnimationFrame(rafRef.current);
      rafRef.current = null;
    }
  }, []);

  const pausePlayback = useCallback(() => {
    stopScheduledAudio();
    setIsPlaying(false);
  }, [stopScheduledAudio]);

  const startPlaybackFrom = useCallback(
    async (offsetSec: number) => {
      if (project.scenes.length === 0 || totalDuration <= 0) return;
      stopScheduledAudio();

      const startFrom = offsetSec >= totalDuration - 0.05 ? 0 : Math.max(0, offsetSec);
      setCurrentTimeSec(startFrom);
      setIsPlaying(true);

      playStartWallRef.current = performance.now();
      playStartTimeRef.current = startFrom;

      const tick = () => {
        const elapsed = (performance.now() - playStartWallRef.current) / 1000;
        const nextTime = playStartTimeRef.current + elapsed;
        if (nextTime >= totalDuration) {
          setCurrentTimeSec(0);
          stopScheduledAudio();
          setIsPlaying(false);
          return;
        }
        setCurrentTimeSec(nextTime);
        rafRef.current = requestAnimationFrame(tick);
      };
      rafRef.current = requestAnimationFrame(tick);

      if (isMuted) return;

      try {
        const AudioCtx =
          window.AudioContext || (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
        if (!AudioCtx) return;
        if (!audioCtxRef.current || audioCtxRef.current.state === "closed") {
          audioCtxRef.current = new AudioCtx();
        }
        const ctx = audioCtxRef.current;
        if (ctx.state === "suspended") await ctx.resume().catch(() => undefined);

        const nowCtx = ctx.currentTime + 0.03;
        const wallMark = playStartWallRef.current;
        const startedNodes: AudioBufferSourceNode[] = [];

        for (const entry of entries) {
          if (!entry.scene.audioDataUrl || entry.endSec <= startFrom) continue;
          try {
            const buffer = await ctx.decodeAudioData(dataUrlToArrayBuffer(entry.scene.audioDataUrl));
            if (playStartWallRef.current !== wallMark) return;
            const src = ctx.createBufferSource();
            src.buffer = buffer;
            src.connect(ctx.destination);
            if (entry.startSec >= startFrom) {
              src.start(nowCtx + (entry.startSec - startFrom));
            } else {
              const into = startFrom - entry.startSec;
              if (into < buffer.duration) src.start(nowCtx, into);
              else continue;
            }
            startedNodes.push(src);
          } catch {
            // Skip unreadable clip
          }
        }
        activeAudioNodesRef.current = startedNodes;
      } catch {
        // Silent visual fallback
      }
    },
    [entries, isMuted, project.scenes.length, stopScheduledAudio, totalDuration]
  );

  useEffect(() => {
    return () => {
      stopScheduledAudio();
      void audioCtxRef.current?.close().catch(() => undefined);
    };
  }, [stopScheduledAudio]);

  const synthesizeAllVoices = useCallback(
    async (targetProjectId: string, scenesToVoice: Scene[], voice: string, voiceStyle: string) => {
      const targets = scenesToVoice.filter((s) => s.narration.trim().length > 0);
      if (targets.length === 0) return;

      pausePlayback();
      setIsSynthesizingVoices(true);
      let okCount = 0;

      for (const target of targets) {
        if (activeProjectIdRef.current !== targetProjectId) break;

        setProject((prev) =>
          prev.id !== targetProjectId
            ? prev
            : {
                ...prev,
                scenes: prev.scenes.map((s) =>
                  s.id === target.id ? { ...s, audioStatus: "synthesizing", audioError: undefined } : s
                ),
              }
        );

        try {
          const res = await fetch("/api/tts", {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({
              text: target.narration.trim(),
              voice,
              style: voiceStyle,
              language: "en-US",
            }),
          });
          const data = (await res.json().catch(() => ({}))) as {
            audioBase64?: string;
            mimeType?: string;
            error?: string;
          };
          if (activeProjectIdRef.current !== targetProjectId) break;
          if (!res.ok || !data.audioBase64) {
            throw new Error(data.error || `Voiceover failed (HTTP ${res.status})`);
          }

          const audioDataUrl = `data:${data.mimeType || "audio/wav"};base64,${data.audioBase64}`;
          const spokenSec = await measureAudioDuration(audioDataUrl).catch(() =>
            estimateNarrationDuration(target.narration)
          );
          if (activeProjectIdRef.current !== targetProjectId) break;

          const synced = Number((spokenSec + (target.paddingSec ?? 0.45)).toFixed(2));
          setProject((prev) =>
            prev.id !== targetProjectId
              ? prev
              : {
                  ...prev,
                  scenes: prev.scenes.map((s) =>
                    s.id === target.id
                      ? {
                          ...s,
                          audioDataUrl,
                          audioDurationSec: spokenSec,
                          durationSec: synced,
                          audioStatus: "ready",
                          audioError: undefined,
                        }
                      : s
                  ),
                }
          );
          okCount += 1;
        } catch (err) {
          if (activeProjectIdRef.current !== targetProjectId) break;
          const msg = err instanceof Error ? err.message : "Voiceover failed.";
          setProject((prev) =>
            prev.id !== targetProjectId
              ? prev
              : {
                  ...prev,
                  scenes: prev.scenes.map((s) =>
                    s.id === target.id ? { ...s, audioStatus: "error", audioError: msg } : s
                  ),
                }
          );
          notify(msg, "error");
          break;
        }
      }

      if (activeProjectIdRef.current === targetProjectId) {
        setIsSynthesizingVoices(false);
        if (okCount > 0) {
          notify(`Voiceover ready for ${okCount} scene${okCount === 1 ? "" : "s"}.`, "success");
        }
      }
    },
    [notify, pausePlayback]
  );

  const runDirectorPipeline = useCallback(
    async (opts: {
      targetProjectId: string;
      assetsForVideo: MediaAsset[];
      scriptPrompt: string;
      aspectRatio: AspectRatio;
      requestedStyle: VideoStyleChoice;
      voice: string;
      voiceStyle: string;
      userMessage: ChatMessage;
    }) => {
      pausePlayback();
      setIsAnalyzing(true);
      setExportedFilename(undefined);

      setProject((prev) => {
        if (prev.id !== opts.targetProjectId) return prev;
        return {
          ...prev,
          assets: opts.assetsForVideo,
          prompt: opts.scriptPrompt,
          aspectRatio: opts.aspectRatio,
          requestedStyle: opts.requestedStyle,
          messages: [...prev.messages, opts.userMessage],
        };
      });

      try {
        const imagePayloads = await Promise.all(
          opts.assetsForVideo.map(async (asset) => {
            const { mimeType, base64 } = await imageUrlToApiPayload(asset.dataUrl, 1024);
            return { id: asset.id, name: asset.name, mimeType, base64 };
          })
        );

        const res = await fetch("/api/analyze", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            prompt: opts.scriptPrompt,
            aspectRatio: opts.aspectRatio,
            requestedStyle: opts.requestedStyle,
            images: imagePayloads,
          }),
        });

        if (activeProjectIdRef.current !== opts.targetProjectId) return;

        const data = (await res.json().catch(() => ({}))) as AnalyzeApiResponse;
        if (!res.ok) {
          throw new Error(data.error || `Could not build video (HTTP ${res.status}).`);
        }

        const assetMap = new Map(opts.assetsForVideo.map((a) => [a.id, a]));
        const builtScenes: Scene[] = (data.scenes || [])
          .map((s) => {
            const asset = assetMap.get(s.imageId);
            if (!asset) return null;
            const dur =
              typeof s.suggestedDurationSec === "number" && s.suggestedDurationSec >= 2 && s.suggestedDurationSec <= 15
                ? Number(s.suggestedDurationSec.toFixed(1))
                : estimateNarrationDuration(s.narration);

            const focusOffsets = cropFocusToOffsets(s.cropFocus);
            return {
              id: uid("scene"),
              imageId: asset.id,
              imageUrl: asset.dataUrl,
              imageName: asset.name,
              imageSummary: s.imageSummary || "",
              frameType: s.frameType === "title-card" ? "title-card" : "photo",
              isAutoVariant: Boolean(s.isAutoVariant),
              cropFocus: s.cropFocus || "center",
              headline: s.headline || "",
              narration: s.narration || "",
              motionPreset: s.motionPreset || "zoom-in",
              transition: s.transition || "crossfade",
              colorGrade: s.colorGrade || "natural",
              adjustments: {
                ...DEFAULT_ADJUSTMENTS,
                focusX: focusOffsets.focusX,
                focusY: focusOffsets.focusY,
                zoomScale: focusOffsets.zoomScale,
              },
              durationSec: dur,
              paddingSec: 0.45,
              audioStatus: "idle",
            } as Scene;
          })
          .filter((s): s is Scene => Boolean(s));

        if (builtScenes.length === 0) {
          throw new Error("Could not map scenes back to your uploaded images.");
        }

        const autoCount = builtScenes.filter((s) => s.isAutoVariant).length;
        const replyText =
          autoCount > 0
            ? `${data.assistantReply || "Your video is ready."} I automatically completed ${autoCount} extra scene${autoCount === 1 ? "" : "s"} using reframed cuts and title cards from your uploaded images.`
            : data.assistantReply || "Your video is ready with matched style, motion, and narration.";

        const replyMsg: ChatMessage = {
          id: uid("msg"),
          role: "assistant",
          kind: "video_result",
          text: replyText,
          videoStyleLabel: data.detectedStyle || "Auto Style",
          styleReason: data.styleReason,
          autoFilledCount: autoCount,
          publishKit: data.publishKit || undefined,
          timestamp: Date.now(),
        };

        setProject((prev) => {
          if (prev.id !== opts.targetProjectId) return prev;
          return {
            ...prev,
            title: data.title?.trim() || prev.title,
            detectedStyle: data.detectedStyle?.trim() || prev.detectedStyle,
            assets: opts.assetsForVideo,
            prompt: opts.scriptPrompt,
            scenes: builtScenes,
            publishKit: data.publishKit || prev.publishKit,
            messages: [...prev.messages, replyMsg],
          };
        });

        setCurrentTimeSec(0);
        setIsAnalyzing(false);

        await synthesizeAllVoices(opts.targetProjectId, builtScenes, opts.voice, opts.voiceStyle);
      } catch (err) {
        if (activeProjectIdRef.current !== opts.targetProjectId) return;
        const msg = err instanceof Error ? err.message : "Something went wrong while building your video.";
        setProject((prev) =>
          prev.id !== opts.targetProjectId
            ? prev
            : {
                ...prev,
                messages: [
                  ...prev.messages,
                  {
                    id: uid("msg"),
                    role: "assistant",
                    kind: "text",
                    text: `I ran into an issue: ${msg}`,
                    timestamp: Date.now(),
                  },
                ],
              }
        );
        notify(msg, "error");
        setIsAnalyzing(false);
      }
    },
    [notify, pausePlayback, synthesizeAllVoices]
  );

  const handleAddPendingImages = useCallback(
    async (fileList: FileList) => {
      const validFiles = Array.from(fileList).filter((f) =>
        ["image/png", "image/jpeg", "image/webp"].includes(f.type)
      );
      if (validFiles.length === 0) {
        notify("Please select PNG, JPG, or WebP images.", "error");
        return;
      }
      const remaining = Math.max(0, 16 - pendingImages.length);
      if (remaining === 0) {
        notify("Maximum of 16 images per video.", "info");
        return;
      }
      try {
        const processed = await Promise.all(validFiles.slice(0, remaining).map((f) => processImageFile(f)));
        setPendingImages((prev) => [...prev, ...processed]);
      } catch (err) {
        notify(err instanceof Error ? err.message : "Could not read images.", "error");
      }
    },
    [notify, pendingImages.length]
  );

  const handleComposerSubmit = useCallback(async () => {
    const hasNewImages = pendingImages.length > 0;
    const assetsForVideo = hasNewImages ? [...pendingImages] : [...project.assets];

    if (assetsForVideo.length === 0) {
      notify("Attach at least one image first.", "error");
      return;
    }

    const scriptText = composerText.trim() || project.prompt;
    const styleLabel = VIDEO_STYLE_OPTIONS.find((s) => s.id === project.requestedStyle)?.label || "Auto Style";

    const userMsg: ChatMessage = {
      id: uid("msg"),
      role: "user",
      kind: "upload",
      text:
        composerText.trim() ||
        (hasNewImages ? "Create a voiced video from these images." : "Update this video."),
      images: hasNewImages ? [...pendingImages] : undefined,
      aspectRatio: project.aspectRatio,
      videoStyleLabel: styleLabel,
      timestamp: Date.now(),
    };

    setPendingImages([]);
    setComposerText("");

    await runDirectorPipeline({
      targetProjectId: project.id,
      assetsForVideo,
      scriptPrompt: scriptText,
      aspectRatio: project.aspectRatio,
      requestedStyle: project.requestedStyle,
      voice: project.voice,
      voiceStyle: project.voiceStyle,
      userMessage: userMsg,
    });
  }, [composerText, notify, pendingImages, project, runDirectorPipeline]);

  const handleAddFramesToCurrentVideo = useCallback(
    async (fileList: FileList) => {
      const validFiles = Array.from(fileList).filter((f) =>
        ["image/png", "image/jpeg", "image/webp"].includes(f.type)
      );
      if (validFiles.length === 0) {
        notify("Please select PNG, JPG, or WebP images.", "error");
        return;
      }

      try {
        const added = await Promise.all(validFiles.slice(0, 12).map((f) => processImageFile(f)));
        const merged = [...project.assets, ...added].slice(0, 16);
        const userMsg: ChatMessage = {
          id: uid("msg"),
          role: "user",
          kind: "upload",
          text: `Added ${added.length} extra frame${added.length === 1 ? "" : "s"} to this video.`,
          images: added,
          aspectRatio: project.aspectRatio,
          timestamp: Date.now(),
        };

        await runDirectorPipeline({
          targetProjectId: project.id,
          assetsForVideo: merged,
          scriptPrompt: project.prompt,
          aspectRatio: project.aspectRatio,
          requestedStyle: project.requestedStyle,
          voice: project.voice,
          voiceStyle: project.voiceStyle,
          userMessage: userMsg,
        });
      } catch (err) {
        notify(err instanceof Error ? err.message : "Could not process images.", "error");
      }
    },
    [notify, project, runDirectorPipeline]
  );

  const handleDownloadVideo = useCallback(async () => {
    if (project.scenes.length === 0 || isExporting) return;
    pausePlayback();
    setIsExporting(true);
    setExportProgress(0);
    setExportLabel("Preparing your video…");

    const targetId = project.id;
    try {
      const output = await exportTimelineVideo(
        project.scenes,
        {
          aspectRatio: project.aspectRatio,
          resolution: "720p",
          fps: 30,
          includeCaptions: project.showCaptions,
          includeHeadlines: project.showHeadlines,
          captionStyle: project.captionStyle,
        },
        (fraction, label) => {
          setExportProgress(fraction);
          setExportLabel(label);
        }
      );

      const safeName =
        project.title
          .toLowerCase()
          .replace(/[^a-z0-9]+/g, "-")
          .replace(/^-|-$/g, "") || "flowcut-video";
      const filename = `${safeName}.${output.extension}`;

      const link = document.createElement("a");
      link.href = output.url;
      link.download = filename;
      document.body.appendChild(link);
      link.click();
      link.remove();

      setExportedFilename(filename);
      setTimeout(() => URL.revokeObjectURL(output.url), 10_000);

      let kit = project.publishKit;
      if (!kit) {
        const fullScript = project.scenes.map((s) => s.narration).join(" ");
        const res = await fetch("/api/publish-kit", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            title: project.title,
            videoStyle: project.detectedStyle || project.requestedStyle,
            aspectRatio: project.aspectRatio,
            script: fullScript,
          }),
        });
        if (res.ok) {
          const d = (await res.json().catch(() => ({}))) as { publishKit?: PublishKit };
          if (d.publishKit) kit = d.publishKit;
        }
      }

      if (kit && activeProjectIdRef.current === targetId) {
        setProject((prev) =>
          prev.id !== targetId
            ? prev
            : {
                ...prev,
                publishKit: kit,
                messages: [
                  ...prev.messages,
                  {
                    id: uid("msg"),
                    role: "assistant",
                    kind: "publish_kit",
                    text: "Downloaded! Here are ready-to-copy titles, captions, and hashtags for YouTube, TikTok, and Instagram.",
                    publishKit: kit,
                    timestamp: Date.now(),
                  },
                ],
              }
        );
      }

      notify(
        output.extension === "mp4"
          ? `Downloaded ${filename} + publish kit ready.`
          : `Downloaded ${filename} (WebM in this browser) + publish kit ready.`,
        "success"
      );
    } catch (err) {
      notify(err instanceof Error ? err.message : "Export failed.", "error");
    } finally {
      setIsExporting(false);
    }
  }, [isExporting, notify, pausePlayback, project]);

  const handleNewChat = useCallback(() => {
    pausePlayback();
    const fresh = createEmptyProject();
    activeProjectIdRef.current = fresh.id;
    setProject(fresh);
    setPendingImages([]);
    setComposerText("");
    setCurrentTimeSec(0);
    setExportedFilename(undefined);
    setIsAnalyzing(false);
    setIsSynthesizingVoices(false);
    savePrefs({ lastProjectId: fresh.id });
  }, [pausePlayback]);

  const handleLoadDemo = useCallback(() => {
    pausePlayback();
    const demo = createDemoProject();
    activeProjectIdRef.current = demo.id;
    setProject(demo);
    setPendingImages([]);
    setComposerText("");
    setCurrentTimeSec(0);
    setExportedFilename(undefined);
  }, [pausePlayback]);

  const handleSelectProject = useCallback(
    (target: Project) => {
      pausePlayback();
      activeProjectIdRef.current = target.id;
      setProject(target);
      setPendingImages([]);
      setComposerText("");
      setCurrentTimeSec(0);
      setExportedFilename(undefined);
      setIsAnalyzing(false);
      setIsSynthesizingVoices(false);
      savePrefs({ lastProjectId: target.id });
    },
    [pausePlayback]
  );

  const handleDeleteProject = useCallback(
    async (projectId: string) => {
      await deleteProjectById(projectId).catch(() => undefined);
      setProjects((prev) => prev.filter((p) => p.id !== projectId));
      if (project.id === projectId) handleNewChat();
      notify("Chat deleted.", "info");
    },
    [handleNewChat, notify, project.id]
  );

  const handleUpdateSceneNarration = useCallback((sceneId: string, narration: string) => {
    setProject((prev) => ({
      ...prev,
      scenes: prev.scenes.map((s) =>
        s.id === sceneId ? { ...s, narration, audioStatus: s.audioDataUrl ? "idle" : s.audioStatus } : s
      ),
    }));
  }, []);

  const latestVideoMsgIndex = useMemo(() => {
    for (let i = project.messages.length - 1; i >= 0; i--) {
      if (project.messages[i].kind === "video_result") return i;
    }
    return -1;
  }, [project.messages]);

  return (
    <div className="h-screen flex bg-[#0B0D10] text-[#F1F3F5] overflow-hidden">
      <ChatSidebar
        projects={projects}
        activeProjectId={project.id}
        isOpen={sidebarOpen}
        onCloseMobile={() => setSidebarOpen(false)}
        onCollapseDesktop={() => setSidebarOpen(false)}
        onNewChat={handleNewChat}
        onSelectProject={handleSelectProject}
        onDeleteProject={(id) => void handleDeleteProject(id)}
      />

      <div className="flex-1 min-w-0 flex flex-col overflow-hidden">
        {/* Minimal ChatGPT / Claude-style header with coupled icon button */}
        <header className="h-14 shrink-0 px-3 sm:px-4 border-b border-[#232832] bg-[#0B0D10] flex items-center justify-between gap-3">
          <div className="flex items-center gap-2 min-w-0">
            {!sidebarOpen && (
              <button
                type="button"
                onClick={() => setSidebarOpen(true)}
                aria-label="Open sidebar"
                title="Open sidebar"
                className="hidden md:inline-flex w-9 h-9 rounded-lg text-[#8C95A6] hover:text-[#F1F3F5] hover:bg-[#171B22] items-center justify-center transition-colors cursor-pointer"
              >
                <PanelLeftOpen className="w-4 h-4" />
              </button>
            )}
            <button
              type="button"
              onClick={() => setSidebarOpen(true)}
              aria-label="Open chats"
              title="Open chats"
              className="md:hidden w-9 h-9 rounded-lg text-[#8C95A6] hover:text-[#F1F3F5] hover:bg-[#171B22] inline-flex items-center justify-center transition-colors cursor-pointer"
            >
              <PanelLeftOpen className="w-4 h-4" />
            </button>
            <span className="text-sm font-medium text-[#F1F3F5] truncate">
              {project.title}
            </span>
          </div>

          <button
            type="button"
            onClick={handleNewChat}
            aria-label="New chat"
            title="New chat"
            className="w-9 h-9 rounded-lg text-[#B8C0CC] hover:text-[#F1F3F5] hover:bg-[#171B22] inline-flex items-center justify-center transition-colors shrink-0 cursor-pointer"
          >
            <SquarePen className="w-4 h-4" />
          </button>
        </header>

        {/* Main Chat Area */}
        <div className="flex-1 min-h-0 flex flex-col overflow-hidden">
          <div className="flex-1 overflow-y-auto px-4 py-6">
            {project.messages.length === 0 ? (
              <div className="h-full min-h-[280px] max-w-xl mx-auto flex flex-col items-center justify-center text-center space-y-5">
                <div className="w-10 h-10 rounded-xl border border-[#232832] bg-[#12151A] flex items-center justify-center">
                  <Film className="w-5 h-5 text-[#E5A93C]" />
                </div>
                <div className="space-y-2">
                  <h1 className="font-display text-2xl sm:text-3xl font-semibold tracking-tight text-[#F1F3F5] [text-wrap:balance]">
                    What video are we making today?
                  </h1>
                  <p className="text-sm text-[#8C95A6] leading-relaxed">
                    Attach your images and paste a script. I&apos;ll match the style, add narration, and prepare titles when you download.
                  </p>
                </div>
                <button
                  type="button"
                  onClick={handleLoadDemo}
                  className="inline-flex items-center gap-1.5 text-xs font-medium text-[#E5A93C] hover:text-[#F0BC59] transition-colors cursor-pointer"
                >
                  Try a sample 4-frame video
                  <ArrowRight className="w-3.5 h-3.5" />
                </button>
              </div>
            ) : (
              <div className="max-w-3xl mx-auto space-y-6 pb-4">
                {project.messages.map((msg, idx) => {
                  if (msg.role === "user") {
                    return (
                      <div key={msg.id} className="flex justify-end">
                        <div className="max-w-[85%] rounded-2xl rounded-tr-sm border border-[#2B3240] bg-[#171B22] px-4 py-3 space-y-2.5">
                          {msg.images && msg.images.length > 0 && (
                            <div className="flex flex-wrap gap-2">
                              {msg.images.map((img) => (
                                <img
                                  key={img.id}
                                  src={img.dataUrl}
                                  alt={img.name}
                                  referrerPolicy="no-referrer"
                                  className="w-20 h-14 rounded-md object-cover border border-[#232832]"
                                />
                              ))}
                            </div>
                          )}
                          {msg.text && (
                            <p className="text-sm text-[#F1F3F5] leading-relaxed whitespace-pre-wrap">{msg.text}</p>
                          )}
                          {(msg.aspectRatio || msg.videoStyleLabel) && (
                            <p className="text-[11px] font-mono text-[#8C95A6]">
                              {[msg.aspectRatio, msg.videoStyleLabel].filter(Boolean).join(" · ")}
                            </p>
                          )}
                        </div>
                      </div>
                    );
                  }

                  return (
                    <div key={msg.id} className="flex justify-start">
                      <div className="w-full space-y-3">
                        <div className="flex items-center gap-2 text-xs">
                          <span className="font-display font-semibold text-[#F1F3F5]">FlowCut</span>
                          {msg.videoStyleLabel && (
                            <span className="text-[11px] text-[#8C95A6]">· {msg.videoStyleLabel}</span>
                          )}
                        </div>

                        {msg.text && (
                          <p className="text-sm text-[#E2E8F0] leading-relaxed max-w-2xl">{msg.text}</p>
                        )}

                        {msg.kind === "video_result" && idx === latestVideoMsgIndex && project.scenes.length > 0 && (
                          <ChatVideoCard
                            title={project.title}
                            detectedStyle={project.detectedStyle || msg.videoStyleLabel || "Auto Style"}
                            styleReason={msg.styleReason}
                            scenes={project.scenes}
                            aspectRatio={project.aspectRatio}
                            showCaptions={project.showCaptions}
                            showHeadlines={project.showHeadlines}
                            captionStyle={project.captionStyle}
                            currentTimeSec={currentTimeSec}
                            isPlaying={isPlaying}
                            isMuted={isMuted}
                            isSynthesizingVoices={isSynthesizingVoices}
                            isExporting={isExporting}
                            exportProgress={exportProgress}
                            exportLabel={exportLabel}
                            onTogglePlay={() => {
                              if (isPlaying) pausePlayback();
                              else void startPlaybackFrom(currentTimeSec);
                            }}
                            onRestart={() => {
                              if (isPlaying) void startPlaybackFrom(0);
                              else setCurrentTimeSec(0);
                            }}
                            onSeek={(t) => {
                              if (isPlaying) void startPlaybackFrom(t);
                              else setCurrentTimeSec(t);
                            }}
                            onToggleMute={() =>
                              setIsMuted((prev) => {
                                const next = !prev;
                                if (next && isPlaying) {
                                  activeAudioNodesRef.current.forEach((n) => {
                                    try {
                                      n.stop();
                                    } catch {
                                      // already stopped
                                    }
                                  });
                                  activeAudioNodesRef.current = [];
                                }
                                return next;
                              })
                            }
                            onToggleCaptions={() =>
                              setProject((prev) => ({ ...prev, showCaptions: !prev.showCaptions }))
                            }
                            onGenerateVoices={() =>
                              void synthesizeAllVoices(project.id, project.scenes, project.voice, project.voiceStyle)
                            }
                            onDownloadVideo={() => void handleDownloadVideo()}
                            onAddImagesToCurrentVideo={(files) => void handleAddFramesToCurrentVideo(files)}
                            onUpdateSceneNarration={handleUpdateSceneNarration}
                          />
                        )}

                        {msg.kind === "publish_kit" && msg.publishKit && (
                          <PublishKitCard kit={msg.publishKit} exportedFilename={exportedFilename} />
                        )}
                      </div>
                    </div>
                  );
                })}

                {isAnalyzing && (
                  <div className="flex items-center gap-2.5 text-sm text-[#8C95A6] py-2">
                    <Loader2 className="w-4 h-4 animate-spin text-[#E5A93C]" />
                    <span>Directing scenes, matching style, and completing your full video…</span>
                  </div>
                )}

                <div ref={threadEndRef} />
              </div>
            )}
          </div>

          <ChatComposer
            pendingImages={pendingImages}
            text={composerText}
            aspectRatio={project.aspectRatio}
            requestedStyle={project.requestedStyle}
            voice={project.voice}
            voiceStyle={project.voiceStyle}
            isBusy={isAnalyzing || isSynthesizingVoices || isExporting}
            hasExistingScenes={project.assets.length > 0}
            onTextChange={setComposerText}
            onUploadFiles={handleAddPendingImages}
            onRemoveImage={(id) => setPendingImages((prev) => prev.filter((img) => img.id !== id))}
            onAspectRatioChange={(aspectRatio) => setProject((prev) => ({ ...prev, aspectRatio }))}
            onStyleChange={(requestedStyle) => setProject((prev) => ({ ...prev, requestedStyle }))}
            onVoiceChange={(voice) => setProject((prev) => ({ ...prev, voice }))}
            onVoiceStyleChange={(voiceStyle) => setProject((prev) => ({ ...prev, voiceStyle }))}
            onSubmit={() => void handleComposerSubmit()}
          />
        </div>
      </div>

      <ToastStack toasts={toasts} onDismiss={dismissToast} />
    </div>
  );
}
