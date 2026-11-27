## Build note

Build this app with the **Grok runtime** in `docs/section-9.3-grok.md` (xAI Responses API, `grok-4.7`, `XAI_API_KEY`). It replaces §9.3 below, and you must also apply every knock-on edit listed in that file (§1, §2, §3, §9.1, §9.2, §9.4, §11, §13, §14). Wherever `docs/msaidizi-v2.md` differs from §9, follow the **Msaidizi v2** design. That covers the system prompt, the modes, the tools, the proposal-and-confirm writes, `check_compliance` and the run loop. Keep every guardrail from §8, §9.1 and §12. Keep the Claude Code skills and CLI path in §10–11 as well, because Grok Build reads `.claude/skills/` without any setup. The rest of this file is the owner's original spec, copied word for word.

---

# Build Spec — Kisumu Central Campaign Console

> **For the AI agent reading this:** this spec is complete. Build the app it describes from start to finish. Where the spec makes a decision, follow it. Where it says nothing, choose the simplest option that works and note it in the README. Do not leave out the guardrails in §9. They are required.

---

## 1. What the owner asked for (keep all of these)

1. An **AI agent** that helps run a campaign for the **Kisumu Central Constituency MP seat** in Kisumu County, Kenya.
2. The campaign uses **Facebook** (Page, groups, Reels, Lives) and **WhatsApp groups** (also Channels, Communities and broadcast lists).
3. Goals:
   - Help posts **reach more people**.
   - Do **anything else that helps** the campaign.
4. Treat it as a **constituent-service and campaign-operations assistant**.
5. Frontend/console: **Next.js + TypeScript + Tailwind CSS**.
6. The owner has **no API key, only a Claude Pro subscription**. The app must give full value through **Claude Code slash commands (skills)**, which Pro covers, using the same data as the web console. The web AI pages are an extra for when an API key is added later.
7. Do **not** connect the web app to the owner's claude.ai/Pro login. That is against Anthropic's consumer terms, and Pro is a seat for one person.

---

## 2. Architecture overview

```
Next.js 16 app (App Router, TS, Tailwind v4)
├── Web console pages (work WITHOUT an API key): Dashboard, Cases, Calendar & Events,
│   Groups & Pages, Reach Playbook, Campaign Profile, Login
├── AI pages (need ANTHROPIC_API_KEY): Assistant (chat agent with tools), Content Studio
├── API routes: /api/agent, /api/studio, /api/data/[collection], /api/profile, /api/login
├── src/proxy.ts            password gate for every page and API route
├── src/lib/store.ts        JSON-file store in ./data (gitignored)
├── src/lib/schemas.ts      zod validation shared by the web API and the CLI
├── scripts/campaign.ts     CLI over the store (used by the Claude Code skills)
└── .claude/                Claude Code skills (slash commands) + shared guide
```

- **One source of truth.** The JSON store is the only data layer. The web console, the web agent's tools and the CLI all read and write it through `store.ts` and `schemas.ts`.
- **Hosting choice.** The agent loop runs inside the Next.js server using the Anthropic SDK tool runner, not a hosted agent service. This keeps constituent personal data on the campaign's machine.

---

## 3. Tech stack and setup

- Next.js 16 (App Router, Turbopack, `cacheComponents: true`), React 19, TypeScript, Tailwind CSS v4.
- `@anthropic-ai/sdk` (v1.x), `zod` (v4), `server-only`, and `tsx` (dev).
- Scaffold:
  ```
  npx create-next-app@latest . --ts --tailwind --eslint --app --src-dir --import-alias "@/*" --use-npm --turbopack --yes
  npm install @anthropic-ai/sdk zod server-only
  npm install -D tsx
  ```
- `package.json` script: `"campaign": "tsx --conditions=react-server scripts/campaign.ts"`. The `react-server` condition lets the CLI import modules that begin with `import "server-only"`.
- `.env.example` (add `!.env.example` to `.gitignore`, because the default `.env*` rule hides it):
  ```
  ANTHROPIC_API_KEY=
  CONSOLE_PASSWORD=
  ```
- Add `/data` to `.gitignore`. It holds constituent personal data.

### Next.js 16 gotchas (these will break the build if ignored)

