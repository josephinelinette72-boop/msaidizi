# Msaidizi

The Kisumu Central campaign console. One screen does the job:

- **News feed.** Real articles pulled every morning by n8n (Google News RSS and Kenyan outlets), plus any you add by hand. Press **Draft post** on an item and the assistant writes a Facebook post that responds to it.
- **Weekly plan.** Press **Plan the week** and the assistant proposes two posts a day (morning and evening) for the next seven days, 14 in all, grounded in the news feed and the imported research facts. Each post cites its sources. **Fill open slots** only fills the ones still empty.
- **One approval queue.** Every post, from the news or the plan, waits in the same queue: **To review → Approved → In Buffer** (or **Rejected**). Approve, edit or reject inline. Approved posts go to the official Facebook Page through Buffer, as a Buffer draft or scheduled for their planned day.

- **Photos and graphics.** Attach an event photo or a branded graphic to any post. **Suggest caption** looks at the photo (Gemini vision) and fits the text to it, using only facts from the post's sources. **Make graphic** renders a 1080 × 1080 or 1080 × 1350 card with the candidate's name, the "Bob CEO" alias, a headline and the campaign line.

**Settings** has the candidate research import (with the facts view), the Buffer channel id, the posting mode, the photo library and the graphic colours. That is the whole app, behind a password.

## Setup

Node.js 22 or newer.

```bash
npm install
cp .env.example .env.local   # set CONSOLE_PASSWORD, INGEST_TOKEN, GEMINI_API_KEY (and GROQ_API_KEY as a fallback)
npm run campaign -- import-profile   # or use Settings → Candidate profile in the browser
npm run dev
```

Full Windows walkthrough (Docker Desktop, n8n, Gemini, Groq, Buffer): [docs/outreach-setup.md](docs/outreach-setup.md).

### AI provider

`LLM_PROVIDER=gemini` is the default: Google AI Studio's free tier through its OpenAI-compatible endpoint (`https://generativelanguage.googleapis.com/v1beta/openai/`), model `gemini-3.6-flash`, with `gemini-3.5-flash-lite` as a backup model. Groq (`openai/gpt-oss-120b`) is the fallback provider. If Gemini is overloaded, rate limited or has no key, the call moves to Groq automatically. `LLM_PROVIDER=groq` makes Groq primary. `LLM_MODEL` overrides the primary model only. All calls are Chat Completions with a strict JSON schema; if a provider rejects the schema, the same call is retried in JSON mode.

The UI never mentions keys or providers. When no provider can answer, it says *"Assistant is unavailable right now, try again shortly."* The real reason goes to the server log only.

`gemini-2.5-flash` is not used: Google has deprecated it for new projects. `gemini-3.8-flash` is also free but was timing out under load when this was built; set `LLM_MODEL=gemini-3.8-flash` to try it.

## Photos, graphics and Buffer images

- **Library** (Settings → Photos and graphics, or **Add image** on a post): JPG, PNG or WebP up to 8 MB. Each upload is decoded, rotated upright, scaled to at most 2048 px and re-encoded as JPEG with sharp, which drops all EXIF, GPS, XMP and IPTC data. Files live in `data/media/` (gitignored) with an index in `data/media.json`.
- **Consent.** An upload needs the box *Everyone who can be recognised in this photo agreed to appear in the campaign's posts*. If the photo shows children, a second box confirms a parent's or guardian's consent, with a warning about naming children and close-ups. The server enforces both. Posts with a photo of children carry a review warning.
- **Suggest caption** (`POST /api/posts/:id/caption`) sends the photo (as an `image_url` data URI, 1024 px) with the post, its cited sources and the candidate facts to a vision model: Gemini, or xAI if keyed; Groq's model cannot read images and is skipped. The photo is not a source: no headcounts, names, places, banners or party colours from the photo. The suggestion lists what it left out and flags any number not found in the material. Nothing is saved until you press **Use this caption**, and the post goes back to review.
- **Graphics** (`POST /api/media/graphic`) are rendered on the server with `next/og` (satori + resvg) and the bundled Geist font. Templates: photo with overlay, photo above a colour panel, solid colour. The only text is the candidate's name, the alias, your headline (run through the guardrails) and "Campaign team of …". No logos or party branding. Colours are set in Settings.
- **Buffer.** Buffer's API has no upload endpoint (`createPost` takes `assets: [{ image: { url, metadata: { altText } } }]` and fetches the file itself). With `PUBLIC_MEDIA_BASE_URL` set to the console's public https address, the outbox hands workflow 02 a link `…/media/<random token>.jpg` that is served without sign-in, but only while its post is approved or in Buffer. Without it (localhost), a post with an image always goes to Buffer as a draft, the card says so, and **Download image** saves the file to attach in Buffer.

## Guardrails (all in code)

- **Human approval.** Approval is a signed-in console action with an "I checked every claim against its source" confirmation. Editing an approved post sends it back to review. n8n's token can only ingest news, fetch approved posts and report a Buffer result.
- **Sources.** Every post cites at least one URL that is on record (an ingested news item or an imported research source). The assistant sees short source ids, not free URLs, and any post it writes without a valid source is dropped.
- **Campaign decisions** (`user-decisions.json`): no party (ODM or any other), no family relationship (Grace Onyango), never name or quote Kavin Makavi. Weekly Citizen claims are allowed but must be attributed and cite the link. Facts that break these rules are withheld at import and never reach the model; any text that breaks them is blocked.
- **Disclosure.** The text sent to Buffer is the body, then `Source: <url>` lines, then "Posted by the campaign team of Hon. Edward Onyango."
- **No automated engagement.** No fake or supporter accounts, no auto likes, reshares or comments. Text that reads as a hidden supporter, mentions extra accounts or bots, spams, offers rewards or targets an ethnic or religious group is blocked. Critical wording next to another named person is blocked.
- **No dummy data.** Nothing is seeded; every list starts empty.

Checks: `npm run check:outreach` (guardrails, importer, queue flow, weekly plan dates, outbox modes, n8n auth, provider order, media consent, EXIF/GPS stripping, graphic sizes, image links and workflow 02's Buffer payload). It uses a throwaway data folder.

## CLI

```bash
npm run -s campaign -- import-profile [dir]
npm run -s campaign -- profile
npm run -s campaign -- stats
npm run -s campaign -- check "text to run through the guardrails"
```

## Security

- Password gate. The session cookie is httpOnly, SameSite=Lax, 14 days, and Secure in production. Without `CONSOLE_PASSWORD`, production returns 503.
- `data/` is gitignored. Keys live only in `.env.local` and `n8n/.env`.
- The web app uses API keys on free tiers. It cannot use a consumer chat subscription.
- The console's Buffer key, if set, is used only to list channels (read-only).
- `/media/<token>` is the only public route besides login and the n8n token routes. It serves a file only while it is attached to an approved or sent post, under a random 128-bit name. Library photos are never public.
