# Free Deployment: GitHub + Cloudflare Workers

FlowCut Studio ships ready to run on the **Cloudflare Workers Free Plan** (100,000 requests/day + static asset hosting) with automated deploys from **GitHub Actions**. All deployment instructions live here in the repository (not inside the app UI).

## Files Included

- `cloudflare/worker.ts` — Zero-dependency edge Worker serving `/api/health`, `/api/analyze`, `/api/publish-kit`, `/api/tts`, and static `dist/` assets
- `wrangler.toml` — Pre-configured Workers Assets binding (`./dist` → `ASSETS`)
- `.github/workflows/deploy.yml` — Automated CI/CD workflow deploying on every push to `main`

## 1. Push this project to GitHub

```bash
git init
git add .
git commit -m "Initial FlowCut Studio"
git branch -M main
git remote add origin https://github.com/YOUR_USERNAME/flowcut-studio.git
git push -u origin main
```

## 2. Store your Gemini API key in Cloudflare Secrets

Run once via Wrangler CLI (or add it under **Cloudflare Dashboard → Workers & Pages → flowcut-studio → Settings → Variables and Secrets**):

```bash
npx wrangler login
npx wrangler secret put GEMINI_API_KEY
```

Your key stays encrypted server-side and is never included in browser bundles.

## 3. Add GitHub Actions Secrets

In your GitHub repository go to **Settings → Secrets and variables → Actions** and create:

| Secret Name | Where to Find It |
| --- | --- |
| `CLOUDFLARE_API_TOKEN` | Cloudflare Dashboard → My Profile → API Tokens → **Edit Cloudflare Workers** template |
| `CLOUDFLARE_ACCOUNT_ID` | Right sidebar of your Cloudflare Dashboard overview |

## 4. Deploy Together Automatically

Push any commit to `main` (or trigger **Run workflow** in GitHub → **Actions**). GitHub Actions executes:

1. `npm install`
2. `npm run build` (outputs static Vite app into `dist/`)
3. `wrangler deploy` (publishes `cloudflare/worker.ts` + `dist/` together on one free `*.workers.dev` URL)

## API Routes & Free-Tier Models

| Route | Model | Purpose |
| --- | --- | --- |
| `GET /api/health` | — | Readiness check (`hasKey`) |
| `POST /api/analyze` | `gemini-helium` | Vision analysis, auto style detection, full storyboard JSON & publish kit |
| `POST /api/publish-kit` | `gemini-helium` | Generates YouTube, TikTok & Instagram titles/captions/hashtags |
| `POST /api/tts` | `gemini-3.8-flash-lite-tts` (`v1beta`) | Generates natural WAV voiceover narration |

Heavy video encoding runs 100% client-side via HTML5 Canvas, Web Audio, and `MediaRecorder`, so no paid FFmpeg server is needed.

## Optional: Enabling Paid AI Image Generation Later

Gemini image-generation models (`gemini-3.1-flash-lite-image`, `gemini-nano-banana-3`, `gemini-3-pro-image`) require a billing-enabled Gemini API key. If you upgrade your key later, you can add a `/api/generate-image` route in `server.ts` and `cloudflare/worker.ts` calling `https://generativelanguage.googleapis.com/v1beta/interactions` with `response_format: { type: "image", aspect_ratio }`.
