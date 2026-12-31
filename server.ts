import "dotenv/config";
import express from "express";
import type { Request, Response } from "express";
import fs from "fs";
import path from "path";
import { fileURLToPath } from "url";
import { GoogleGenAI } from "@google/genai";

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const PORT = Number(process.env.PORT || 3000);
const isProduction = process.env.NODE_ENV === "production";

const ai = new GoogleGenAI({
  apiKey: process.env.GEMINI_API_KEY,
  httpOptions: {
    headers: { "User-Agent": "aistudio-build" },
  },
});

const audioAi = new GoogleGenAI({
  apiKey: process.env.GEMINI_API_KEY,
  apiVersion: "v1beta",
  httpOptions: {
    headers: { "User-Agent": "aistudio-build" },
  },
});

interface IncomingImage {
  id: string;
  name?: string;
  mimeType: string;
  base64: string;
}

interface AnalyzeRequestBody {
  prompt?: string;
  aspectRatio?: "9:16" | "16:9" | "1:1";
  requestedStyle?: string;
  images?: IncomingImage[];
}

interface TtsRequestBody {
  text?: string;
  voice?: string;
  style?: string;
  language?: string;
}

interface PublishKitRequestBody {
  title?: string;
  videoStyle?: string;
  aspectRatio?: "9:16" | "16:9" | "1:1";
  script?: string;
}

const ALLOWED_VOICES = new Set(["Kore", "Puck", "Charon", "Fenrir", "Zephyr"]);
const ALLOWED_MIME = new Set(["image/jpeg", "image/png", "image/webp"]);

function extractErrorDetails(err: unknown): { status: number; message: string } {
  const fallback = { status: 500, message: "Upstream AI request failed." };
  if (!err || typeof err !== "object") return fallback;
  const e = err as { status?: number; statusCode?: number; message?: string };
  const status = typeof e.status === "number" ? e.status : typeof e.statusCode === "number" ? e.statusCode : 500;
  const rawMessage = typeof e.message === "string" && e.message.trim() ? e.message : fallback.message;

  if (status === 403 || rawMessage.includes("PERMISSION_DENIED") || rawMessage.includes("API_KEY_INVALID")) {
    return {
      status: 403,
      message: "Invalid or unauthorized Gemini API key. Check GEMINI_API_KEY in Settings > Secrets.",
    };
  }
  if (status === 429 || rawMessage.includes("RESOURCE_EXHAUSTED")) {
    return {
      status: 429,
      message: "Gemini API rate limit reached. Wait a moment and retry, or check your quota.",
    };
  }
  return { status: status >= 400 && status < 600 ? status : 500, message: rawMessage };
}

function ensureApiKey(res: Response): boolean {
  if (!process.env.GEMINI_API_KEY) {
    res.status(503).json({
      error: "GEMINI_API_KEY is not configured. Add it in Settings > Secrets (or Cloudflare Worker secrets).",
    });
    return false;
  }
  return true;
}

const PUBLISH_KIT_SCHEMA = {
  type: "object",
  properties: {
    youtube: {
      type: "object",
      properties: {
        title: { type: "string", description: "Search-friendly, compelling YouTube title under 70 characters." },
        description: { type: "string", description: "Short 2-3 sentence YouTube description." },
        hashtags: { type: "array", items: { type: "string" } },
      },
      required: ["title", "description", "hashtags"],
    },
    tiktok: {
      type: "object",
      properties: {
        title: { type: "string", description: "Scroll-stopping short hook title for TikTok." },
        caption: { type: "string", description: "Punchy 1-2 sentence TikTok caption." },
        hashtags: { type: "array", items: { type: "string" } },
      },
      required: ["title", "caption", "hashtags"],
    },
    instagram: {
      type: "object",
      properties: {
        title: { type: "string", description: "Clean editorial Reel title/hook for Instagram." },
        caption: { type: "string", description: "Engaging 1-2 sentence Instagram caption." },
        hashtags: { type: "array", items: { type: "string" } },
      },
      required: ["title", "caption", "hashtags"],
    },
  },
  required: ["youtube", "tiktok", "instagram"],
};

const app = express();
app.use(express.json({ limit: "35mb" }));

