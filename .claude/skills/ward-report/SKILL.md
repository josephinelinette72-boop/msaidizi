---
name: ward-report
description: Summarise one Kisumu Central ward, or rank all wards by urgency, with optional local news.
argument-hint: "[ward]"
allowed-tools: "Read, Bash(npm run -s campaign:*), Bash(date:*), WebSearch"
---

Read `.claude/campaign-guide.md` and follow it. Ward: $ARGUMENTS

Grok Build does not enforce allowed-tools. Use only Read, the campaign CLI, `date`, and one web search when local news would help. Do not write under `data/`.

If the ward is blank, give a one-screen summary of all six wards ranked by urgency (open cases, age, and network gaps).

For one ward, give:

- Snapshot
- What residents are raising
- Stuck cases (open more than 14 days) with a next step
- Network gaps, such as no youth, traders or Facebook group
- Content already aimed at the ward
- 3 talking points taken only from the profile. Anything else is a placeholder.
- 3–5 actions with owners

One optional local news search, with sources cited. Do not treat unsourced claims as fact.
