import "server-only";
import { randomBytes, randomUUID } from "crypto";
import { mkdir, readFile, rm, writeFile } from "fs/promises";
import sharp, { type Metadata } from "sharp";
import { dataPath, readJson, withLock, writeJson } from "@/lib/store";
import { listQueue } from "@/lib/outreach/store";
import { extensionFor, MAX_UPLOAD_BYTES, MAX_UPLOAD_MB, UPLOAD_TYPES, type MediaConsent, type MediaItem } from "@/lib/media/types";

const INDEX = "media.json";
const MAX_EDGE = 2048;
const THUMB_EDGE = 480;
const FORMATS: Record<string, (typeof UPLOAD_TYPES)[number]> = { jpeg: "image/jpeg", png: "image/png", webp: "image/webp" };

export const listMedia = () => readJson<MediaItem[]>(INDEX, []);
const saveMedia = (items: MediaItem[]) => writeJson(INDEX, items);
const mediaDir = () => dataPath("media");

export async function getMedia(id: string): Promise<MediaItem | undefined> {
  return (await listMedia()).find((item) => item.id === id);
}

export async function readMediaFile(item: MediaItem, variant: "full" | "thumb" = "full"): Promise<Buffer> {
  return readFile(dataPath("media", variant === "thumb" ? item.thumb : item.file));
}

export interface ConsentInput {
  identifiablePeople: boolean;
  childrenPresent: boolean;
  guardianConsent: boolean;
}

/** Consent is confirmed by a person at upload. No checkbox, no upload. Children need a guardian's consent too. */
export function checkConsent(input: ConsentInput): MediaConsent {
  if (input.identifiablePeople !== true) {
    throw new Error("Confirm that everyone who can be recognised in the photo agreed to appear in campaign posts.");
  }
  if (input.childrenPresent && input.guardianConsent !== true) {
    throw new Error("The photo shows children. Upload it only with a parent's or guardian's consent for each child.");
  }
  return { identifiablePeople: true, childrenPresent: input.childrenPresent, guardianConsent: input.childrenPresent ? true : false, confirmedAt: new Date().toISOString() };
}

/**
 * Decodes the upload, applies the camera rotation, scales it down and re-encodes it as JPEG.
 * Re-encoding without withMetadata() drops every EXIF, GPS, XMP and IPTC block, so no location or device data is kept.
 */
export async function cleanPhoto(input: Buffer): Promise<{ data: Buffer; thumb: Buffer; width: number; height: number }> {
  if (input.length > MAX_UPLOAD_BYTES) throw new Error(`The photo is larger than ${MAX_UPLOAD_MB} MB.`);
  let meta: Metadata;
  try {
    meta = await sharp(input, { limitInputPixels: 60_000_000 }).metadata();
  } catch {
    throw new Error("That file is not a JPG, PNG or WebP photo.");
  }
  if (!meta.format || !FORMATS[meta.format]) throw new Error("Only JPG, PNG and WebP photos can be uploaded.");
  const base = sharp(input, { limitInputPixels: 60_000_000 }).rotate().flatten({ background: "#ffffff" });
  const { data, info } = await base
    .clone()
    .resize({ width: MAX_EDGE, height: MAX_EDGE, fit: "inside", withoutEnlargement: true })
    .jpeg({ quality: 86, mozjpeg: true })
    .toBuffer({ resolveWithObject: true });
  const thumb = await base.clone().resize({ width: THUMB_EDGE, height: THUMB_EDGE, fit: "inside", withoutEnlargement: true }).jpeg({ quality: 78 }).toBuffer();
  return { data, thumb, width: info.width, height: info.height };
}

async function store(item: Omit<MediaItem, "id" | "file" | "thumb" | "publicToken" | "createdAt" | "bytes">, data: Buffer, thumb: Buffer): Promise<MediaItem> {
  const id = randomUUID();
  const full: MediaItem = {
    ...item,
    id,
    createdAt: new Date().toISOString(),
    file: `${id}.${extensionFor(item.mime)}`,
    thumb: `${id}.thumb.jpg`,
    bytes: data.length,
    publicToken: randomBytes(16).toString("hex"),
  };
  await mkdir(mediaDir(), { recursive: true });
  await writeFile(dataPath("media", full.file), data);
  await writeFile(dataPath("media", full.thumb), thumb);
  await withLock(async () => saveMedia([full, ...(await listMedia())]));
  return full;
}

export async function addPhoto(input: { data: Buffer; mime?: string; originalName?: string; consent: ConsentInput }): Promise<MediaItem> {
  if (input.mime && !(UPLOAD_TYPES as readonly string[]).includes(input.mime)) throw new Error("Only JPG, PNG and WebP photos can be uploaded.");
  const consent = checkConsent(input.consent);
  const clean = await cleanPhoto(input.data);
  return store(
    { kind: "photo", mime: "image/jpeg", width: clean.width, height: clean.height, originalName: input.originalName?.slice(0, 120), consent },
    clean.data,
    clean.thumb,
  );
}

export async function addGraphic(input: { png: Buffer; width: number; height: number; consent: MediaConsent; graphic: NonNullable<MediaItem["graphic"]> }): Promise<MediaItem> {
  const thumb = await sharp(input.png).resize({ width: THUMB_EDGE, height: THUMB_EDGE, fit: "inside" }).jpeg({ quality: 80 }).toBuffer();
  return store({ kind: "graphic", mime: "image/png", width: input.width, height: input.height, consent: input.consent, graphic: input.graphic }, input.png, thumb);
}

/** A file attached to a post that is waiting for, or already in, Buffer stays: the post needs it. */
export async function deleteMedia(id: string) {
  const posts = await listQueue();
  const user = posts.find((post) => post.mediaId === id && post.status !== "rejected");
  if (user) throw new Error(`This image is attached to “${user.title}”. Remove it from that post first.`);
  await withLock(async () => {
    const items = await listMedia();
    const item = items.find((entry) => entry.id === id);
    if (!item) throw new Error("Image not found.");
    await saveMedia(items.filter((entry) => entry.id !== id));
    await rm(dataPath("media", item.file), { force: true });
    await rm(dataPath("media", item.thumb), { force: true });
  });
}

/** Public base for image links Buffer can fetch, e.g. https://console.example.org. Only https counts. */
export function publicMediaBase(): string | null {
  const raw = process.env.PUBLIC_MEDIA_BASE_URL?.trim().replace(/\/+$/, "");
  if (!raw) return null;
  return /^https:\/\/[^/\s]+(\/[^\s]*)?$/i.test(raw) ? raw : null;
}

export function publicMediaUrl(item: MediaItem): string | null {
  const base = publicMediaBase();
  return base ? `${base}/media/${item.publicToken}.${extensionFor(item.mime)}` : null;
}

/** The public route serves a file only while it belongs to an approved or sent post. Library photos stay private. */
export async function findPublicMedia(fileName: string): Promise<MediaItem | null> {
  const match = /^([a-f0-9]{32})\.(jpg|png)$/.exec(fileName);
  if (!match) return null;
  const item = (await listMedia()).find((entry) => entry.publicToken === match[1] && extensionFor(entry.mime) === match[2]);
  if (!item) return null;
  const posts = await listQueue();
  return posts.some((post) => post.mediaId === item.id && (post.status === "approved" || post.status === "sent")) ? item : null;
}
