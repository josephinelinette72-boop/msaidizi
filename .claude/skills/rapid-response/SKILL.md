---
name: rapid-response
description: Fact-check a rumour or attack and draft a calm reply, a WhatsApp admin note, and a one-line in-person answer.
argument-hint: "<rumour>"
allowed-tools: "Read, Bash(npm run -s campaign:*), Bash(date:*), WebSearch"
---

Read `.claude/campaign-guide.md` and follow it. Rumour or attack: $ARGUMENTS

Grok Build does not enforce allowed-tools. Search the web when you need sources. Do not write under `data/` until the team says yes. Never post or reply on a platform.

1. Fact-check with sources. If only the candidate's own records can settle it, ask or use `[PLACEHOLDER: …]`.
2. Assess in three lines: what is claimed, what is true, and how far it has spread. Do not amplify a small claim.
3. If it is worth answering, draft:
   - a Facebook reply under 100 words, calm, no attack, pivoting to something positive
   - a WhatsApp admin note under 60 words in Kiswahili, plus English
   - a one-line in-person answer
4. Run `check` on the drafts.
5. If the content is hate speech, a threat or incitement: say not to share it, to report it on the platform, to screenshot it with the date and time, and that it can be reported to the NCIC. Do not reproduce it and do not counter-attack.
6. Never fabricate a claim or attack an opponent personally. Offer to save a `rumour_handled` lesson after a yes.
