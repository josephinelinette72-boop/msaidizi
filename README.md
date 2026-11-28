# Msaidizi

The Kisumu Central campaign console. One screen does the job:

- **News feed.** Real articles pulled every morning by n8n (Google News RSS and Kenyan outlets), plus any you add by hand. Press **Draft post** on an item and the assistant writes a Facebook post that responds to it.
- **Weekly plan.** Press **Plan the week** and the assistant proposes two posts a day (morning and evening) for the next seven days, 14 in all, grounded in the news feed and the imported research facts. Each post cites its sources. **Fill open slots** only fills the ones still empty.
- **One approval queue.** Every post, from the news or the plan, waits in the same queue: **To review → Approved → In Buffer** (or **Rejected**). Approve, edit or reject inline. Approved posts go to the official Facebook Page through Buffer, as a Buffer draft or scheduled for their planned day.

**Settings** has the candidate research import (with the facts view), the Buffer channel id and the posting mode. That is the whole app, behind a password.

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

## Guardrails (all in code)

- **Human approval.** Approval is a signed-in console action with an "I checked every claim against its source" confirmation. Editing an approved post sends it back to review. n8n's token can only ingest news, fetch approved posts and report a Buffer result.
- **Sources.** Every post cites at least one URL that is on record (an ingested news item or an imported research source). The assistant sees short source ids, not free URLs, and any post it writes without a valid source is dropped.
- **Campaign decisions** (`user-decisions.json`): no party (ODM or any other), no family relationship (Grace Onyango), never name or quote Kavin Makavi. Weekly Citizen claims are allowed but must be attributed and cite the link. Facts that break these rules are withheld at import and never reach the model; any text that breaks them is blocked.
- **Disclosure.** The text sent to Buffer is the body, then `Source: <url>` lines, then "Posted by the campaign team of Hon. Edward Onyango."
- **No automated engagement.** No fake or supporter accounts, no auto likes, reshares or comments. Text that reads as a hidden supporter, mentions extra accounts or bots, spams, offers rewards or targets an ethnic or religious group is blocked. Critical wording next to another named person is blocked.
- **No dummy data.** Nothing is seeded; every list starts empty.

Checks: `npm run check:outreach` (guardrails, importer, queue flow, weekly plan dates, outbox modes, n8n auth, provider order). It uses a throwaway data folder.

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
