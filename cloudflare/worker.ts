/**
 * FlowCut Studio — Cloudflare Worker (Zero-Dependency Edge API + Static Assets)
 */

export interface Env {
  GEMINI_API_KEY: string;
  ASSETS: {
    fetch: (request: Request) => Promise<Response>;
  };
}

const GEMINI_ENDPOINT = "https://generativelanguage.googleapis.com/v1beta/interactions";
const ALLOWED_VOICES = new Set(["Kore", "Puck", "Charon", "Fenrir", "Zephyr"]);
const ALLOWED_MIME = new Set(["image/jpeg", "image/png", "image/webp"]);

interface GeminiInteractionResponse {
  steps?: Array<{
    type?: string;
    content?: Array<{
      type?: string;
      text?: string;
      data?: string;
      mime_type?: string;
    }>;
  }>;
  output_text?: string;
  output_audio?: {
    data?: string;
    mime_type?: string;
  };
  error?: { message?: string; status?: string };
}

const PUBLISH_KIT_SCHEMA = {
  type: "object",
  properties: {
    youtube: {
      type: "object",
      properties: {
        title: { type: "string" },
        description: { type: "string" },
        hashtags: { type: "array", items: { type: "string" } },
      },
      required: ["title", "description", "hashtags"],
    },
    tiktok: {
      type: "object",
      properties: {
        title: { type: "string" },
        caption: { type: "string" },
        hashtags: { type: "array", items: { type: "string" } },
      },
      required: ["title", "caption", "hashtags"],
    },
    instagram: {
      type: "object",
      properties: {
        title: { type: "string" },
        caption: { type: "string" },
        hashtags: { type: "array", items: { type: "string" } },
      },
      required: ["title", "caption", "hashtags"],
    },
  },
  required: ["youtube", "tiktok", "instagram"],
};

function jsonResponse(payload: unknown, status = 200): Response {
  return new Response(JSON.stringify(payload), {
    status,
    headers: {
      "Content-Type": "application/json",
      "Cache-Control": "no-store",
    },
  });
}

function extractOutputText(data: GeminiInteractionResponse): string {
  if (typeof data.output_text === "string" && data.output_text.trim()) {
    return data.output_text.trim();
  }
  const chunks: string[] = [];
  for (const step of data.steps ?? []) {
    if (step.type === "model_output") {
      for (const block of step.content ?? []) {
        if (block.type === "text" && block.text) chunks.push(block.text);
      }
    }
  }
  return chunks.join("").trim();
}

function extractOutputAudio(data: GeminiInteractionResponse): { data: string; mimeType: string } | null {
  if (data.output_audio?.data) {
    return {
      data: data.output_audio.data,
      mimeType: data.output_audio.mime_type || "audio/wav",
    };
  }
  for (const step of data.steps ?? []) {
    if (step.type === "model_output") {
      for (const block of step.content ?? []) {
        if (block.type === "audio" && block.data) {
          return {
            data: block.data,
            mimeType: block.mime_type || "audio/wav",
          };
        }
      }
    }
  }
  return null;
}

