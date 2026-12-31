# FlowCut Studio

Chat-based studio that turns uploaded images (such as Google Flow frames) and a voiceover script into an edited, voiced video ready to export in `9:16`, `16:9`, or `1:1` — plus ready-to-copy titles, captions, and hashtags for YouTube, TikTok, and Instagram.

## Features

- ChatGPT / Claude-style interface with collapsible chat history stored locally in IndexedDB
- Single-row mobile-friendly composer with image attachments, aspect ratio, video style (`Auto Style` default), and voiceover settings
- Automatic scene completion when a script has more beats than uploaded frames (reframed crops, varied camera motion/grades, and editorial title cards)
- Natural Gemini TTS voiceover narration synced automatically to each scene's duration
- Browser-side video rendering & download (native MP4 where supported by browser, WebM fallback)
- Post-download publish kit for **YouTube**, **TikTok**, and **Instagram**

## Models Used (Free-Tier Compatible)

- `gemini-helium` — multimodal image understanding, automatic video style detection, storyboard direction, and social publish kit (`/api/analyze`, `/api/publish-kit`)
- `gemini-3.8-flash-lite-tts` (`v1beta`) — natural WAV voiceover narration (`/api/tts`)

> **Note on AI image generation:** Google Gemini image-generation models (`gemini-3.1-flash-lite-image`, `gemini-nano-banana-3`, `gemini-3-pro-image`) require a billing-enabled Gemini API key and are not available on the free tier. Because of that, FlowCut Studio runs all API calls on free-tier Gemini models by default and fills extra scenes automatically with reframed variations and title cards.

## Local Development

```bash
npm install
cp .env.example .env
# Add your GEMINI_API_KEY in .env
npm run dev
```

App runs at `http://localhost:3000`.

## Free Deployment (GitHub + Cloudflare Workers)

See [CLOUDFLARE_DEPLOY.md](./CLOUDFLARE_DEPLOY.md) for step-by-step instructions to push this repository to GitHub and deploy both the frontend and `/api/*` edge proxy together on the Cloudflare Workers Free Plan.
