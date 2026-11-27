---
name: plan-week
description: Write a 7-day Kisumu Central content and field plan from open cases, coverage and the weekly rhythm.
argument-hint: "[focus]"
allowed-tools: "Read, Bash(npm run -s campaign:*), Bash(date:*)"
---

Read `.claude/campaign-guide.md` and follow it. Focus: $ARGUMENTS

Grok Build does not enforce allowed-tools. Use only Read, the campaign CLI and `date`. Do not write under `data/`.

1. Run `date`. Read stats, events, posts, channels, lessons and the profile.
2. Prioritise wards with the most or oldest open cases, events in the next 7 days, weak network coverage, and top-performing content.
3. Write a 7-day plan on the Monday issue / Wednesday ward walk / Friday Tumefanya / Sunday Live rhythm. Each slot gets an EAT time, platform, ward, title, angle and recipient groups. For walks and Lives, say who attends and what to film.
4. Add network actions: wards without admins, and groups with no post for more than 7 days.
5. Add resolved cases worth showing. A post that names or shows a constituent needs their consent. Otherwise make it anonymous.
6. Offer to save the slots as `idea` posts with `scheduledFor`, then offer `/content-pack` for any slot. Wait for a yes before writing.