app.get("/api/health", (_req: Request, res: Response) => {
  res.json({ ok: true, hasKey: Boolean(process.env.GEMINI_API_KEY) });
});

app.post("/api/analyze", async (req: Request, res: Response) => {
  if (!ensureApiKey(res)) return;

  try {
    const body = (req.body || {}) as AnalyzeRequestBody;
    const prompt = typeof body.prompt === "string" ? body.prompt.trim() : "";
    const aspectRatio = body.aspectRatio === "9:16" || body.aspectRatio === "1:1" ? body.aspectRatio : "16:9";
    const requestedStyle =
      typeof body.requestedStyle === "string" && body.requestedStyle.trim() ? body.requestedStyle.trim() : "auto";
    const images = Array.isArray(body.images) ? body.images.slice(0, 16) : [];

    if (images.length === 0) {
      res.status(400).json({ error: "Drop at least one image to create a video." });
      return;
    }

    const validImages: IncomingImage[] = [];
    for (const img of images) {
      if (!img || typeof img.id !== "string" || typeof img.base64 !== "string") continue;
      const mimeType = ALLOWED_MIME.has(img.mimeType) ? img.mimeType : "image/jpeg";
      const cleanBase64 = img.base64.includes(",") ? img.base64.split(",")[1] : img.base64;
      if (!cleanBase64 || cleanBase64.length < 32) continue;
      validImages.push({
        id: img.id,
        name: typeof img.name === "string" ? img.name : `Frame ${validImages.length + 1}`,
        mimeType,
        base64: cleanBase64,
      });
    }

    if (validImages.length === 0) {
      res.status(400).json({ error: "No valid PNG, JPG, or WebP images were provided." });
      return;
    }

    const contentBlocks: Array<
      | { type: "image"; mime_type: string; data: string }
      | { type: "text"; text: string }
    > = [];

    validImages.forEach((img, index) => {
      contentBlocks.push({
        type: "text",
        text: `Image ${index + 1} (imageId: "${img.id}", filename: "${img.name}"):`,
      });
      contentBlocks.push({
        type: "image",
        mime_type: img.mimeType,
        data: img.base64,
      });
    });

    const userBrief =
      prompt ||
      "Create a concise, cinematic short video narrating what unfolds across these frames.";

    const styleInstruction =
      requestedStyle === "auto"
        ? "Automatically inspect the lighting, subject, mood, and composition of the uploaded images and pick the best matching video style (for example: Cinematic Documentary, Calm Editorial, Bold Social Reel, Architectural Film, or Atmospheric Story)."
        : `Use the user's chosen video style: "${requestedStyle}". Adapt motion, pacing, color grade, and narration tone to match.`;

    contentBlocks.push({
      type: "text",
      text:
        `Target aspect ratio: ${aspectRatio}.\n` +
        `Uploaded image count: ${validImages.length}.\n` +
        `Style direction: ${styleInstruction}\n\n` +
        `User voiceover script / prompt:\n"""\n${userBrief}\n"""\n\n` +
        `Instructions (ALWAYS deliver a COMPLETE ready-to-render video — never stop to ask the user to upload more images):\n` +
        `1. Build the complete ordered storyboard in "scenes" covering every beat of the voiceover script.\n` +
        `2. Use ONLY valid imageIds from the uploaded list.\n` +
        `3. Use each uploaded image first for its best-matching beat (isAutoVariant: false, frameType: "photo").\n` +
        `4. If the script needs more scenes than the ${validImages.length} uploaded images, AUTOMATICALLY complete those extra scenes using either:\n` +
        `   - frameType: "photo" with isAutoVariant: true, reusing the closest matching imageId with a DIFFERENT cropFocus ("left" | "right" | "top" | "bottom" | "center"), a different motionPreset, and a subtly varied colorGrade so the cut feels fresh and intentional; OR\n` +
        `   - frameType: "title-card" with isAutoVariant: true for dramatic chapter breaks or closing call-to-action beats (still supply the best matching imageId as backdrop tint).\n` +
        `5. Count how many scenes have isAutoVariant: true in autoFilledCount, and explain briefly in assistantReply what style you picked and how you completed the full video.\n` +
        `6. Also generate ready-to-post publishKit titles, captions/descriptions, and 4-6 clean hashtags (with #) for YouTube, TikTok, and Instagram.\n` +
        `7. Keep narration natural and spoken-ready (no stage directions, no quotes).`,
    });

    const interaction = await ai.interactions.create({
      model: "gemini-helium",
      system_instruction:
        "You are a senior film director and video editor assisting a creator in a calm chat app. Always finish the complete video storyboard right away—automatically filling any extra beats using smart reframed crops and clean editorial title cards—and generate cohesive social publish copy.",
      input: contentBlocks,
      store: false,
      response_format: {
        type: "text",
        mime_type: "application/json",
        schema: {
          type: "object",
          properties: {
            title: { type: "string" },
            detectedStyle: { type: "string" },
            styleReason: { type: "string" },
            assistantReply: { type: "string", description: "Friendly 1-2 sentence chat reply summarizing the style and finished video." },
            autoFilledCount: { type: "integer" },
            scenes: {
              type: "array",
              items: {
                type: "object",
                properties: {
                  imageId: { type: "string" },
                  frameType: { type: "string", enum: ["photo", "title-card"] },
                  isAutoVariant: { type: "boolean" },
                  cropFocus: { type: "string", enum: ["center", "left", "right", "top", "bottom"] },
                  imageSummary: { type: "string" },
                  headline: { type: "string" },
                  narration: { type: "string" },
                  motionPreset: {
                    type: "string",
                    enum: ["zoom-in", "zoom-out", "pan-left", "pan-right", "static"],
                  },
                  transition: {
                    type: "string",
                    enum: ["crossfade", "fade-black", "cut"],
                  },
                  colorGrade: {
                    type: "string",
                    enum: ["natural", "warm-cinema", "cool-slate", "vivid", "noir"],
                  },
                  suggestedDurationSec: { type: "number" },
                },
                required: [
                  "imageId",
                  "frameType",
                  "isAutoVariant",
                  "cropFocus",
                  "imageSummary",
                  "headline",
                  "narration",
                  "motionPreset",
                  "transition",
                  "colorGrade",
                  "suggestedDurationSec",
                ],
              },
            },
            publishKit: PUBLISH_KIT_SCHEMA,
          },
          required: [
            "title",
            "detectedStyle",
            "styleReason",
            "assistantReply",
            "autoFilledCount",
            "scenes",
            "publishKit",
          ],
        },
      },
    });

    const rawText = interaction.output_text?.trim();
    if (!rawText) {
      res.status(502).json({ error: "Model returned an empty response. Please try again." });
      return;
    }

    const parsed = JSON.parse(rawText) as {
      title?: string;
      detectedStyle?: string;
      styleReason?: string;
      assistantReply?: string;
      autoFilledCount?: number;
      scenes?: Array<{ imageId: string; isAutoVariant?: boolean }>;
      publishKit?: unknown;
    };

    const allowedIds = new Set(validImages.map((v) => v.id));
    const scenes = Array.isArray(parsed.scenes)
      ? parsed.scenes.filter((s) => s && allowedIds.has(s.imageId))
      : [];

    if (scenes.length === 0) {
      res.status(502).json({ error: "Could not map scenes back to your uploaded images. Please retry." });
      return;
    }

    const autoFilledCount = scenes.filter((s) => s.isAutoVariant).length;

    res.json({
      title: parsed.title?.trim() || "Untitled Flow Video",
      detectedStyle: parsed.detectedStyle?.trim() || "Cinematic Story",
      styleReason: parsed.styleReason?.trim() || "",
      assistantReply:
        parsed.assistantReply?.trim() ||
        "Your complete storyboard is ready with matched pacing, motion, and narration.",
      autoFilledCount,
      scenes,
      publishKit: parsed.publishKit || null,
    });
  } catch (err) {
    console.error("[/api/analyze] error:", err);
    const details = extractErrorDetails(err);
    res.status(details.status).json({ error: details.message });
  }
});

