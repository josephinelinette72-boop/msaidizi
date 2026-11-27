---
name: log-case
description: Turn rough notes into separate constituent cases, check for duplicates, and save only after a yes and consent.
argument-hint: "<notes>"
allowed-tools: "Read, Bash(npm run -s campaign:*), Bash(date:*)"
---

Read `.claude/campaign-guide.md` and follow it. Notes: $ARGUMENTS

Grok Build does not enforce allowed-tools. Use only Read, the campaign CLI and `date`. Do not write under `data/`.

1. Split the notes into separate issues. For each one, decide the ward, category and one actionable sentence.
2. Place hints: Kibuye → Market Milimani, Dunga → Nyalenda B, Kondele roundabout → Kondele. If the ward is unknown, ask.
3. If a name or phone appears, ask whether the person consented before saving it. Without a clear yes, leave the contact details out.
4. Check duplicates with `npm run -s campaign -- list cases ward=<ward>`. If one exists, propose a note on that case instead of a new one.
5. Confirm the batch in a table. After a yes, save with the CLI.
6. Report the new ids, the open-case counts from `stats`, and one next step.
