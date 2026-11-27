---
name: case-followup
description: Sort open cases into unassigned, stale, and ready to show, then apply the updates the team confirms.
argument-hint: "[ward/category]"
allowed-tools: "Read, Bash(npm run -s campaign:*), Bash(date:*)"
---

Read `.claude/campaign-guide.md` and follow it. Filter: $ARGUMENTS

Grok Build does not enforce allowed-tools. Use only Read, the campaign CLI and `date`. Do not write under `data/` until the team confirms each update.

Sort the matching open cases into three lists:

- Unassigned: suggest an owner.
- Stale (open more than 14 days): suggest a concrete referral, such as the county water company, Kenya Power, the NG-CDF office, county roads, or the police.
- Ready to show: resolved cases that could become a Tumefanya post. A post that names or shows the constituent needs their consent. Otherwise make it anonymous.

Apply only the updates the user confirms. Draft a proof-of-work post if they ask, and run `check` before saving it.
