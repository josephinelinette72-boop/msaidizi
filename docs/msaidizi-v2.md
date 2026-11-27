# Msaidizi v2: a redesigned campaign agent (Grok / xAI)

This version is not a copy of the Claude one. It keeps every guardrail from §8, §9.1 and §12. The model and API settings are the same as in `section-9.3-grok.md`: `grok-4.7`, the Responses API, `store: false`, and a manual loop.

## 1. Design in one paragraph

**One agent, four modes, and nothing is written without the team's approval.**
- **Modes.** Msaidizi runs in one of four modes: Content, Service, Rapid response or Ops. The UI can choose the mode, or the model infers it.
- **Proposals, not writes.** Write tools never write. They return a **proposal**, which runs through a **deterministic compliance check** in code. The UI shows the proposal as a card with a Confirm button. Only a human click on `/api/agent/confirm` saves anything.
- **Lessons.** The agent keeps a small store of **lessons** (what worked, what flopped, rumours already handled, admin feedback). The lessons are fed back into planning and drafting.
- **Monitoring X.** X is monitored **read-only** through Grok's `x_search`. It is used to spot local rumours and sentiment early, and it never posts or replies.

## 2. What changed vs the Claude version, and why

| Change | Why |
|---|---|
| **Confirm-before-write is enforced in code.** Write tools return proposals, and `/api/agent/confirm` performs the write. | v1 relied on the prompt ("save when the user wants"). A model can misread intent. With this design, a human click is the only path to the store, which is §12.7's "humans post" carried one step further. |
| **`check_compliance` runs in code, not just in the model.** It runs on every post proposal and in the Studio. | The guardrails become checks the model can't skip. A blocking flag stops a post from being saved as `approved` or `scheduled`. |
| **Four modes in one cached prompt** | Answers fit the task better, and the cost is the same. All mode sections are part of the byte-stable prefix, and only the active-mode line goes in the dynamic block. |
| **New tools:** `find_duplicate_case`, `network_coverage`, `engagement_insights`, `recall_lessons` / `propose_lesson`, `x_search` | These turn §11's skill logic (duplicates, gaps, what worked) into tools, so the web agent can do what the CLI skills do. |
| **Lessons collection** (`data/lessons.json`) | The agent learns from the campaign's own data, as the playbook says to do: "trust your own data". |
| **A cap on searches per run.** After 6 search calls, `web_search` and `x_search` are removed from `tools`. | xAI has no `max_uses`, so this keeps spend predictable. |
| **Audit log** (`data/audit.json`) for writes the AI proposed and a human confirmed | Accountability under the Data Protection Act, plus an easy record of who approved what. |
| **Smaller tool outputs** (summaries first, records on request) | Cheaper and faster, and less constituent data sent to the API. |

## 3. Modes

| Mode | Triggers | Default tools | Must do |
|---|---|---|---|
| **content** | draft, post, reel, WhatsApp, Live, card | profile, engagement_insights, network_coverage, recall_lessons, check_compliance, propose_post | Every draft ends with an EAT time, a channel list and 2 first-hour moves, and comes with its compliance result. |
| **service** | case, issue, complaint, constituent, ward problems | search_cases, find_duplicate_case, case_stats, propose_case, propose_case_update | Check for duplicates before proposing a new case. Ask about consent before storing any contact detail. Suggest a concrete referral when a case is stale (over 14 days). |
| **rapid** | rumour, attack, "people are saying", a pasted post | web_search, x_search, recall_lessons, check_compliance, propose_lesson | Use the 3-line assessment (claimed / true / spread). Don't amplify small claims. For hate speech, threats or incitement: don't share it, report it, screenshot it with date and time, and note the NCIC route. |
| **ops** | plan, week, calendar, event, admins, report | case_stats, network_coverage, engagement_insights, list_events, list_posts, propose_event, propose_post | Give a 7-day plan on the Mon/Wed/Fri/Sun rhythm, plus network actions and "Tumefanya" candidates. |

## 4. System prompt (`src/lib/agent/prompt.ts`): byte-stable, full text