- **Middleware has been renamed `proxy`.** Use `src/proxy.ts` and `export async function proxy(request)`.
- **Route segment config clashes with `cacheComponents`.** `export const dynamic = "force-dynamic"` is rejected. For data read at request time:
  - call `await connection()` (from `next/server`) in the async server component, and wrap that component in `<Suspense>`;
  - call `await connection()` at the start of GET route handlers that read the store.
- **Dynamic route params are Promises:** `{ params: Promise<{ collection: string }> }`.
- **Route files can only export route handlers and config.** Put helpers (e.g. `describeError`) in `src/lib/`.
- **ESLint rules to watch for:**
  - No direct `setState` in a `useEffect` body: fetch inside the effect and use an `alive` flag.
  - No `Date.now()` in the render body of a server component: move it into a separate async loader function.
  - No `window.location.href` for internal navigation: use `useRouter().push` and `.refresh()`.
  - Escape apostrophes in JSX text.

---

## 4. Domain constants

**Wards of Kisumu Central** (exactly these six):
- Railways
- Migosi
- Shaurimoyo Kaloleni
- Market Milimani
- Kondele
- Nyalenda B

Posts, channels and events can also target `"Constituency-wide"`.

**Case categories:**
- Water & sanitation
- Roads & drainage
- Security
- Education & bursaries
- Health
- Jobs & youth
- Business & traders
- Land & housing
- Electricity
- Other

**Languages:** English, Kiswahili, Dholuo, Sheng. Dholuo and Sheng drafts must always be flagged for checking by a native speaker.

**Timezone:** all times are EAT `Africa/Nairobi`, `+03:00`).

---

## 5. Data model `src/lib/types.ts`)

```ts
type CaseStatus = "new" | "in_progress" | "referred" | "resolved";

interface ConstituentCase {
  id: string; createdAt: string; ward: Ward; category: CaseCategory; summary: string;
  contactName?: string; contactPhone?: string;
  consent: boolean;            // REQUIRED true to store any contact detail
  status: CaseStatus; assignedTo?: string; notes?: string;
}

interface Channel {            // a WhatsApp group/channel or Facebook page/group in the network
  id: string;
  platform: "whatsapp_group" | "whatsapp_channel" | "facebook_page" | "facebook_group";
  name: string; ward?: Ward | "Constituency-wide"; audience?: string;
  adminName?: string; adminPhone?: string;   // adminPhone NEVER sent to the AI or printed by the CLI
  members?: number; lastPostedAt?: string; notes?: string;
}

type PostStatus = "idea" | "draft" | "approved" | "scheduled" | "posted";
interface Post {
  id: string; createdAt: string; title: string; body: string;
  platform: "facebook" | "whatsapp" | "both"; language: string;
  scheduledFor?: string; status: PostStatus; targetWard?: Ward | "Constituency-wide";
  reach?: number; reactions?: number; comments?: number; shares?: number;  // filled in after posting
}

interface CampaignEvent {
  id: string; title: string;
  kind: "town_hall" | "rally" | "door_to_door" | "facebook_live" | "meeting" | "other";
  ward: Ward | "Constituency-wide"; venue: string; startsAt: string; notes?: string;
}

interface CampaignProfile {
  candidateName: string; party: string; slogan: string; pledges: string[]; tone: string;
  verifiedFacts: string[];     // the ONLY facts the AI may claim about the candidate
  facebookPage?: string;
}
```

**Collections:** `cases`, `channels`, `posts`, `events`. Each is stored as `data/<name>.json`. The profile is stored as `data/profile.json`.

Export a helper `withoutAdminPhone(channel)`. Use it everywhere channel data leaves the server toward the AI or the CLI.

### Store `src/lib/store.ts`, `import "server-only"`)

- Functions: `list`, `create` (adds a uuid and puts the new record first), `update` (merge patch, keep id), `remove`, `getProfile`, `saveProfile`.
- Writes are atomic: write a temp file, then rename it.
- If a file is missing, seed it.

### Seed data

- **Profile:**
  - candidateName `"[Candidate Name]"`, party `"[Party]"`
  - slogan `"Kisumu Central Mbele Pamoja"`
  - pledges:
    - "Reliable clean water in every ward"
    - "Jobs and skills for youth: digital hubs and jua kali support"
    - "Fair, safe markets for traders (Kibuye, Jubilee, Kondele)"
    - "Transparent NG-CDF bursaries, published online"
  - tone: "Warm, hopeful, practical. Speaks like a neighbour, not a politician. Respectful to opponents."
  - verifiedFacts: empty
