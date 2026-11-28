# Outreach setup (Windows)

The console has one main screen: a **news feed**, a **weekly content plan** and a single **approval queue** that pushes approved posts to the official Facebook Page through Buffer. n8n (free, self-hosted in Docker) pulls the news every morning and does the Buffer push. The console does the writing (with Gemini, or Groq as a fallback) and a person does the approving.

**What it will never do.** No fake or "supporter" accounts. No automatic likes, reshares or comments. No posting without a person pressing Approve. No scraping Facebook. Every post cites a source and carries a campaign disclosure. See [Guardrails](#guardrails).

```
Google News RSS + Kenyan outlets
        │  (n8n, daily 06:30 EAT, summaries by Gemini)
        ▼
  Console main screen ── News: "Draft post" ─┐
                       └ "Plan the week" (2 posts a day) ──┴─► To review ─► you check + Approve
                                                                       │
  n8n (every 10 min) ◄── approved posts only, with channel + mode ◄────┘
        │
        ▼
  Buffer (draft, or scheduled for the planned day) ──► the official Facebook Page
```

## 0. What you need

| Thing | Cost | Where |
|---|---|---|
| Node.js 20+ | free | https://nodejs.org |
| Docker Desktop | free for personal use | https://www.docker.com/products/docker-desktop |
| A Gemini API key | free tier, no card | https://aistudio.google.com/apikey |
| A Groq API key (fallback) | free tier, no card | https://console.groq.com/keys |
| A Buffer account | free plan | https://buffer.com |
| The research files (`edward-onyango.md`, `sources.json`, `user-decisions.json`) | already produced | copy them to `candidate-research\` in the repo |

## 1. Console

```powershell
git clone https://github.com/josephinelinette72-boop/msaidizi.git
cd msaidizi
npm install
copy .env.example .env.local
notepad .env.local
```

Fill in `.env.local`:

| Variable | Value |
|---|---|
| `LLM_PROVIDER` | `gemini` (default). `groq` makes Groq primary |
| `GEMINI_API_KEY` | your Gemini key |
| `GROQ_API_KEY` | your Groq key. Used automatically when Gemini is busy or down |
| `BUFFER_API_KEY` | optional. Lets Settings list your Buffer channels (read-only) |
| `CONSOLE_PASSWORD` | a password for the console |
| `INGEST_TOKEN` | 16+ random characters. Generate one with `-join ((48..57)+(97..122) \| Get-Random -Count 40 \| % {[char]$_})`. Copy the same value into `n8n\.env` later |
| `OFFICIAL_FACEBOOK_PAGE` | already filled in |

**Import the candidate research** (facts only enter the console through this step, and only sourced ones):

```powershell
mkdir candidate-research
# copy edward-onyango.md, sources.json and user-decisions.json into candidate-research\
npm run campaign -- import-profile
```

Or use **Settings → Candidate profile** in the browser and choose the three files. The importer:

- keeps a claim only if it has a real source URL, and keeps its date and confidence;
- leaves out `unverified` claims;
- applies the campaign's content decisions from `user-decisions.json` (no party, no family relationship, no spokesperson, Weekly Citizen allowed with a source link) and lists what it left out so you can see it;
- never stores the raw research under `data/`.

Start it:

```powershell
npm run dev
```

Open http://localhost:3000 and sign in. Everything starts empty. Nothing is pre-filled.

> Windows Firewall may ask whether Node.js can accept connections. Choose **Private networks**. Docker reaches the console through it.

## 2. n8n (Docker Desktop)

1. Start Docker Desktop and wait until it says it is running.
2. In PowerShell:

   ```powershell
   cd msaidizi\n8n
   copy .env.example .env
   notepad .env
   ```

   Fill in `INGEST_TOKEN` (same as the console) and `LLM_API_KEY` (your Gemini key). Leave `LLM_BASE_URL` and `LLM_MODEL` as they are for Gemini; the Groq values are in the comments. The Buffer key comes in step 4.
3. Start it:

   ```powershell
   docker compose up -d
   ```

4. Open http://localhost:5678 and create the owner account (local only).
5. **Import the workflows.** Either in the UI (Workflows → ⋯ → Import from file) one at a time, or all at once:

   ```powershell
   docker compose exec n8n n8n import:workflow --separate --input=/workflows
   ```

   The JSON files include an `id`. Importing again overwrites the workflow with that id instead of creating a second copy (a file with no `id` always creates a new one). `import:workflow` deactivates workflows by default, so publish the first two afterwards (in n8n 2, that is the Active/Publish control at the top right): `docker compose exec n8n n8n publish:workflow --id=TV2NDLYXUGIhXlfP` and `docker compose exec n8n n8n publish:workflow --id=SmlFb6iFTujEXHd2`.

   | File | What it does |
   |---|---|
   | `01-daily-news-brief.json` | 06:30 EAT daily. Reads Google News RSS for `"Edward Onyango" Kisumu`, `"Bob CEO" Kisumu`, `Kisumu Central`, plus Nation, The Standard, Kenyans.co.ke, Capital FM and KBC (those are kept only if they mention Kisumu or the candidate). De-duplicates, has the LLM write a one-line summary per item and a short brief, and posts to the console. |
   | `02-buffer-push.json` (`id` `SmlFb6iFTujEXHd2`) | Every 10 minutes asks the console for **approved** posts and creates each in Buffer as a Facebook **post** (`metadata.facebook.type: post`), on the channel and in the mode set on the console's Settings page, then tells the console it worked or failed. |
   | `03-buffer-list-channels.json` | One-off helper that lists your Buffer channels (read-only). Settings → Find in Buffer does the same if the console has `BUFFER_API_KEY`. |

6. Open each workflow and press **Execute workflow** once to test. Switch the first two **Active** (toggle at the top right) so they run on schedule. If you change `n8n\.env`, run `docker compose up -d` again.

To change the queries or feeds, open workflow 01 → node **Build feed list**. The lists are at the top.

## 3. Gemini (free LLM) and Groq (fallback)

1. https://aistudio.google.com/apikey → Create API key. Put it in `.env.local` as `GEMINI_API_KEY` and in `n8n\.env` as `LLM_API_KEY`.
2. https://console.groq.com/keys → Create API key. Put it in `.env.local` as `GROQ_API_KEY`. The console switches to it by itself when Gemini is busy.
3. The console uses `gemini-3.6-flash`, then `gemini-3.5-flash-lite`, then Groq's `openai/gpt-oss-120b`. Free-tier limits are low and can change; Google may use free-tier prompts to improve its products, so never paste constituents' personal details. If the news run hits a limit, it posts the items without summaries and tries again the next day.

## 4. Buffer (free)

1. Sign up at https://buffer.com (free plan).
2. **Connect the Facebook Page.** Channels → Connect a channel → Facebook → Page. You must be an admin of the Page `Hon. Edward Onyango`. Connect only the official Page (no personal profiles, no extra accounts).
3. **Get an API key.** Buffer → Settings → API → create a key, then paste it into `n8n\.env` as `BUFFER_API_KEY` and run `docker compose up -d`. Buffer's developer docs: https://developers.buffer.com.
4. Find the Page's channel id: in the console open **Settings → Find in Buffer** (needs `BUFFER_API_KEY` in `.env.local`), or run **Msaidizi - Buffer list channels (setup)** in n8n. Paste the id into **Settings → Buffer channel id** and save.
5. Choose the **posting mode** in Settings:
   - **Buffer drafts** (default): every approved post lands in Buffer as a draft. Open Buffer, check it, and publish or schedule it yourself.
   - **Schedule on the planned day**: week-plan posts are scheduled in Buffer at the morning or evening time you set (defaults 08:00 and 18:00 EAT). Posts with no planned slot, or whose slot has passed, still go in as drafts. Nothing is ever published instantly. There are at most two scheduled posts a day.

6. **Images.** Buffer fetches images from a public https link; its API has no upload. While the console runs on your PC (`localhost`), Buffer cannot reach it, so a post with an image goes to Buffer as a **draft** without the image: open the post in the console, press **Download image**, and attach it in Buffer's composer before you publish. Once the console is deployed on a public https address, set `PUBLIC_MEDIA_BASE_URL` in `.env.local` (for example `https://console.example.org`) and restart: images are then attached automatically and scheduling works for posts with images too.

**If the Buffer API is not available to you.** Buffer has been moving to a new API and may restrict API access on some plans or accounts, so the key page may be missing or the key may be rejected (401/403). Nothing else breaks: in the queue's **Approved** tab press **Copy**, paste it into Buffer's composer or Facebook, then press **Posted by hand** so the queue stays accurate. You can switch off workflow 02.

## 5. Daily use

1. **Plan the week** (top right of the main screen). Fourteen posts appear in the week strip (morning and evening for each of the next seven days) and in **To review**. A rejected slot shows as Open; press **Fill open slots** to propose new ones only for the empty slots.
2. **News**: arrives after 06:30 EAT, with the daily brief at the top. Press **Draft post** on anything worth answering. Found something yourself? **Add article**, so it can be cited.
3. **Review** each post: read it, open its sources, check the red (blocked) and amber (check this) notes, and open *Final text as it goes to Buffer* (it has the source links and "Posted by the campaign team of …"). **Edit** to change the words or the day, **Reject** to drop it, or **Approve** and tick *I checked every claim against its source*.
4. Within about 10 minutes n8n sends approved posts to Buffer and they move to **In Buffer**.

**Photos and graphics.** On any post, **Add image** picks from the library or uploads a new photo. Tick the consent box (and the guardian box if children are in it); location and camera data are removed on upload. **Suggest caption** looks at the photo and proposes text and alt text from the post's sources only; read it and press **Use this caption** or **Discard**. **Make graphic** builds a square or portrait card from a headline, with or without a photo. Changing the image sends an approved post back to review. Manage the library and the graphic colours in **Settings → Photos and graphics**.

## Guardrails

Always on: no ethnic or religious targeting, no false claims, no bribery, no phone numbers in posts, `data/` is gitignored, password gate, a person approves every post, paid ads need Meta political-ad authorization.

Code in `src/lib/outreach/guardrails.ts`; checked when the post is shown, at approval, and again when n8n fetches it:

| Rule | How it is enforced |
|---|---|
| No fake or sockpuppet accounts, no hidden-supporter voice | There is no feature that posts, likes, reshares or comments as anyone. Text that reads as an "ordinary citizen" or mentions extra accounts or bots is blocked. |
| No automated likes, reshares or engagement | None exists. The n8n token can only ingest news, fetch approved posts and report a Buffer result. |
| No posting without human approval | `pending → approved → sent` (or `rejected`). Approval is a console action behind the password, needs the "I checked" box, and an edit sends the post back to review. The outbox only returns approved posts and re-checks them. |
| Every post cites a source | A post needs at least one URL that is in the news feed or the imported research. The AI sees short source ids and can only cite those; a post without a valid source is dropped. |
| No false claims | The AI only sees sourced facts and news items, with their confidence. Numbers not found in the facts are flagged for checking. Medium and low confidence claims must be attributed ("According to …"). Reported positioning is written as "aspirant", never as a confirmed candidacy. A person still has to check. |
| No ethnic or religious targeting | Group names next to hostile or voting-appeal wording are blocked. A neutral mention gets a warning. |
| No bribery | Offers of money, airtime, prizes or favours for sharing, liking, attending or voting are blocked. |
| No spam | Mass tagging, "share to 20 groups", copy-paste chains are blocked. More than 4 hashtags warns. |
| Only the candidate is named | Critical wording beside a titled name ("Hon. …", "Governor …") is blocked. Other capitalised names warn. The AI is told never to name others. |
| Campaign decisions (from `user-decisions.json`) | No party (ODM or any other), no family relationship, never name or quote the spokesperson. Weekly Citizen claims are allowed, attributed and linked. Facts that break the rules are withheld at import (listed in Settings) and any output that breaks them is blocked. |
| Disclose campaign authorship | Every outgoing post ends with "Posted by the campaign team of …". |
| Paid ads | Mentions of boosted posts, ads or sponsored posts warn. Paid political ads need Meta's political-ad authorization and a "Paid for by" line. Buffer posts from this workflow are organic. |
| No Facebook scraping | Only RSS, news sites and articles you add by hand. |

These are keyword and pattern checks. They catch the obvious breaches. **They do not replace reading the post.**

## Troubleshooting

| Problem | Fix |
|---|---|
| n8n node says `access to env vars denied` | `N8N_BLOCK_ENV_ACCESS_IN_NODE=false` is in the compose file. Run `docker compose up -d` again after editing. |
| n8n cannot reach the console | Console must be running (`npm run dev`). In `n8n\.env` use `CONSOLE_URL=http://host.docker.internal:3000`. Allow Node.js through Windows Firewall (private). |
| `401 Invalid token` | `INGEST_TOKEN` differs between `.env.local` and `n8n\.env`, or you forgot to restart one of them. |
| `503 Set INGEST_TOKEN` | `INGEST_TOKEN` is missing or under 16 characters in `.env.local`. Restart `npm run dev`. |
| News feed stays empty | Run workflow 01 by hand. A quiet day produces nothing by design (no filler). |
| An approved post never reaches Buffer | Workflow 02 must be published/Active. Check `BUFFER_API_KEY` in `n8n\.env` and the channel id in Settings. The post card shows the last Buffer error. After 3 failures it stops: press **Back to review**, approve again, or use Copy and post by hand. If the error is `Facebook posts require a type (post, story, or reel)`, re-import `02-buffer-push.json` (it must include `metadata.facebook.type`) and publish workflow 02 again. |
| "Import the candidate profile in Settings first" | Run step 1's import. |
| "Assistant is unavailable right now" | Both Gemini and Groq failed or have no key. The server log (`[llm] …`) says why. Wait a minute (free-tier limits) and try again. |
| Post went to Buffer without its image | `PUBLIC_MEDIA_BASE_URL` is not set (or not https), which is expected on localhost. Press **Download image** on the post and attach it in Buffer. |
| Buffer error about the image URL | Open `PUBLIC_MEDIA_BASE_URL/media/…` from the error in a private window. It must load without sign-in. The link only works while the post is approved or in Buffer. |
| "Find in Buffer" says no channels | Connect the Facebook Page in Buffer first (step 4). |
| Gemini model errors | Set `LLM_MODEL` to another current free Flash model (for example `gemini-3.8-flash`) and restart. |
