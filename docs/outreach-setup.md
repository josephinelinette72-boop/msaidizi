# Outreach setup (Windows)

This adds four things to the console: a **daily news brief**, **post drafts with a human approval queue** that push to Buffer, a **volunteer share pack**, and **comment and rumour flagging**. n8n (free, self-hosted in Docker) does the news pulling and the Buffer push. The console does the thinking and the approving.

**What it will never do.** No fake or "supporter" accounts. No automatic likes, reshares or comments. No posting without a person pressing Approve. No scraping Facebook. Every post cites a source and carries a campaign disclosure. See [Guardrails](#guardrails).

```
Google News RSS + Kenyan outlets
        │  (n8n, daily 06:30 EAT)          summary by Groq/Grok
        ▼
  Console  /news  ──►  you write or generate a draft ──► you tick "I checked the sources" ──► Approve
                                                                                        │
  n8n (every 10 min) ◄── approved drafts only ◄──────────────────────────────────────────┘
        │
        ▼
  Buffer (as a draft, or scheduled) ──► the official Facebook Page
```

## 0. What you need

| Thing | Cost | Where |
|---|---|---|
| Node.js 20+ | free | https://nodejs.org |
| Docker Desktop | free for personal use | https://www.docker.com/products/docker-desktop |
| A Groq API key | free tier, no card | https://console.groq.com/keys |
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
| `LLM_PROVIDER` | `groq` (default, free) or `xai` |
| `GROQ_API_KEY` | your Groq key (when `LLM_PROVIDER=groq`) |
| `XAI_API_KEY` | only if `LLM_PROVIDER=xai` |
| `CONSOLE_PASSWORD` | a password for the console |
| `INGEST_TOKEN` | 16+ random characters. Generate one with `-join ((48..57)+(97..122) \| Get-Random -Count 40 \| % {[char]$_})`. Copy the same value into `n8n\.env` later |
| `OFFICIAL_FACEBOOK_PAGE` | already filled in |

**Import the candidate research** (facts only enter the console through this step, and only sourced ones):

```powershell
mkdir candidate-research
# copy edward-onyango.md, sources.json and user-decisions.json into candidate-research\
npm run campaign -- import-profile
```

Or use **Campaign Profile → Import candidate research** in the browser and choose the three files. The importer:

- keeps a claim only if it has a real source URL, and keeps its date and confidence;
- leaves out `unverified` claims;
- applies the campaign's content decisions from `user-decisions.json` (no party, no family relationship, no spokesperson, Weekly Citizen allowed with a source link) and lists what it left out so you can see it;
- never stores the raw research under `data/`.

Start it:

```powershell
npm run dev
```

Open http://localhost:3000 and sign in. Every page starts empty. Nothing is pre-filled.

> Windows Firewall may ask whether Node.js can accept connections. Choose **Private networks**. Docker reaches the console through it.

## 2. n8n (Docker Desktop)

1. Start Docker Desktop and wait until it says it is running.
2. In PowerShell:

   ```powershell
   cd msaidizi\n8n
   copy .env.example .env
   notepad .env
   ```

   Fill in `INGEST_TOKEN` (same as the console), `LLM_API_KEY` (your Groq key), and leave `LLM_BASE_URL` and `LLM_MODEL` as they are for Groq. The Buffer lines come in step 4.
3. Start it:

   ```powershell
   docker compose up -d
   ```

4. Open http://localhost:5678 and create the owner account (local only).
5. **Import the workflows.** Either in the UI (Workflows → ⋯ → Import from file) one at a time, or all at once:

   ```powershell
   docker compose exec n8n n8n import:workflow --separate --input=/workflows
   ```

   | File | What it does |
   |---|---|
   | `01-daily-news-brief.json` | 06:30 EAT daily. Reads Google News RSS for `"Edward Onyango" Kisumu`, `"Bob CEO" Kisumu`, `Kisumu Central`, plus Nation, The Standard, Kenyans.co.ke, Capital FM and KBC (those are kept only if they mention Kisumu or the candidate). De-duplicates, has the LLM write a one-line summary per item and a short brief, and posts to the console. |
   | `02-buffer-draft-push.json` | Every 10 minutes asks the console for **approved** drafts and saves each in Buffer, then tells the console it worked or failed. |
   | `03-buffer-list-channels.json` | One-off helper that lists your Buffer channels so you can copy the Facebook Page's channel id. |

6. Open each workflow and press **Execute workflow** once to test. Switch the first two **Active** (toggle at the top right) so they run on schedule. If you change `n8n\.env`, run `docker compose up -d` again.

To change the queries or feeds, open workflow 01 → node **Build feed list**. The lists are at the top.

## 3. Groq (free LLM)

1. https://console.groq.com/keys → Create API key. No card needed.
2. Put it in `.env.local` as `GROQ_API_KEY` and in `n8n\.env` as `LLM_API_KEY`.
3. Free-tier limits are low and can change. If the news run hits a limit, it posts the items without summaries and tries again the next day. Do not paste constituents' personal details into any AI tool.

The default is `LLM_PROVIDER=groq`. Switching later is one line: `xai` or `groq`. **On Groq, web search and X search are off** (they are Grok-only). The Assistant then tells you so and uses the console's ingested news ("search_news") instead. The drafts, share pack and comment flagging work the same on both.

## 4. Buffer (free)

1. Sign up at https://buffer.com (free plan).
2. **Connect the Facebook Page.** Channels → Connect a channel → Facebook → Page. You must be an admin of the Page `Hon. Edward Onyango`. Connect only the official Page (no personal profiles, no extra accounts).
3. **Get an API key.** Buffer → Settings → API → create a key, then paste it into `n8n\.env` as `BUFFER_API_KEY` and run `docker compose up -d`. Buffer's developer docs: https://developers.buffer.com.
4. In n8n, run **Msaidizi - Buffer list channels (setup)**. Copy the `channelId` of your Facebook Page into `BUFFER_CHANNEL_ID` in `n8n\.env`, then `docker compose up -d`.

By default posts land in Buffer as **drafts** (`BUFFER_MODE=draft`). That is a second pair of eyes: open Buffer, check the post, and press schedule or publish yourself. Set `BUFFER_MODE=schedule` to have Buffer schedule it for the time you set on the draft (or add it to the queue if none).

**If the Buffer API is not available to you.** Buffer has been moving to a new API and may restrict API access on some plans or accounts, so the key page may be missing or the key may be rejected (401/403). Nothing else breaks: on **Post drafts**, open an approved draft, press **Copy**, paste it into Buffer's composer or Facebook, then press **I posted it by hand** so the queue stays accurate. You can switch off workflow 02.

## 5. Daily use

1. **News brief**: arrives after 06:30 EAT. Read the brief. Found something yourself? Add the article under *Add an article you found*, so it can be cited.
2. **Post drafts**: pick up to six sources and press **Write draft**, or write your own. Every draft needs a source. Read the "exact text that will go to Buffer" (it has the source link and the line "Posted by the campaign team of …"). Tick *I checked every claim against the cited sources*, then **Approve**. Blocked drafts (red) cannot be approved.
3. Within about 10 minutes n8n saves approved drafts in Buffer. The status changes to **Sent to Buffer**.
4. **Volunteer share pack**: press *Write today's pack*, edit, tick the box, **Approve pack**, then copy it or download the `.txt` and send it to real volunteers. They share it from their own accounts. The pack carries the volunteer rules.
5. **Comments & rumours**: copy comments from the Page into the box (no names). The AI marks questions, rumours and complaints and suggests a calm reply. A person sends every reply.

## Guardrails

Kept from before: no ethnic or religious targeting, no false claims, no bribery, consent before storing contact details, admin phones never reach the AI, `data/` is gitignored, password gate, humans post, paid ads need Meta political-ad authorization.

Added for outreach (code in `src/lib/outreach/guardrails.ts`; checked at write, at approval, and again when n8n fetches the post):

| Rule | How it is enforced |
|---|---|
| No fake or sockpuppet accounts, no hidden-supporter voice | There is no feature that posts, likes, reshares or comments as anyone. Text that reads as an "ordinary citizen" or mentions extra accounts or bots is blocked. |
| No automated likes, reshares or engagement | None exists. The n8n token can only ingest news, fetch approved posts and report a Buffer result. |
| No posting without human approval | `draft → approved → sent_to_buffer`. Approval is a console action behind the password, needs the "I checked" box, and an edit sends the post back to draft. The outbox only returns approved drafts and re-checks them. |
| Every draft cites a source | A draft needs at least one URL that is in the news list or the imported research. Unknown URLs are rejected. The AI may only cite sources you gave it and its uncited lines are dropped. |
| No false claims | The AI only sees sourced facts and the sources you picked, with their confidence. Medium and low confidence claims must be attributed ("According to …"). Reported positioning is written as "aspirant", never as a confirmed candidacy. A person still has to check. |
| No ethnic or religious targeting | Group names next to hostile or voting-appeal wording are blocked. A neutral mention gets a warning. |
| No bribery | Offers of money, airtime, prizes or favours for sharing, liking, attending or voting are blocked. |
| No spam | Mass tagging, "share to 20 groups", copy-paste chains are blocked. More than 4 hashtags warns. |
| Only the candidate is named | Critical wording beside a titled name ("Hon. …", "Governor …") is blocked. Other capitalised names warn. The AI is told never to name others. |
| Campaign decisions (from `user-decisions.json`) | No party, no family relationship, no named spokesperson. Facts that contain them are not given to the AI, and any output that mentions them is blocked. |
| Disclose campaign authorship | Every outgoing post ends with "Posted by the campaign team of …". Share pack lines end with "From the … campaign share pack." |
| Paid ads | Anything mentioning a boost, ad or sponsorship warns. Paid political ads need Meta's political-ad authorization and a "Paid for by" line. Buffer posts from this workflow are organic. |
| No Facebook scraping | Only RSS, news sites and pages you add by hand. Comments are pasted in by a person. |

These are keyword and pattern checks. They catch the obvious breaches. **They do not replace reading the post.**

## Troubleshooting

| Problem | Fix |
|---|---|
| n8n node says `access to env vars denied` | `N8N_BLOCK_ENV_ACCESS_IN_NODE=false` is in the compose file. Run `docker compose up -d` again after editing. |
| n8n cannot reach the console | Console must be running (`npm run dev`). In `n8n\.env` use `CONSOLE_URL=http://host.docker.internal:3000`. Allow Node.js through Windows Firewall (private). |
| `401 Invalid token` | `INGEST_TOKEN` differs between `.env.local` and `n8n\.env`, or you forgot to restart one of them. |
| `503 Set INGEST_TOKEN` | `INGEST_TOKEN` is missing or under 16 characters in `.env.local`. Restart `npm run dev`. |
| News brief stays empty | Run workflow 01 by hand. A quiet day produces nothing by design (no filler). |
| An approved draft never reaches Buffer | Workflow 02 must be Active. Check `BUFFER_API_KEY` and `BUFFER_CHANNEL_ID`. The draft card shows the last Buffer error. After 3 failures it stops: pull it back to draft and approve again, or use Copy and post by hand. |
| "Import the candidate profile first" | Run step 1's import. |
| Groq errors about structured output | Set `LLM_MODEL=openai/gpt-oss-20b` or try again later. Free-tier limits apply. |