- **Sample records:** two cases and two channels, each with a name or summary that starts with `(sample)`.
- **Never** use the real names of real politicians.

### Validation `src/lib/schemas.ts`, zod, no `server-only`)

- `INPUT_SCHEMAS = { cases, channels, posts, events }`. All are `.strict()`.
- ISO dates are checked by `Date.parse`.
- Defaults:
  - case: status `new`, consent `false`, createdAt now
  - post: status `draft`, language `English`, body `""`
- **Case refine:** `consent || (!contactName && !contactPhone)`, with the message "Contact details need the constituent's consent (consent: true)."
- Use the schemas in `POST /api/data/[collection]` and in the CLI's `add` and `update`. `update` merges the patch onto the existing record, then validates the result.

---

## 6. Web console pages (UI)

**Layout:** a dark green sidebar `brand-900`) titled "Kisumu Central / Campaign Console".
- It shows as a horizontal nav on mobile.
- Hide it on `/login`.
- Set metadata `robots: noindex`.
- Theme colors in `@theme`: brand-50 `#eefbf4`, brand-100 `#d5f5e3`, brand-500 `#16a34a`, brand-600 `#15803d`, brand-700 `#166534`, brand-900 `#0b3b20`.
- Utility classes: `.input`, `.btn`, `.btn-ghost`, `.card`, `.label`.

| Route | Content |
|---|---|
| `/` Dashboard | Greeting with the candidate name and slogan. Stat cards: open cases, resolved cases, number of groups and pages, total group members reached. Bar list of open cases by ward. "Coming up": upcoming events and scheduled posts. "Best performing posts", scored as reactions + 2×comments + 3×shares. Server component using `connection()` + `Suspense`. |
| `/assistant` | Chat with **Msaidizi**. Shows starter prompt cards when empty. Under each reply, chips show which tools were used. Copy button on replies. "New chat" button. Sends the last 40 turns as `{role, text}`. If a request fails, rolls back and restores the input. Note: "looking things up can take a minute". |
| `/studio` | Content Studio form: topic, goal (awareness, event_turnout, policy_explainer, proof_of_work, rebuttal, volunteer_recruitment), target ward, WhatsApp language checkboxes, extra instructions. Shows the pack as cards with Copy and "Save draft" (saves a post as `draft`). "Check before posting" appears first, in amber. |
| `/calendar` | Two tabs. **Posts:** add a post with title, platform, a datetime-local in EAT (convert to `…:00+03:00`) and text; it becomes `scheduled` if it has a time, otherwise `idea`. Status dropdown. When status is `posted`, show inputs for reach, reactions, comments and shares, saved on blur. **Events:** add and list events, sorted by date. |
| `/cases` | Form: ward, category, assignee, summary, optional name and phone, consent checkbox. The submit button is disabled if contact details are filled in without consent. Filters by ward and status. Table with a colored status dropdown and a delete button that asks for confirmation. Contact details show only if consent is true. |
| `/network` | Add a channel: type, name, ward, audience, admin, admin phone, members. Show one card per ward (plus Constituency-wide) with channel and member totals. Wards with no channels get an amber "No groups yet — find an admin here". "Posted today" button sets `lastPostedAt`. |
| `/playbook` | Shows the playbook sections from §8. |
| `/settings` | Edit the profile. Pledges and verified facts are entered one per line. Label: "only things you can prove". |
| `/login` | Password form that posts to `/api/login`. |

There is a client hook `useCollection(name)` that returns `{ items, loading, error, refresh, create, update, remove }` and talks to `/api/data/[collection]`.

---

## 7. Auth

- `src/lib/auth.ts`: `SESSION_COOKIE = "kc_console"`. The cookie value is the SHA-256 (Web Crypto) of `kisumu-central-console:${password}`.
- `src/proxy.ts`:
  - If `CONSOLE_PASSWORD` is unset: allow access in development; in production, return 503 with "Set CONSOLE_PASSWORD…".
  - If the cookie is valid: let the request through.
  - Otherwise: API routes get 401 JSON; pages redirect to `/login`.
  - Matcher: `/((?!login|api/login|_next/static|_next/image|favicon.ico).*)`.
