import "server-only";
import { randomUUID } from "crypto";
import { mkdir, readFile, rename, writeFile } from "fs/promises";
import path from "path";
import type { CampaignProfile, ConsoleSettings } from "@/lib/types";

// Runtime folder, not a build input: the ignore hints stop Turbopack tracing the whole project into the server bundle.
const DATA_DIR = process.env.CAMPAIGN_DATA_DIR || path.join(/*turbopackIgnore: true*/ process.cwd(), "data");

// No seed or sample data: everything starts empty and fills only from real input.
const EMPTY_PROFILE: CampaignProfile = {
  candidateName: "",
  party: "",
  slogan: "",
  pledges: [],
  tone: "",
  verifiedFacts: [],
};

// Neutral defaults for the branded graphics. No party colours; the team can change them in Settings.
export const DEFAULT_SETTINGS: ConsoleSettings = {
  bufferChannelId: "",
  postingMode: "draft",
  morningTime: "08:00",
  eveningTime: "18:00",
  brandBackground: "#123B4A",
  brandAccent: "#F2B544",
  brandText: "#FFFFFF",
};

/** Absolute path inside the data folder (for binary files such as media). */
export function dataPath(...parts: string[]) {
  return path.join(/*turbopackIgnore: true*/ DATA_DIR, ...parts);
}

export async function writeJson(fileName: string, data: unknown) {
  await mkdir(DATA_DIR, { recursive: true });
  const file = path.join(/*turbopackIgnore: true*/ DATA_DIR, fileName);
  const tmp = `${file}.${process.pid}.${randomUUID()}.tmp`;
  await writeFile(tmp, JSON.stringify(data, null, 2));
  await rename(tmp, file);
}

export async function readJson<T>(fileName: string, fallback: T): Promise<T> {
  const file = path.join(/*turbopackIgnore: true*/ DATA_DIR, fileName);
  try {
    return JSON.parse(await readFile(file, "utf8")) as T;
  } catch (error) {
    if ((error as NodeJS.ErrnoException).code === "ENOENT") return fallback;
    throw error;
  }
}

// Single-process mutex so a read-modify-write from the console and one from n8n cannot interleave.
let chain: Promise<unknown> = Promise.resolve();
export function withLock<T>(fn: () => Promise<T>): Promise<T> {
  const run = chain.then(fn, fn);
  chain = run.catch(() => undefined);
  return run;
}

export const getProfile = () => readJson<CampaignProfile>("profile.json", EMPTY_PROFILE);

export async function saveProfile(profile: CampaignProfile): Promise<CampaignProfile> {
  await writeJson("profile.json", profile);
  return profile;
}

/** Reads settings.json, including the older single `postTime` field (used as the evening time). */
export function normalizeSettings(stored: Partial<ConsoleSettings> & { postTime?: string } = {}): ConsoleSettings {
  return {
    bufferChannelId: stored.bufferChannelId ?? DEFAULT_SETTINGS.bufferChannelId,
    postingMode: stored.postingMode ?? DEFAULT_SETTINGS.postingMode,
    morningTime: stored.morningTime ?? DEFAULT_SETTINGS.morningTime,
    eveningTime: stored.eveningTime ?? stored.postTime ?? DEFAULT_SETTINGS.eveningTime,
    brandBackground: stored.brandBackground ?? DEFAULT_SETTINGS.brandBackground,
    brandAccent: stored.brandAccent ?? DEFAULT_SETTINGS.brandAccent,
    brandText: stored.brandText ?? DEFAULT_SETTINGS.brandText,
  };
}

export async function getSettings(): Promise<ConsoleSettings> {
  return normalizeSettings(await readJson<Partial<ConsoleSettings> & { postTime?: string }>("settings.json", {}));
}

export async function saveSettings(patch: Partial<ConsoleSettings>): Promise<ConsoleSettings> {
  return withLock(async () => {
    const next = { ...(await getSettings()), ...patch };
    if (next.morningTime >= next.eveningTime) throw new Error("The morning post time must be earlier than the evening post time.");
    await writeJson("settings.json", next);
    return next;
  });
}
