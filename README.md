# Msaidizi

Msaidizi is the campaign-operations and constituent-service agent for the Kisumu Central Campaign Console. The web console keeps cases, the content calendar, the WhatsApp and Facebook network, and the campaign profile in a local JSON store. When `XAI_API_KEY` is set, the Assistant and Content Studio call Grok (`grok-4.7`) through the xAI Responses API. The same records are available without a key through the CLI and the slash-command skills, which Grok Build and Claude Code both read.

Design notes: [original build spec](docs/original-spec.md), [§9.3 Grok runtime replacement](docs/section-9.3-grok.md), [Msaidizi v2 agent design](docs/msaidizi-v2.md). Where those differ, v2 wins for the agent, and the Grok runtime replaces the Anthropic loop.

## Setup

Node.js 22 or newer.

```bash
npm install
cp .env.example .env.local
```

Set `CONSOLE_PASSWORD` before you share the console. Pick the AI with `LLM_PROVIDER=xai` (Grok, `XAI_API_KEY`) or `LLM_PROVIDER=groq` (free tier, `GROQ_API_KEY`, `openai/gpt-oss-120b`). On Groq, web search and X search are off; the Assistant then uses the ingested news store (`search_news`) and says so. The rest of the console works without a key.

Nothing is seeded: every page is empty until real data arrives. Load the candidate research with `npm run campaign -- import-profile` (see [docs/outreach-setup.md](docs/outreach-setup.md)). The spec's original `(sample)` seed records were removed on purpose.

```bash
npm run dev
```

Open the printed localhost URL and sign in. Nothing in this app posts anywhere by itself. Approved drafts can be saved into Buffer by the n8n workflow in `n8n/`, and only after a person approves them. See [docs/outreach-setup.md](docs/outreach-setup.md) for the Windows setup (Docker Desktop, n8n, Groq, Buffer).

Checks: `npm run check:outreach` (guardrails, importer, approval flow, n8n auth, provider switch; uses a throwaway data folder).

## Pages

| Route | What it is |
|---|---|
| `/` | Dashboard: open and resolved cases, groups, members, ward bars, what is coming up, best posts |
| `/assistant` | Msaidizi chat. Modes, tool chips, and Confirm / Edit / Discard on proposals |
| `/studio` | Content Studio pack, with Check before posting first. Save draft is a human click |
| `/calendar` | Posts and events. A time is stored as EAT (`+03:00`). Posted items take reach numbers on blur |
| `/cases` | Constituent cases. A name or phone requires the consent checkbox |
| `/network` | Groups and pages by ward, including wards that still need an admin |
| `/playbook` | The reach playbook |
| `/news` | News brief: real articles from the n8n daily run (Google News RSS and Kenyan outlets), each with its source link. Add an article by hand |
| `/drafts` | Post drafts for the official Facebook Page. Draft → Approved → Sent to Buffer. Every draft cites a source and needs a person's approval |
| `/share-pack` | Daily ready-to-share posts and talking points for real supporters to share from their own accounts |
| `/comments` | Paste comments; the AI flags questions, rumours and complaints and suggests replies a person sends |
| `/settings` | Candidate profile and verified facts. Import the research files here (only sourced claims are kept) |
| `/login` | Password gate |

## Subscription path (Grok Build or Claude Code)

Full value does not need an API key. Grok Build reads `.claude/skills/` and this guide with no extra setup. Claude Code on a Pro plan reads the same skills. Open the repo in either agent and use:

| Command | Use |
|---|---|
| `/content-pack` | Facebook, Reel, WhatsApp, voice note and image card |
| `/log-case` | Split notes into cases, check duplicates, ask about consent |
| `/plan-week` | Seven-day plan on the Mon / Wed / Fri / Sun rhythm |
| `/ward-report` | One ward, or all wards ranked by urgency |
| `/rapid-response` | Rumour or attack: sources, then a calm reply |
| `/case-followup` | Unassigned, stale, and ready-to-show cases |
| `/listen` | Themes and rumours from the last 7–14 days. Read only |

The skills call the same store as the website:

```bash
npm run -s campaign -- profile
npm run -s campaign -- stats
npm run -s campaign -- list cases ward=Kondele status=new
npm run -s campaign -- add cases '{"ward":"Kondele","category":"Water & sanitation","summary":"Blocked drain","consent":false}'
npm run -s campaign -- update cases <id> '{"status":"in_progress"}'
npm run -s campaign -- check '{"text":"draft","language":"English","platform":"facebook"}'
```

`adminPhone` is never printed. Pass `-` instead of JSON to read a heredoc from stdin. Show what will be written and get a yes before the CLI writes. One yes can cover a batch.