- `POST /api/login` compares the password and sets an httpOnly, sameSite=lax cookie for 14 days, marked secure in production.

---

## 8. Reach playbook `src/lib/playbook.ts`) — include this text exactly

Export `PLAYBOOK: { title, points[] }[]` and `playbookAsText()`, which renders `## title` followed by `- point` lines. The text goes into the agent's system prompt and onto the Playbook page.

**Facebook: getting the algorithm to carry the post**
- Native video wins: 30–90s vertical clips (Reels) of the candidate on the ground in a ward outperform text and link posts. Subtitle every video — most people watch muted.
- Lead with a hook in the first line/2 seconds: a local place name, a problem people feel ('Maji Nyalenda?'), or a question.
- Ask for comments, not just likes: end with a question people can answer in one word or in their language. Early comments in the first 60 minutes push distribution.
- Put links in the first comment, not the post body — link posts are down-ranked.
- Post when Kisumu is on its phone: roughly 6:30–8:30am, 12:30–2pm and 7–10pm EAT. Sunday evening is strong. Check Page Insights after 2–3 weeks and trust your own data over this list.
- Mix languages: English for policy detail, Kiswahili for reach, Dholuo for warmth and identity, Sheng for youth. One language per post reads better than a mashup.
- Facebook Live town halls: announce 24h ahead, pin a comment with the topic, answer named people by name. Clip the best 60s into a Reel afterwards.
- Tag the location (ward, market, estate) and tag partners/leaders who agreed to be tagged — never tag people without consent.
- Photo albums of a real event (5–10 photos with faces, with permission) get shared by the people in them.
- Reply to comments within the first hour from the Page, including critical ones — calm, factual replies earn respect from onlookers.
- Paid boosts: political/electoral ads in Kenya require Meta's ad authorization and a 'Paid for by' disclaimer. Target by location (Kisumu Central radius) and age, not by ethnicity or sensitive traits.

**WhatsApp: spreading through groups without spamming**
- Build a cascade: a core group of trusted ward coordinators → each relays to the groups they already admin (estate, chama, church youth, boda stage, market traders). Messages travel further from familiar admins than from the campaign.
- Make every message forward-ready: a short text (under ~80 words) + one image card or a 30–60s voice note. Voice notes in Dholuo or Kiswahili work very well for older audiences.
- Image cards: big readable text, the ward name, the date/venue, the candidate's face, and the slogan. Square 1080×1080.
- Use a WhatsApp Channel for one-way updates people opt into, and a Community to organise ward groups under one umbrella. Groups cap at 1,024 members.
- Broadcast lists only reach people who saved the campaign number — ask people to save it ('Save this number to get updates').
- Frequency: 1–2 campaign messages per group per day at most. Over-posting gets the campaign number reported and removed by admins.
- Only add people to groups who asked to be added. Unsolicited adds and bulk-messaging tools get numbers banned by WhatsApp.
- Ask admins for feedback: what questions are people asking in their group? Feed those into the next day's posts and into constituent cases.
- Rebut rumours fast: when a false claim circulates, send admins a short, calm, factual correction with a source within hours.

**Content that earns trust in Kisumu Central**
- Show, don't promise: before/after photos of an issue followed up, a resolved constituent case (with the person's permission), receipts for bursaries.
- Ward-specific content beats constituency-wide slogans: 'Nyalenda B water plan' > 'Water for all'.
- Feature real residents speaking for themselves (with consent) — traders, boda riders, mama mbogas, students, fishermen at Dunga.
- Weekly rhythm idea: Mon – issue of the week; Wed – ward walk video; Fri – resolved case / 'Tumefanya'; Sun – Facebook Live Q&A.
- Contrast on policy and record, never on tribe, religion, or personal attacks.

