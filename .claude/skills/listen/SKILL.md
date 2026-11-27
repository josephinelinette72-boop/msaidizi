---
name: listen
description: Listen for Kisumu Central themes and rumours from the last 7–14 days, with sources. Read only. Feeds rapid-response.
argument-hint: "[topic or ward]"
allowed-tools: "Read, Bash(npm run -s campaign:*), Bash(date:*), WebSearch"
---

Read `.claude/campaign-guide.md` and follow it. Topic or ward: $ARGUMENTS

Grok Build does not enforce allowed-tools. Search the web. Where the agent can listen on X, search X as well, read-only. Do not draft replies for unofficial accounts, do not suggest pile-ons, and do not collect private personal details.

1. Run `date`. Cover the last 7–14 days.
2. Report themes, rough volume, and representative public posts or articles with links.
3. Say that X is a small, unrepresentative slice of Kisumu, and weigh admin feedback from Facebook and WhatsApp more heavily when you have it. Read recent lessons with the CLI so you do not reheat a rumour already handled.
4. Separate what is claimed from what the sources support. Do not profile people by ethnicity, religion or other sensitive traits.
5. Point at `/rapid-response` for anything that needs an answer.
6. After a yes, you may save a lesson (`rumour_handled` or `admin_feedback`) through the CLI. Do not post or reply.