async function handleAnalyze(request: Request, env: Env): Promise<Response> {
  if (!env.GEMINI_API_KEY) {
    return jsonResponse({ error: "GEMINI_API_KEY secret is missing in Cloudflare Worker." }, 503);
  }

  const body = (await request.json().catch(() => null)) as {
    prompt?: string;
    aspectRatio?: string;
    requestedStyle?: string;
    images?: Array<{ id?: string; name?: string; mimeType?: string; base64?: string }>;
  } | null;

  const images = Array.isArray(body?.images) ? body.images.slice(0, 16) : [];
  if (images.length === 0) {
    return jsonResponse({ error: "Drop at least one image to create a video." }, 400);
  }

  const aspectRatio = body?.aspectRatio === "9:16" || body?.aspectRatio === "1:1" ? body.aspectRatio : "16:9";
  const prompt = typeof body?.prompt === "string" ? body.prompt.trim() : "";
  const requestedStyle =
    typeof body?.requestedStyle === "string" && body.requestedStyle.trim() ? body.requestedStyle.trim() : "auto";

  const validImages: Array<{ id: string; name: string; mimeType: string; base64: string }> = [];
  for (const img of images) {
    if (!img?.id || !img?.base64) continue;
    const cleanBase64 = img.base64.includes(",") ? img.base64.split(",")[1] : img.base64;
    if (!cleanBase64 || cleanBase64.length < 32) continue;
    validImages.push({
      id: img.id,
      name: img.name || `Frame ${validImages.length + 1}`,
      mimeType: img.mimeType && ALLOWED_MIME.has(img.mimeType) ? img.mimeType : "image/jpeg",
      base64: cleanBase64,
    });
  }

  if (validImages.length === 0) {
    return jsonResponse({ error: "No valid PNG, JPG, or WebP images were provided." }, 400);
  }

  const input: Array<{ type: "text"; text: string } | { type: "image"; mime_type: string; data: string }> = [];
  validImages.forEach((img, index) => {
    input.push({ type: "text", text: `Image ${index + 1} (imageId: "${img.id}", filename: "${img.name}"):` });
    input.push({ type: "image", mime_type: img.mimeType, data: img.base64 });
  });

  const styleDirection =
    requestedStyle === "auto"
      ? "Automatically inspect the lighting, subject, mood, and framing of the uploaded images and pick the best matching video style."
      : `Use the user's chosen video style: "${requestedStyle}".`;

  input.push({
    type: "text",
    text:
      `Target aspect ratio: ${aspectRatio}. Uploaded images: ${validImages.length}.\n` +
      `Style direction: ${styleDirection}\n\n` +
      `User voiceover script / prompt:\n"""\n${prompt || "Create a concise cinematic short video."}\n"""\n\n` +
      `ALWAYS return a complete storyboard using only uploaded imageIds. If the script needs more scenes than ${validImages.length}, automatically complete extra beats using either reframed photo variants (isAutoVariant: true, frameType: "photo", distinct cropFocus/motionPreset/colorGrade) or editorial title cards (frameType: "title-card", isAutoVariant: true). Also return publishKit for YouTube, TikTok, and Instagram.`,
  });

  const upstream = await fetch(GEMINI_ENDPOINT, {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      "x-goog-api-key": env.GEMINI_API_KEY,
    },
    body: JSON.stringify({
      model: "gemini-helium",
      system_instruction:
        "You are a senior film director assisting a creator in a calm chat app. Always finish the complete video storyboard immediately and return cohesive social publish copy.",
      input,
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
            assistantReply: { type: "string" },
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
                  motionPreset: { type: "string", enum: ["zoom-in", "zoom-out", "pan-left", "pan-right", "static"] },
                  transition: { type: "string", enum: ["crossfade", "fade-black", "cut"] },
                  colorGrade: { type: "string", enum: ["natural", "warm-cinema", "cool-slate", "vivid", "noir"] },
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
    }),
  });

  const data = (await upstream.json().catch(() => ({}))) as GeminiInteractionResponse;
  if (!upstream.ok) {
    return jsonResponse({ error: data.error?.message || `Gemini API returned HTTP ${upstream.status}` }, upstream.status);
  }

  const rawText = extractOutputText(data);
  if (!rawText) {
    return jsonResponse({ error: "Model returned an empty response." }, 502);
  }

  const parsed = JSON.parse(rawText) as {
    title?: string;
    detectedStyle?: string;
    styleReason?: string;
    assistantReply?: string;
    scenes?: Array<{ imageId: string; isAutoVariant?: boolean }>;
    publishKit?: unknown;
  };

  const allowedIds = new Set(validImages.map((v) => v.id));
  const scenes = Array.isArray(parsed.scenes) ? parsed.scenes.filter((s) => s && allowedIds.has(s.imageId)) : [];
  if (scenes.length === 0) {
    return jsonResponse({ error: "Could not map scenes back to uploaded images." }, 502);
  }

  return jsonResponse({
    title: parsed.title?.trim() || "Untitled Flow Video",
    detectedStyle: parsed.detectedStyle?.trim() || "Cinematic Story",
    styleReason: parsed.styleReason?.trim() || "",
    assistantReply: parsed.assistantReply?.trim() || "Your complete storyboard is ready.",
    autoFilledCount: scenes.filter((s) => s.isAutoVariant).length,
    scenes,
    publishKit: parsed.publishKit || null,
  });
}