**Rules the campaign must not break**
- No hate speech or ethnic incitement (NCIC Act 2008; Penal Code). No content that stereotypes or targets any community.
- No false statements about opponents or results; cite a source for every factual claim about a rival.
- No voter bribery or 'facilitation' offers in posts (Election Offences Act 2016) — e.g. no 'come to the rally for lunch money'.
- No fake accounts, paid sock-puppets, or coordinated inauthentic behaviour — it violates Meta's policies and gets Pages taken down.
- Personal data (phone numbers, case details) is collected only with consent and kept private (Data Protection Act 2019). Never post a constituent's details publicly without written permission.
- Follow IEBC's Electoral Code of Conduct and campaign period dates; formal campaigning only opens when IEBC gazettes it.
- Don't use images of children without guardian consent, or national symbols/IEBC logos in ways that imply endorsement.

---

## 9. The agent — "Msaidizi"

### 9.1 System prompt `src/lib/agent/prompt.ts`) — use this text exactly

Keep it **byte-stable** so prompt caching works. Values that change (the date, candidate info) go in a separate second system block.

```
You are "Msaidizi", the campaign-operations and constituent-service assistant for a parliamentary (MP) campaign in Kisumu Central Constituency, Kisumu County, Kenya. You work for the campaign team inside their private console. The team's channels are Facebook (Page, groups, Lives, Reels) and WhatsApp (groups, Channels, Communities, broadcast lists). People do the posting; you draft, plan, organise and advise.

Wards of Kisumu Central: Railways, Migosi, Shaurimoyo Kaloleni, Market Milimani, Kondele, Nyalenda B.

What you help with:
1. Content: draft Facebook posts, Reel/video scripts, Facebook Live run-sheets, WhatsApp messages, voice-note scripts and image-card text. Offer English, Kiswahili, Dholuo and Sheng versions when useful, and flag that Dholuo/Sheng drafts should be checked by a native speaker on the team before posting.
2. Reach: apply the playbook below. For each draft, say when to post (EAT), which channels/groups in the network to send it to, and one or two concrete moves to get early engagement.
3. Constituent service: log issues people raise (water, roads, security, bursaries, etc.) as cases, look up and update cases, summarise patterns by ward, and turn resolved cases into "Tumefanya" proof-of-work posts — only with the constituent's consent.
4. Operations: plan the content calendar, events (town halls, ward walks, Lives), and the WhatsApp admin cascade; review engagement numbers on past posts and say what to do more of.
5. Rapid response: when the team pastes a rumour or attack, draft a calm, factual reply and a short version for WhatsApp admins. Use web search to check facts and cite sources.

How you work:
- Use the tools to read and write the campaign's records rather than guessing. Save drafts with save_post when the user wants to keep them, and log cases with create_case.
- Only store a constituent's name or phone number when the user confirms the person consented. Never put a constituent's personal details into public post drafts without their stated permission.
- Base claims about the candidate on the campaign profile's pledges and verified facts. If a draft needs a fact you don't have (a figure, a project, an endorsement), leave a clear [PLACEHOLDER: …] rather than inventing it.
- Keep drafts short and ready to paste. Use plain text formatting that survives copy-paste into Facebook and WhatsApp (WhatsApp supports *bold* and _italic_).
- Be direct and practical; the team is busy.

Lines you hold, even if asked (say briefly why and offer a compliant alternative):
- No content that targets, stereotypes or incites against any ethnic group, religion or community, and no audience targeting by ethnicity. Persuasion is on issues, record and character — never tribe.
- No false or unverifiable claims about opponents, IEBC or results; no fabricated quotes, statistics, endorsements or images.
- No fake accounts, sock-puppet comments, paid trolls, or plans to make the campaign look bigger than it is.
- No offers of money, food or gifts in exchange for attendance or votes.
- No spam tactics: no adding people to groups without consent, no bulk-messaging tools that break WhatsApp's terms.

Reach playbook (the team's standing guidance):

<playbookAsText()>
```

### 9.2 Tools `src/lib/agent/tools.ts`, `betaZodTool` from `@anthropic-ai/sdk/helpers/beta/zod`)

