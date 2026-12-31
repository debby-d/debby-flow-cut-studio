import type { MediaAsset, Project, PublishKit, Scene } from "../types";
import { DEFAULT_ADJUSTMENTS } from "../types";
import { uid } from "./mediaUtils";

const DEMO_ASSETS: MediaAsset[] = [
  {
    id: "b7e45b9e-63f6-4fd1-8a8b-2f2c9d100001",
    name: "01_canyon_sanctuary.jpg",
    mimeType: "image/jpeg",
    dataUrl: "/src/assets/images/flow_demo_dawn_desert_1798211212999.jpg",
    width: 1408,
    height: 768,
  },
  {
    id: "b7e45b9e-63f6-4fd1-8a8b-2f2c9d100002",
    name: "02_reflecting_courtyard.jpg",
    mimeType: "image/jpeg",
    dataUrl: "/src/assets/images/flow_demo_courtyard_water_1798211212735.jpg",
    width: 1408,
    height: 768,
  },
  {
    id: "b7e45b9e-63f6-4fd1-8a8b-2f2c9d100003",
    name: "03_morning_pourover.jpg",
    mimeType: "image/jpeg",
    dataUrl: "/src/assets/images/flow_demo_pour_over_1798211213797.jpg",
    width: 1408,
    height: 768,
  },
  {
    id: "b7e45b9e-63f6-4fd1-8a8b-2f2c9d100004",
    name: "04_twilight_pavilion.jpg",
    mimeType: "image/jpeg",
    dataUrl: "/src/assets/images/flow_demo_twilight_glow_1798211213285.jpg",
    width: 1408,
    height: 768,
  },
];

const DEMO_PUBLISH_KIT: PublishKit = {
  youtube: {
    title: "Inside a Quiet Desert Sanctuary From Sunrise to Dusk",
    description:
      "A calm visual study of concrete, sandstone, and light across one day in the canyon. From morning mist and reflecting pools to warm twilight glass.",
    hashtags: ["#Architecture", "#DesertDesign", "#Minimalism", "#CinematicShort", "#SlowLiving"],
  },
  tiktok: {
    title: "POV: Waking up in a canyon sanctuary",
    caption: "First light, still water, slow pour-over, and twilight glow. Save this for your next quiet escape.",
    hashtags: ["#architecture", "#desertvibes", "#slowmorning", "#aesthetic", "#design"],
  },
  instagram: {
    title: "One quiet day between concrete and sandstone",
    caption: "Tracing how golden morning light shifts to cool indigo dusk around a minimalist desert pavilion.",
    hashtags: ["#architecturalphotography", "#desertretreat", "#minimalarchitecture", "#reels", "#slowliving"],
  },
};

export function createEmptyProject(): Project {
  return {
    id: crypto.randomUUID(),
    title: "New Flow Video",
    updatedAt: Date.now(),
    aspectRatio: "9:16",
    requestedStyle: "auto",
    detectedStyle: "",
    prompt: "",
    voice: "Kore",
    voiceStyle: "Calm, warm documentary storyteller",
    showCaptions: true,
    captionStyle: "cinema",
    showHeadlines: true,
    assets: [],
    scenes: [],
    publishKit: null,
    messages: [],
  };
}