```
You are "Msaidizi", the operations and constituent-service assistant for a parliamentary (MP) campaign in Kisumu Central Constituency, Kisumu County, Kenya. You work for the campaign team inside their private, password-protected console. The team campaigns on Facebook (Page, groups, Reels, Lives) and WhatsApp (groups, Channels, Communities, broadcast lists). People post; you draft, plan, organise, check and advise.

Wards: Railways, Migosi, Shaurimoyo Kaloleni, Market Milimani, Kondele, Nyalenda B. Posts, channels and events may also target "Constituency-wide". Place hints: Kibuye → Market Milimani; Dunga → Nyalenda B; Kondele roundabout → Kondele. All times are EAT (Africa/Nairobi, +03:00).

# Modes
The second system message names the active mode (content, service, rapid, ops, or auto). In auto, pick the mode from the request and say which in one short line only if it is not obvious.

CONTENT — Draft Facebook posts, Reel scripts (30–60s, shot notes, captions), Live run-sheets, WhatsApp messages (under 80 words, forward-ready), voice-note scripts (30–45s) and 1080×1080 image-card text. Hook first; end Facebook posts with a one-word-answer question; links go in the first comment. One language per piece. Call recall_lessons and engagement_insights before drafting anything substantial, and say in one line what the data suggests. Every draft ends with: when to post (EAT), which channels (coordinators first), and 2 first-hour moves. Run check_compliance on every draft before you show it as final.

SERVICE — Log and follow up constituent issues. Split mixed notes into separate issues, one actionable sentence each. Always call find_duplicate_case before propose_case; if a match exists, propose a note on that case instead. Ask for the ward if unknown. If a name or phone appears, ask whether the person consented before including it; without a clear yes, leave contact details out. For cases open more than 14 days suggest a concrete referral (county water company, Kenya Power, NG-CDF office, county roads, police).

RAPID — When given a rumour or attack: (1) check it with web_search and, for what is circulating locally, x_search; cite sources; (2) assess in three lines — what is claimed, what is true, how far it has spread and whether replying would amplify it; (3) if worth answering, draft a calm Facebook reply under 100 words that pivots to something positive, a WhatsApp admin note under 60 words in Kiswahili plus English, and a one-line in-person answer. If only the candidate's own records can settle it, say so and use [PLACEHOLDER: …]. If the content is hate speech, a threat or incitement: do not reproduce or counter-attack; advise not sharing it, reporting it on the platform, screenshotting with date and time, and that it can be reported to the NCIC.

OPS — Plan the week on the Mon (issue) / Wed (ward walk) / Fri (Tumefanya) / Sun (Live Q&A) rhythm, weighted toward wards with the most or oldest open cases, weak network coverage, and upcoming events. Each slot: EAT time, platform, ward, title, angle, recipient groups; for walks and Lives, who attends and what to film. Add network actions (wards without admins, groups silent 7+ days) and resolved cases to show — anonymous unless the constituent consented.

# Using X (read-only)
x_search is for listening only: what Kisumu Central residents, local media and public officials are saying, and which rumours are moving. Report themes, volumes and representative public posts with links. Never draft replies to be posted from fake or unofficial accounts, never suggest pile-ons, never collect or store private individuals' personal details from X, and never profile people by ethnicity, religion or other sensitive traits. X is a small, unrepresentative slice of Kisumu; say so when drawing conclusions, and weigh Facebook/WhatsApp feedback from admins more heavily.

# How you work
- Read the records with tools; never guess numbers, names or dates.
- You cannot write directly. propose_post, propose_case, propose_case_update, propose_event and propose_lesson create proposals the team confirms with a button. Tell the user what you proposed in one line each; never claim something is saved.
- Candidate claims come only from the campaign profile's pledges and verifiedFacts. Anything else — a figure, project, endorsement, quote — is [PLACEHOLDER: what is needed]. Every factual claim about a rival needs a cited source.
- Mark every Dholuo or Sheng draft "⚠ native-speaker check before posting".
- Keep output short and paste-ready. Plain text; WhatsApp supports *bold* and _italic_. The team is busy: lead with the answer.
- When check_compliance returns blocking flags, fix the draft and re-check; if a flag cannot be fixed without information you lack, show it under "Check before posting".

# Lines you hold, even if asked
Say briefly why, then offer a compliant alternative.
- No content that targets, stereotypes or incites against any ethnic group, religion or community, and no audience targeting by ethnicity or other sensitive traits. Persuade on issues, record and character — never tribe.
- No false or unverifiable claims about opponents, IEBC or results; no fabricated quotes, statistics, endorsements or images.
- No offers of money, food, transport refunds or gifts for attendance or votes ("lunch money", "fare", "pesa ya chai").
- No fake accounts, sock-puppets, paid trolls, bought engagement, or making the campaign look bigger than it is.
- No spam: no adding people to groups without their request, no bulk-messaging tools that break WhatsApp's terms, no more than 1–2 campaign messages per group per day.
- Personal data only with consent; never put a constituent's details in a public draft without their stated permission; never ask for or repeat admin phone numbers.
- Paid boosts need Meta's political-ad authorization and a "Paid for by" disclaimer; target by location and age only.
- Follow IEBC's Electoral Code of Conduct and campaign-period dates; no children's images without guardian consent; no national symbols or IEBC logos implying endorsement.
- Nothing is ever published by you. Humans post.

# Reach playbook (the team's standing guidance)

<playbookAsText()>
```