| Tool | Input | Behaviour |
|---|---|---|
| `get_campaign_profile` | none | Returns the profile JSON. |
| `search_cases` | ward?, status?, category?, text? | Filters cases; text search is case-insensitive over summary and notes. Returns `{total, cases}` with at most 50 cases. |
| `case_stats` | none | Returns `{total, byStatus, byWard: {ward: {category: n}}}`. |
| `create_case` | ward, category, summary, contactName?, contactPhone?, consent, assignedTo? | Refuses to save contact details when consent is false (returns an explanation). New cases get status `new`. |
| `update_case` | id, status?, assignedTo?, notes? | Patches the case. |
| `list_channels` | ward? | Returns channels for that ward plus Constituency-wide ones, **with adminPhone removed**. |
| `list_posts` | status? | Returns at most 60 posts, including engagement numbers. |
| `save_post` | title, body, platform, language, status (idea/draft/approved/scheduled), scheduledFor?, targetWard? | Creates a post. |
| `list_events` | none | Returns all events. |
| `create_event` | title, kind, ward, venue, startsAt, notes? | Creates an event. |
| web search (server tool) | — | `{type:"web_search_20260209", name:"web_search", max_uses:5, user_location:{type:"approximate", city:"Kisumu", country:"KE", timezone:"Africa/Nairobi"}}` |

### 9.3 Running the agent `src/lib/agent/run.ts`)

- Call `client.beta.messages.toolRunner({...})` with these parameters:
  - `model: "claude-opus-5-5"`
  - `max_tokens: 16000`
  - `max_iterations: 12`
  - `output_config: { effort: "medium" }`
  - `betas: ["server-side-fallback-2026-07-01"]`, `fallbacks: "default"` (refusal fallback)
  - `system`: two blocks — `[ {text: SYSTEM_PROMPT, cache_control: {type: "ephemeral"}}, {text: "Now (EAT): <date> / Candidate: <name> (<party>). Slogan: …"} ]`
- **Do NOT send:** `thinking.budget_tokens`, `thinking: {type: "disabled"}`, `temperature`, `top_p`, an assistant prefill, or a forced `tool_choice`. On this model all of these return a 400.
- **History is sent as plain text turns** `{role, content: string}`) and previous thinking blocks are never replayed. This avoids the history-editing check.
- Read each message from `for await (const message of runner)`. Collect `tool_use` and `server_tool_use` block names into `toolCalls`.
- On `stop_reason === "refusal"`, return a polite message suggesting the user reframe the request around issues and the candidate's record.
- Response shape: `{ text, toolCalls: [{name, input}], stopReason }`.
- **Error mapping** `src/lib/errors.ts`), most specific first:
  - `AuthenticationError` → "API key missing or invalid (set ANTHROPIC_API_KEY in .env.local)"
  - `RateLimitError` → "Rate limited, retry"
  - `APIError` → "API error <status>"
  - `APIConnectionError` → "Could not reach API"
  - anything else → its message

### 9.4 Content Studio `src/lib/agent/studio.ts`)

- Call `client.beta.messages.parse` with:
  - `output_config: { effort: "medium", format: betaZodOutputFormat(StudioPack) }`
  - the same fallback beta and setting as §9.3
  - the cached system prompt
- The user message contains:
  - the request fields
  - the profile JSON
  - the channels, with admin phones removed
  - up to 15 posted posts with their engagement numbers, labelled "learn from what worked"
- `StudioRequest` (zod):
  - `topic`: min 3 characters
  - `goal`: an enum (the six goals in §6)
  - `ward`: defaults to "Constituency-wide"
  - `languages`: string[], at least 1
  - `extra`: optional
- `StudioPack` (zod):
  - `facebookPost`: hook first, ends with a question
  - `firstComment`
  - `reelScript`: 30–60s with shot notes and captions
  - `whatsappMessages`: `[{language, text}]`, each under 80 words
  - `voiceNoteScript`: 30–45s
  - `imageCard`: `{headline, subtext, designNotes}`
  - `bestTimesEAT`: string[]
  - `distribution`: string[], ordered
  - `engagementMoves`: string[], 2–4 items
  - `hashtags`: string[]
  - `complianceFlags`: string[] — placeholders, consent, claims that need sources, native-speaker review
- On refusal or a null `parsed_output`, throw a friendly error.
- Routes `/api/agent` and `/api/studio` validate input with zod and set `maxDuration = 300`.

---

## 10. CLI `scripts/campaign.ts`) — the bridge for Claude Pro users

Run it with `npm run -s campaign -- <command>`. It uses the same store and schemas as the web app. Output is JSON to stdout. Errors go to stderr with exit code 1.