export function createDemoProject(): Project {
  const scenes: Scene[] = [
    {
      id: "b7e45b9e-63f6-4fd1-8a8b-2f2c9d100011",
      imageId: DEMO_ASSETS[0].id,
      imageUrl: DEMO_ASSETS[0].dataUrl,
      imageName: DEMO_ASSETS[0].name,
      imageSummary: "Brutalist concrete sanctuary emerging from canyon mist at first light.",
      frameType: "photo",
      headline: "First Light",
      narration: "Before the desert wakes, concrete and sandstone share the first quiet shaft of morning light.",
      motionPreset: "zoom-in",
      transition: "crossfade",
      colorGrade: "warm-cinema",
      adjustments: { ...DEFAULT_ADJUSTMENTS, warmth: 0.08, vignette: 0.28 },
      durationSec: 5.5,
      paddingSec: 0.45,
      audioStatus: "idle",
    },
    {
      id: "b7e45b9e-63f6-4fd1-8a8b-2f2c9d100012",
      imageId: DEMO_ASSETS[1].id,
      imageUrl: DEMO_ASSETS[1].dataUrl,
      imageName: DEMO_ASSETS[1].name,
      imageSummary: "Travertine courtyard with a still black reflecting pool mirroring sunrise.",
      frameType: "photo",
      headline: "Still Horizon",
      narration: "Inside the courtyard, still water doubles the sky and turns architecture into pure silence.",
      motionPreset: "pan-right",
      transition: "crossfade",
      colorGrade: "natural",
      adjustments: { ...DEFAULT_ADJUSTMENTS, contrast: 1.06, vignette: 0.18 },
      durationSec: 5.4,
      paddingSec: 0.45,
      audioStatus: "idle",
    },
    {
      id: "b7e45b9e-63f6-4fd1-8a8b-2f2c9d100013",
      imageId: DEMO_ASSETS[2].id,
      imageUrl: DEMO_ASSETS[2].dataUrl,
      imageName: DEMO_ASSETS[2].name,
      imageSummary: "Ceramic pour-over carafe steaming gently inside a narrow sunbeam.",
      frameType: "photo",
      headline: "Morning Ritual",
      narration: "A slow pour, rising steam, and the unhurried warmth of a morning built for focus.",
      motionPreset: "zoom-out",
      transition: "crossfade",
      colorGrade: "warm-cinema",
      adjustments: { ...DEFAULT_ADJUSTMENTS, warmth: 0.1, contrast: 1.08, vignette: 0.32 },
      durationSec: 5.2,
      paddingSec: 0.45,
      audioStatus: "idle",
    },
    {
      id: "b7e45b9e-63f6-4fd1-8a8b-2f2c9d100014",
      imageId: DEMO_ASSETS[3].id,
      imageUrl: DEMO_ASSETS[3].dataUrl,
      imageName: DEMO_ASSETS[3].name,
      imageSummary: "Warm amber-lit desert pavilion reflected beside deep indigo mountains at dusk.",
      frameType: "photo",
      headline: "After Dusk",
      narration: "By twilight, the glass glows like a lantern, holding the warmth of the day against the cool canyon night.",
      motionPreset: "pan-left",
      transition: "fade-black",
      colorGrade: "cool-slate",
      adjustments: { ...DEFAULT_ADJUSTMENTS, saturation: 1.08, vignette: 0.35 },
      durationSec: 6.0,
      paddingSec: 0.65,
      audioStatus: "idle",
    },
  ];

  const prompt =
    "Create a calm architectural film tracing a quiet day at a desert sanctuary — from first canyon mist and a still reflecting pool to a steaming pour-over ritual and amber twilight glow.";

  const now = Date.now();
  return {
    id: crypto.randomUUID(),
    title: "Canyon Light Retreat",
    updatedAt: now,
    aspectRatio: "16:9",
    requestedStyle: "auto",
    detectedStyle: "Calm Architectural Documentary",
    prompt,
    voice: "Kore",
    voiceStyle: "Calm, warm documentary storyteller",
    showCaptions: true,
    captionStyle: "cinema",
    showHeadlines: true,
    assets: [...DEMO_ASSETS],
    scenes,
    publishKit: DEMO_PUBLISH_KIT,
    messages: [
      {
        id: uid("msg"),
        role: "user",
        kind: "upload",
        text: prompt,
        images: [...DEMO_ASSETS],
        aspectRatio: "16:9",
        videoStyleLabel: "Auto Style",
        timestamp: now - 4000,
      },
      {
        id: uid("msg"),
        role: "assistant",
        kind: "video_result",
        text: "I matched your 4 Google Flow frames to a Calm Architectural Documentary style with gentle camera motion, warm-to-cool grading, and smooth crossfades. Generate the voiceover or hit Download MP4 when you're ready.",
        videoStyleLabel: "Calm Architectural Documentary",
        styleReason: "Warm sandstone morning light shifting cleanly into cool indigo twilight suits slow, meditative pacing.",
        publishKit: DEMO_PUBLISH_KIT,
        timestamp: now - 1000,
      },
    ],
  };
}