app.post("/api/publish-kit", async (req: Request, res: Response) => {
  if (!ensureApiKey(res)) return;

  try {
    const body = (req.body || {}) as PublishKitRequestBody;
    const script = typeof body.script === "string" ? body.script.trim() : "";
    const title = typeof body.title === "string" ? body.title.trim() : "Untitled Video";
    const videoStyle = typeof body.videoStyle === "string" ? body.videoStyle.trim() : "Cinematic";
    const aspectRatio = body.aspectRatio === "9:16" || body.aspectRatio === "1:1" ? body.aspectRatio : "16:9";

    if (!script) {
      res.status(400).json({ error: "Video script is required to generate platform titles." });
      return;
    }

    const interaction = await ai.interactions.create({
      model: "gemini-helium",
      system_instruction:
        "You are a social video strategist crafting high-converting, concise titles, captions/descriptions, and hashtags for YouTube, TikTok, and Instagram Reels.",
      input:
        `Video working title: "${title}"\n` +
        `Style: ${videoStyle}\n` +
        `Aspect ratio: ${aspectRatio}\n` +
        `Full voiceover narration:\n"""\n${script}\n"""\n\n` +
        `Return platform-tailored publish copy matching the JSON schema. Include 4-6 clean hashtags starting with # per platform.`,
      store: false,
      response_format: {
        type: "text",
        mime_type: "application/json",
        schema: PUBLISH_KIT_SCHEMA,
      },
    });

    const rawText = interaction.output_text?.trim();
    if (!rawText) {
      res.status(502).json({ error: "Could not generate publish metadata." });
      return;
    }

    res.json({ publishKit: JSON.parse(rawText) });
  } catch (err) {
    console.error("[/api/publish-kit] error:", err);
    const details = extractErrorDetails(err);
    res.status(details.status).json({ error: details.message });
  }
});