Grok Build ignores `allowed-tools`. The skills still tell it to stay on Read, the campaign CLI, `date`, and web search. Project hooks in `.grok/hooks/` block direct writes to `data/**`. They run only after `/hooks-trust` (or `grok --trust`). `.claude/settings.json` denies `Edit` and `Write` on `data/**` for Claude Code. Whether Grok Build honours that settings file is unverified, which is why the hook is there too.

## How the agent works

Msaidizi is one agent with four modes: Content, Service, Rapid response and Ops. The picker can set the mode, or Auto lets the model choose.

The loop is a manual Responses API call, at most 12 steps, using the official `openai` package pointed at `https://api.x.ai/v1`. Every call sends `store: false`, `temperature: 0.7`, `top_p: 0.95`, and `prompt_cache_key` set to the chat id (the Studio uses the key `studio`). Reasoning effort is `low`, and `medium` for rapid response and Studio packs. The system prompt is byte-stable. The date, mode, candidate line and recent lessons go in a second system message.

Write tools do not write. They stage a proposal. A person confirms it on `/api/agent/confirm`, which checks the schema and `check_compliance` again, then saves through the store and appends `data/audit.json`. Proposals expire after 30 minutes. Search tools (`web_search` and read-only `x_search`) drop out of the tool list after 6 searches in one run.

Prompts, including case text the model reads, are sent to xAI for inference. `store: false` stops the 30-day storage of responses. Contact values are not included in `search_cases` results. Admin phone numbers are removed before channel data reaches the model.

## Ground rules

1. No content that targets, stereotypes or incites against a community, and no audience targeting by ethnicity.
2. No false or unverifiable claims. Candidate claims come only from pledges and verified facts. Anything else is a `[PLACEHOLDER]`.
3. No money, food, fare or gift offers for attendance or votes.
4. No fake accounts, sock-puppets or paid trolls. X is read-only.
5. No unsolicited group adds, and no bulk tools that break WhatsApp's terms.
6. Contact details are stored only with consent. The schema, the case form and `propose_case` all enforce that.
7. Humans post. There is no publish tool.
8. Dholuo and Sheng drafts are flagged for a native speaker.
9. Paid boosts need Meta political-ad authorization and a "Paid for by" line.

`check_compliance` is plain code, shared by the agent, the Studio, the data API and the CLI. A blocking flag stops a post from being saved as `approved` or `scheduled`. The community-term list in `src/lib/compliance-terms.ts` ships empty so the team can add the local words they know. The agent does not invent that list.

## Security

- The console is password-gated. The session cookie is httpOnly, SameSite=Lax, and 14 days. It is marked Secure in production.
- If `CONSOLE_PASSWORD` is unset, development stays open and production returns 503.
- `/data` is gitignored. That includes cases, channels, proposals and the audit log.
- Do not wire the web app to a consumer Grok, X or Claude login. It uses an xAI API key only.
- Without `XAI_API_KEY`, `/api/agent` returns a JSON error and does not start a client.

## Decisions where the spec left a choice

- Log out is a button on the sidebar. It clears the session cookie.
- Discarding a proposal is `POST /api/agent/discard`.
- Function tools are sent with `strict: false` so optional filters can be omitted. Arguments are parsed again with zod before the tool runs.
- The Studio cache key is the constant `studio`.
- Forms on Cases, Calendar, Network and Settings write immediately, because a person submitted them. The agent cannot.
- Saving a Studio piece is always a `draft`. Blocking flags have to be fixed before anyone marks it approved.

## Next steps (not built)

- Meta Graph API: publish to the Page on schedule and pull Page Insights in.
- WhatsApp Business Cloud API: take constituent issues as cases and send to opted-in broadcast lists. That needs approved templates and opt-in.
- Postgres or SQLite, plus per-user accounts and roles (coordinator, ward agent, comms).
- Streaming replies in the Assistant.
- An image-card PNG generator.

## Cost tip

`MODEL` in `src/lib/agent/client.ts` is `grok-4.7` ($2 in / $6 out per 1M tokens). To spend less, set it to `grok-4.3` ($1.25 in / $2.50 out per 1M, 1M context; reasoning defaults to `low` and accepts `none`), or keep `grok-4.7` with `reasoning.effort: "low"`. `prompt_cache_key` is already set (cached input is $0.50 vs $2.00 per 1M on 4.7). Set a spending limit in the xAI Console if that control is available. The spending-limit feature itself was not confirmed in the docs used for this build. Web search is $5 per 1,000 calls. X search is $5 per 1,000 posts plus $10 per 1,000 profiles fetched.