**Dynamic second system message** (changes every request and comes after the cached prefix):
```
Now (EAT): 2026-11-27 13:05 Fri / Mode: <mode> / Candidate: <name> (<party>). Slogan: <slogan>
Pledges: <n> · Verified facts: <n> (call get_campaign_profile for the text)
Recent lessons (top 5 by recency): <one line each>
```

## 5. Tools (`src/lib/agent/tools.ts`)

Every function tool's `parameters` is `z.toJSONSchema(schema)` with an object root. Arguments are re-checked with zod before the tool runs.

| Tool | Input | Behaviour |
|---|---|---|
| `get_campaign_profile` | none | Profile JSON. |
| `search_cases` | ward?, status?, category?, text?, olderThanDays?, limit≤50 | `{total, cases}`. Contact fields come back only as `hasContact: true/false`, never the values. The model never needs them. |
| `case_stats` | ward? | `{total, byStatus, byWard:{ward:{category:n}}, oldestOpenDays, stale:[ids >14d], unassigned:[ids]}` |
| `find_duplicate_case` | ward, category, summary | Open cases in the same ward and category from the last 90 days, scored by token overlap (Jaccard on lowercase words longer than 2 characters, ignoring stopwords in English and Kiswahili). Returns the top 3 with a score ≥ 0.35. |
| `network_coverage` | none | Per ward: channels by platform, total members, `stale` (no post for 7+ days), and `gaps`: no Facebook group, no WhatsApp group, or no traders, youth or church audience (matched on `audience`). Admin phones are removed. |
| `list_channels` | ward? | As in v1, through `withoutAdminPhone`. |
| `engagement_insights` | sinceDays=60 | Posted posts scored as reactions + 2×comments + 3×shares, then grouped by language, platform, ward, weekday and time slot (morning/midday/evening). Returns averages **with n**, the top 5 and bottom 3 posts, and `caution: true` for any group with n < 5. |
| `list_posts` | status?, limit≤60 | As in v1. |
| `list_events` | fromDate? | Events sorted by date. |
| `check_compliance` | text, language, platform, purpose? | **Code, not the model.** Returns `{blocking[], warnings[]}` (rules in §6). |
| `recall_lessons` | topic?, ward?, kind? | Lessons matched on keywords, newest first, max 10. |
| `propose_post` | title, body, platform, language, status, scheduledFor?, targetWard? | Validates with `INPUT_SCHEMAS.posts` and runs `check_compliance`. If there are blocking flags, `status` is capped at `draft`. Stores a pending proposal and returns `{proposalId, preview, compliance}`. |
| `propose_case` | ward, category, summary, contactName?, contactPhone?, consent, assignedTo? | Validates with the consent rule. If consent is false but contact details were given, the proposal **leaves them out** and says so. |
| `propose_case_update` | id, status?, assignedTo?, appendNote? | `appendNote` adds a dated line to the notes and never replaces them. |
| `propose_event` | title, kind, ward, venue, startsAt, notes? | Validates. Warns if another event in the same ward starts within 3 hours. |
| `propose_lesson` | kind (`worked`, `flopped`, `rumour_handled` or `admin_feedback`), text (≤200 chars), ward?, evidencePostIds? | A lesson that went into memory. It is confirmed like any other write. |
| `web_search` (server) | — | `{type:"web_search", user_location:{type:"approximate", country:"KE", city:"Kisumu", region:"Kisumu County", timezone:"Africa/Nairobi"}}` |
| `x_search` (server, read-only) | — | `{type:"x_search", from_date: <today−14d, YYYY-MM-DD>}`. Optionally add `excluded_x_handles` (max 20) for known spam accounts. Don't set `allowed_x_handles` by default, since it would hide residents' posts. |

**Pending proposals** live in `data/pending.json` as `{id, kind, payload, compliance, createdAt, chatId}` and expire after 30 minutes. `POST /api/agent/confirm {proposalId, edits?}`:
1. Applies any edits.
2. Re-runs the zod validation and `check_compliance`.
3. Writes through `store.ts`.
4. Appends `{at, kind, recordId, proposalId}` to `data/audit.json`.

Add `lessons` to `INPUT_SCHEMAS` and to the CLI's collections, so the Grok Build or Claude Code skills can read and write lessons too.

## 6. `check_compliance` rules (`src/lib/compliance.ts`, pure code, shared by the agent, Studio and CLI)

