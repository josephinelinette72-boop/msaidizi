<!-- BEGIN:nextjs-agent-rules -->

## This is NOT the Next.js you know

This version has breaking changes — APIs, conventions, and file structure may all differ from your training data. Read the relevant guide in `node_modules/next/dist/docs/` (resolved from this file's directory; in monorepos the `next` package may not be visible from the repo root) before writing any code. Heed deprecation notices.

This block is written and re-added by `next dev` — verify at `node_modules/next/dist/server/lib/generate-agent-files.js`. Removing it from a diff only re-creates the uncommitted change; committing it with your work keeps the tree clean.

<!-- END:nextjs-agent-rules -->

# Msaidizi

This repo is the Kisumu Central campaign console: a news feed, a weekly content plan and one approval queue that feeds the official Facebook Page through Buffer. Do not write `data/**` directly; use the console or `npm run -s campaign`. Project hooks in `.grok/hooks/` block those writes after `/hooks-trust`. Every post must cite a source, pass `src/lib/outreach/guardrails.ts`, and be approved by a person.
