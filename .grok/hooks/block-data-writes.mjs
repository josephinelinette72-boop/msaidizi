#!/usr/bin/env node
import { readFileSync } from "node:fs";

const REASON =
  "Writes to data/** are blocked. Use npm run -s campaign so validation and consent checks run.";

function emit(decision, reason) {
  const payload = reason ? { decision, reason } : { decision };
  process.stdout.write(JSON.stringify(payload));
}

function strings(value, out = []) {
  if (typeof value === "string") out.push(value);
  else if (Array.isArray(value)) for (const item of value) strings(item, out);
  else if (value && typeof value === "object") for (const item of Object.values(value)) strings(item, out);
  return out;
}

function isDataPath(value) {
  const norm = value.replaceAll("\\", "/");
  return /(^|\/)data\//.test(norm) || /(^|[\s"'`=:])(\.\/)?data\//.test(norm);
}

function isCampaignCli(command) {
  return /\bnpm\s+run\s+(?:-s\s+)?campaign\b/.test(command);
}

function redirectsToData(command) {
  return /(?:>>?)\s*['"]?(?:\.\/)?data\//.test(command);
}

function bashWritesData(command) {
  if (isCampaignCli(command) && !redirectsToData(command)) return false;
  if (redirectsToData(command)) return true;
  if (/\btee\b/.test(command) && isDataPath(command)) return true;
  if (/\b(rm|mv|cp|touch|truncate|mkdir)\b/.test(command) && isDataPath(command)) return true;
  if (/\bsed\s+-i\b/.test(command) && isDataPath(command)) return true;
  if (/\b(open|writeFile|writeFileSync|unlink|rmSync|copyFile)\b/.test(command) && isDataPath(command)) {
    return true;
  }
  return false;
}

let event = {};
try {
  event = JSON.parse(readFileSync(0, "utf8") || "{}");
} catch {
  emit("allow");
  process.exit(0);
}

const tool = String(event.toolName || "");
const input = event.toolInput ?? {};
const fileTool = /search_replace|Write|Edit|MultiEdit|write_file|edit_file/i.test(tool);
const shellTool = /bash|run_terminal_command|shell/i.test(tool);

if (fileTool && strings(input).some(isDataPath)) {
  emit("deny", REASON);
  process.exit(0);
}

if (shellTool) {
  const command = typeof input.command === "string" ? input.command : strings(input).join("\n");
  if (bashWritesData(command)) {
    emit("deny", REASON);
    process.exit(0);
  }
}

emit("allow");