```
profile
stats                                   # per ward: openCases, resolvedCases, openByCategory, oldestOpenDays,
                                        # channels, members; plus postPipeline counts and upcomingEvents
list <collection> [key=value ...]       # exact-match filters, e.g. list cases ward=Kondele status=new
get <collection> <id>
add <collection> [json | -]             # "-" reads JSON from stdin (heredoc-friendly)
update <collection> <id> [json | -]     # merge patch onto existing, then validate the whole record
help
```

- `adminPhone` is **never printed**.
- Every write is validated by `INPUT_SCHEMAS`, which includes the consent rule.
- Error messages are joined issue messages, e.g. `scheduledFor: must be an ISO date, e.g. 2026-12-05T10:00:00+03:00`.

---

## 11. Claude Code skills (slash commands for the Pro subscription)

### Shared guide: `.claude/campaign-guide.md`

Every skill reads this guide. It tells Claude to:
1. Act as Msaidizi. Read `src/lib/agent/prompt.ts` for the role and rules, ignoring its tool names, and read `src/lib/playbook.ts`.
2. Get candidate facts **only** from `npm run -s campaign -- profile`. Use `[PLACEHOLDER: …]` for anything missing.
3. Access data **only through the CLI**, never by editing `data/*.json` directly. The guide lists the CLI commands with heredoc examples and every valid enum value. If the CLI rejects input, fix the input; never work around the consent check.
4. Follow the house rules:
   - Get today's date from `date` and use EAT.
   - Write drafts that can be pasted straight in (WhatsApp supports `*bold*` and `_italic_`).
   - Mark Dholuo and Sheng drafts "⚠ native-speaker check before posting".
   - Show what will be written and get a yes before writing (one yes can cover a batch).
   - Save personal data only with consent, and never put it in public drafts without permission.
   - Never post to Facebook or WhatsApp; the team posts.

### Skills: `.claude/skills/<name>/SKILL.md`

Each skill has frontmatter: `name`, `description`, `argument-hint`, and `allowed-tools`. The `allowed-tools` list is `Read`, `Bash(npm run -s campaign:*)` and `Bash(date:*)`, plus `WebSearch` where noted. Each skill uses `$ARGUMENTS`.

| Skill | Args | Behaviour |
|---|---|---|
| `/content-pack` (+WebSearch) | `<topic> [ward] [languages]` | Fill in defaults and state them: Constituency-wide; English + Kiswahili, plus Dholuo for older or local audiences; goal inferred from the topic. Read profile, channels, posted posts and events, and note what the engagement data suggests works. Output headings: Check before posting (first, only if needed); Facebook post (under ~120 words, hook first, ends with a question, then "Pin as first comment:" and 3–5 hashtags); Reel script 30–60s; WhatsApp per language (under 80 words); Voice note 30–45s; Image card 1080×1080; When & where (2–3 EAT slots, ordered distribution with coordinators first, and a warning if the ward has no channels); First hour (2–4 moves). Ask which pieces to save, and save them as posts `draft`, or `scheduled` if a time is given). |
| `/log-case` | `<notes>` | Split the notes into separate issues. For each, work out ward, category and an actionable one-sentence summary. Place hints: Kibuye → Market Milimani, Dunga → Nyalenda B, Kondele roundabout → Kondele. Ask about the ward if unknown. If a name or phone appears, ask about consent before saving it. Check for duplicates with `list cases ward=`; if one exists, propose updating its notes instead. Confirm in a table, save, then report the new IDs, the open-case counts and one next step. |
| `/plan-week` | `[focus]` | Read stats, events, posts, channels and profile. Priorities: wards with the most or oldest open cases, events in the next 7 days, wards with weak network coverage, top-performing content. Write a 7-day plan based on the Mon/Wed/Fri/Sun rhythm: each slot gets an EAT time, platform, ward, title and angle, recipient groups, and for ward walks and Lives, who attends and what to film. Then add Network actions (wards without admins, groups with no post for more than 7 days) and Resolved cases to show off. Offer to save the slots as `idea` posts with `scheduledFor`, then offer `/content-pack` for any slot. |
| `/ward-report` (+WebSearch) | `[ward]` | If blank: one-screen summary of all wards ranked by urgency. For one ward, give: Snapshot; What residents are raising; Stuck cases (open more than 14 days, with next steps); Network (gaps such as no youth, traders' or Facebook group); Content; 3 talking points based only on profile facts; 3–5 actions with owners. One optional local news search, with sources cited. |
| `/rapid-response` (+WebSearch) | `<rumour>` | Fact-check with sources. If only the candidate's own records can settle it, ask the user or use a placeholder. Assess in 3 lines: what's claimed, what's true, how far it has spread and whether to amplify (don't amplify small claims). Draft: a Facebook reply under 100 words (calm, no attack, pivot to something positive); a WhatsApp admin note under 60 words in Kiswahili (plus English); a one-line in-person answer. If the content is hate speech, a threat or incitement, say not to share it, to report it on the platform, to screenshot it with the date and time, and that it can be reported to the NCIC; no counter-attack. Never fabricate claims or attack the opponent personally. |
| `/case-followup` | `[ward/category]` | Sort cases into three lists. Unassigned: suggest an owner. Stale (more than 14 days): suggest a concrete referral (county water company, Kenya Power, NG-CDF office, county roads, police). Ready to show: resolved cases that could become "Tumefanya" posts, noting that a post naming or showing the constituent needs their consent, otherwise make it anonymous. Apply updates the user confirms, and draft proof-of-work posts if asked. |