async function handlePublishKit(request: Request, env: Env): Promise<Response> {
  if (!env.GEMINI_API_KEY) {
    return jsonResponse({ error: "GEMINI_API_KEY secret is missing in Cloudflare Worker." }, 503);
  }
  const body = (await request.json().catch(() => null)) as {
    title?: string;
    videoStyle?: string;
    aspectRatio?: string;
    script?: string;
  } | null;
  const script = typeof body?.script === "string" ? body.script.trim() : "";
  if (!script) return jsonResponse({ error: "Video script is required." }, 400);

  const upstream = await fetch(GEMINI_ENDPOINT, {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      "x-goog-api-key": env.GEMINI_API_KEY,
    },
    body: JSON.stringify({
      model: "gemini-helium",
      system_instruction:
        "You are a social video strategist crafting concise titles, captions/descriptions, and hashtags for YouTube, TikTok, and Instagram Reels.",
      input: `Title: "${body?.title || "Untitled"}"\nStyle: ${body?.videoStyle || "Cinematic"}\nAspect: ${body?.aspectRatio || "16:9"}\nScript:\n${script}`,
      store: false,
      response_format: {
        type: "text",
        mime_type: "application/json",
        schema: PUBLISH_KIT_SCHEMA,
      },
    }),
  });

  const data = (await upstream.json().catch(() => ({}))) as GeminiInteractionResponse;
  if (!upstream.ok) {
    return jsonResponse({ error: data.error?.message || `Gemini API returned HTTP ${upstream.status}` }, upstream.status);
  }
  const rawText = extractOutputText(data);
  if (!rawText) return jsonResponse({ error: "Empty publish kit response." }, 502);
  return jsonResponse({ publishKit: JSON.parse(rawText) });
}

async function handleTts(request: Request, env: Env): Promise<Response> {
  if (!env.GEMINI_API_KEY) {
    return jsonResponse({ error: "GEMINI_API_KEY secret is missing in Cloudflare Worker." }, 503);
  }

  const body = (await request.json().catch(() => null)) as {
    text?: string;
    voice?: string;
    style?: string;
    language?: string;
  } | null;

  const text = typeof body?.text === "string" ? body.text.trim() : "";
  if (!text) return jsonResponse({ error: "Narration text is required." }, 400);
  if (text.length > 1500) return jsonResponse({ error: "Keep narration under 1,500 characters per scene." }, 400);

  const voice = body?.voice && ALLOWED_VOICES.has(body.voice) ? body.voice : "Kore";
  const style = body?.style?.trim().slice(0, 180) || "Calm, warm, documentary storyteller";
  const language = body?.language?.trim() || "en-US";

  const upstream = await fetch(GEMINI_ENDPOINT, {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      "x-goog-api-key": env.GEMINI_API_KEY,
    },
    body: JSON.stringify({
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
    }),
  });

  const data = (await upstream.json().catch(() => ({}))) as GeminiInteractionResponse;
  if (!upstream.ok) {
    return jsonResponse({ error: data.error?.message || `Gemini TTS returned HTTP ${upstream.status}` }, upstream.status);
  }

  const audio = extractOutputAudio(data);
  if (!audio) {
    return jsonResponse({ error: "Gemini TTS returned no audio data." }, 502);
  }

  return jsonResponse({
    audioBase64: audio.data,
    mimeType: audio.mimeType,
    voice,
  });
}

export default {
  async fetch(request: Request, env: Env): Promise<Response> {
    const url = new URL(request.url);

    if (url.pathname === "/api/health" && request.method === "GET") {
      return jsonResponse({ ok: true, hasKey: Boolean(env.GEMINI_API_KEY) });
    }
    if (url.pathname === "/api/analyze" && request.method === "POST") {
      try {
        return await handleAnalyze(request, env);
      } catch (err) {
        return jsonResponse({ error: err instanceof Error ? err.message : "Analyze failed." }, 500);
      }
    }
    if (url.pathname === "/api/publish-kit" && request.method === "POST") {
      try {
        return await handlePublishKit(request, env);
      } catch (err) {
        return jsonResponse({ error: err instanceof Error ? err.message : "Publish kit failed." }, 500);
      }
    }
    if (url.pathname === "/api/tts" && request.method === "POST") {
      try {
        return await handleTts(request, env);
      } catch (err) {
        return jsonResponse({ error: err instanceof Error ? err.message : "TTS failed." }, 500);
      }
    }

    return env.ASSETS.fetch(request);
  },
};