app.post("/api/tts", async (req: Request, res: Response) => {
  if (!ensureApiKey(res)) return;

  try {
    const body = (req.body || {}) as TtsRequestBody;
    const text = typeof body.text === "string" ? body.text.trim() : "";
    if (!text) {
      res.status(400).json({ error: "Narration text is required for voiceover generation." });
      return;
    }
    if (text.length > 1500) {
      res.status(400).json({ error: "Keep single-scene narration under 1,500 characters." });
      return;
    }

    const voice = typeof body.voice === "string" && ALLOWED_VOICES.has(body.voice) ? body.voice : "Kore";
    const style =
      typeof body.style === "string" && body.style.trim()
        ? body.style.trim().slice(0, 180)
        : "Calm, warm, documentary storyteller";
    const language = typeof body.language === "string" && body.language.trim() ? body.language.trim() : "en-US";

    const interaction = await audioAi.interactions.create({
      model: "gemini-3.8-flash-lite-tts",
      input: [
        {
          type: "text",
          text,
          annotations: [{ type: "speech_metadata", style }],
        },
      ],
      response_format: { type: "audio" },
      generation_config: {
        speech_config: [{ language, voice }],
      },
      store: false,
    });

    const audio = interaction.output_audio;
    if (!audio?.data) {
      res.status(502).json({ error: "Gemini TTS returned no audio data. Please try again." });
      return;
    }

    res.json({
      audioBase64: audio.data,
      mimeType: audio.mime_type || "audio/wav",
      voice,
    });
  } catch (err) {
    console.error("[/api/tts] error:", err);
    const details = extractErrorDetails(err);
    res.status(details.status).json({ error: details.message });
  }
});

async function startServer() {
  if (!isProduction) {
    const { createServer: createViteServer } = await import("vite");
    const vite = await createViteServer({
      server: {
        middlewareMode: true,
        hmr: process.env.DISABLE_HMR !== "true",
        watch: process.env.DISABLE_HMR === "true" ? null : {},
      },
      appType: "spa",
    });
    app.use(vite.middlewares);
  } else {
    const distDir = path.resolve(__dirname, "dist");
    if (fs.existsSync(distDir)) {
      app.use(express.static(distDir));
      app.get("*", (_req: Request, res: Response) => {
        res.sendFile(path.join(distDir, "index.html"));
      });
    }
  }

  app.listen(PORT, "0.0.0.0", () => {
    console.log(`FlowCut Studio listening on http://localhost:${PORT}`);
  });
}

startServer().catch((err) => {
  console.error("Failed to start server:", err);
  process.exit(1);
});