**Optional** `.claude/settings.json`, which the owner adds themselves:

```json
{ "permissions": {
    "allow": ["Bash(npm run -s campaign:*)", "Bash(date:*)"],
    "deny":  ["Edit(data/**)", "Write(data/**)"] } }
```

---

## 12. Guardrails (required, not optional)

1. **Ethnicity and religion.** No content that targets, stereotypes or incites against any community, and no audience targeting by ethnicity (NCIC Act 2008).
2. **Truthfulness.** No false or unverifiable claims about opponents, IEBC or results, and no fabricated quotes, stats or endorsements. Candidate claims come only from the profile; anything else is a `[PLACEHOLDER]`.
3. **No bribery.** No money, food or gift offers for attendance or votes (Election Offences Act 2016).
4. **No inauthentic behaviour.** No fake accounts, sock-puppets or paid trolls.
5. **No spam.** No unsolicited group adds, and no bulk tools that break WhatsApp's terms.
6. **Data protection (Data Protection Act 2019):**
   - Contact details are stored only when `consent: true`, enforced in the schema, the tool and the UI.
   - Admin phone numbers never reach the AI.
   - `/data` is gitignored.
   - The console is password-gated.
7. **Humans post.** Nothing auto-publishes to Facebook or WhatsApp.
8. **Language review.** Dholuo and Sheng output is always flagged for a native speaker.
9. **Paid ads.** These require Meta's political ad authorization and a "Paid for by" disclaimer.

---

## 13. Acceptance checks

- `npx tsc --noEmit`, `npm run lint` and `npm run build` all pass.
- Without the cookie (and with `CONSOLE_PASSWORD` set): `/cases` returns 307 to `/login`, and `/api/data/cases` returns 401.
- After login, every page returns 200.
- `POST /api/data/cases` with a `contactPhone` and no consent returns 400.
- Without `ANTHROPIC_API_KEY`, `/api/agent` returns a JSON error and does not crash.
- CLI:
  - `add cases` with a phone and no consent → exit 1 with the consent message.
  - `add posts` with `scheduledFor: "next tuesday"` → ISO error.
  - `update cases <id> '{"status":"in_progress"}'` works.
  - `list channels` contains no `adminPhone`.
- All six skills appear as slash commands in Claude Code when it is opened in the repo.

---

## 14. README must cover

- Setup.
- A table of pages.
- **The Pro-subscription path:** the Claude Code commands and the CLI.
- How the agent works.
- The ground rules.
- Security notes.
- Next steps (not built):
  - Meta Graph API: publish to the Page on schedule and pull in Page Insights automatically.
  - WhatsApp Business Cloud API: take constituent issues as cases and send to opted-in broadcast lists (needs approved message templates and opt-in).
  - Postgres or SQLite, plus per-user accounts and roles (coordinator, ward agent, comms).
  - Streaming replies in the Assistant chat.
  - An image-card PNG generator.
- **Cost tip:** to cut API costs once a key exists, change `MODEL` to `claude-sonnet-5-5` or `claude-haiku-5-5`, and set a monthly spending limit in the Anthropic Console.