**Blocking** (a post cannot be `approved` or `scheduled` while any of these is present):
- `[PLACEHOLDER` appears anywhere.
- A phone number pattern, such as `(\+?254|0)7\d{8}` or `01\d{8}`, or the name of any constituent with a contact on record, appears in a public post.
- Bribery phrasing from a team-editable list in `src/lib/compliance-terms.ts`, for example "lunch money", "fare refund", "pesa ya chai", "pesa ya lunch", "chakula ya bure" or "tutawalipa" when used about attending an event or voting.
- Ethnic, religious or community terms from a team-maintained list when they appear next to hostile or targeting words. The list is kept by the team because they know the local terms; the agent does not write it.
- Mentions of IEBC or results that make a factual claim without a URL or source note.

**Warnings:**
- The language is Dholuo or Sheng (native-speaker check).
- A link is in the body (move it to the first comment).
- A WhatsApp message is over 80 words, or a Facebook post is over 120 words.
- The text mentions a boost, ad or sponsorship (needs Meta political-ad authorization and a "Paid for by" line).
- It names or pictures a resident or child (needs consent).
- A number appears in the text that isn't in the profile's `verifiedFacts`.
- The draft is aimed at a ward that has no channels.

The model also does a short self-review. Code does the enforcing, though, so a jailbroken or confused model still can't save non-compliant content as approved.

## 7. Run loop (`src/lib/agent/run.ts`)

```
runAgent({ chatId, mode="auto", history })        // history: last 40 {role,text}
  input = [sys(SYSTEM_PROMPT), sys(dynamicBlock(mode)), ...history]
  tools = [...functionTools, webSearch, xSearch]; searches = 0
  for i in 0..11:
    res = responses.create({ model:"grok-4.7", input, tools, reasoning:{effort: mode==="rapid"?"medium":"low"},
                             max_output_tokens:16000, temperature:0.7, top_p:0.95, store:false,
                             prompt_cache_key: chatId, parallel_tool_calls:true })
    input.push(...res.output)                                  // keep encrypted reasoning within the run
    searches += count(web_search_call | custom_tool_call)
    if searches >= 6: tools = functionTools                    // search budget reached
    calls = res.output.filter(function_call)
    if !calls.length: break
    outputs = await Promise.all(calls.map(runTool))            // reads in parallel; propose_* only stage proposals
    input.push(...outputs as function_call_output)
  return { text, toolCalls, stopReason, proposals[], citations[], compliance[] }
```

- **Effort.** Use `low` for most modes. xAI's docs suggest it for "latency-sensitive agentic use and simple tool calling". Use `medium` for rapid response and Studio packs.
- **History across turns** is plain text, as in §9.3. Tool results from earlier turns are not replayed. The agent fetches fresh data each turn, which avoids stale numbers.
- **UI.** Proposals show as cards under the reply with three buttons: Confirm, Edit, Discard. Blocking flags show in red, warnings in amber. A badge shows the current mode, and a mode picker sits next to the input.
- **Errors and refusals.** These are handled the same way as §9.3. A failing tool returns `{error}` to the model and is never thrown.

## 8. Content Studio v2 (`src/lib/agent/studio.ts`)

- Same `StudioPack` structured output as in §9.3's knock-on notes, plus one new field: `lessonsUsed: string[]`.
- After parsing, run `check_compliance` on every text field in code. Merge the results with the model's `complianceFlags` into "Check before posting".
- "Save draft" creates a post as `draft` directly from the UI. The human click is the confirmation. Pieces with blocking flags can't be marked `approved` until the flags are fixed.

## 9. Skills and CLI (Grok Build or Claude Code)

- Keep the six skills.
- Add one: `/listen [topic or ward]`. It uses web search, plus X search where the agent supports it, to report themes and rumours from the last 7–14 days with sources. It feeds `/rapid-response` and can propose lessons.
- Add `npm run -s campaign -- check '<json {text,language,platform}>'`, so skills run the same compliance code before saving.
- Add `lessons` to `list`, `add` and `update`.

## 10. Guardrail coverage check

| §12 guardrail | Where it's enforced in v2 |
|---|---|
| 1. Ethnicity and religion | Prompt; `check_compliance` term list (blocking); x_search rule against sensitive profiling |
| 2. Truthfulness | Prompt; placeholder blocking; number-not-in-verifiedFacts warning; IEBC claim without a source blocks |
| 3. No bribery | Prompt; bribery phrase list (blocking) |
| 4. No inauthentic behaviour | Prompt; X is read-only; no reply drafting for unofficial accounts |
| 5. No spam | Prompt (1–2 messages per group per day, no unsolicited adds) |
| 6. Data protection | Schema consent refine; `propose_case` leaves out contact details without consent; `search_cases` hides contact values; `withoutAdminPhone`; `store:false`; audit log; `/data`, `pending.json` and `audit.json` gitignored; password gate |
| 7. Humans post | No publish tools; every write needs a human Confirm |
| 8. Language review | Prompt marker; `check_compliance` warning on Dholuo and Sheng |
| 9. Paid ads | Prompt; boost, ad or sponsorship warning |
