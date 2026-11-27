---
name: content-pack
description: Draft a Kisumu Central content pack — Facebook post, Reel, WhatsApp, voice note and image card — for a topic.
argument-hint: "<topic> [ward] [languages]"
allowed-tools: "Read, Bash(npm run -s campaign:*), Bash(date:*), WebSearch"
---

Read `.claude/campaign-guide.md` and follow it. Arguments: $ARGUMENTS

Grok Build does not enforce allowed-tools. Use only Read, the campaign CLI, `date`, and web search. Do not write under `data/`.

1. Fill defaults and state them. Ward defaults to Constituency-wide. Languages default to English and Kiswahili, plus Dholuo for an older or local audience. Infer the goal from the topic.
2. Run `date` and treat every time as EAT.
3. Read the profile, channels, posted posts, events and lessons through the CLI. Say in one line what the engagement data suggests.
4. Search the web only when a fact is not in the profile. Cite it, or use `[PLACEHOLDER: …]`.
5. Output in this order:
   - Check before posting (first, only if something needs a check). Run `npm run -s campaign -- check '<json>'` on each public draft.
   - Facebook post: under about 120 words, hook first, ends with a question, then `Pin as first comment:` and 3–5 hashtags.
   - Reel script, 30–60 seconds.
   - WhatsApp, one block per language, each under 80 words.
   - Voice note, 30–45 seconds.
   - Image card, 1080×1080.
   - When and where: 2–3 EAT slots, distribution with coordinators first, and a warning if the ward has no channels.
   - First hour: 2–4 moves.
6. Mark Dholuo and Sheng drafts `⚠ native-speaker check before posting`.
7. Ask which pieces to save. After a yes, save them as posts with status `draft`, or `scheduled` when a time was given. Never mark them posted.
