import "server-only";
import { randomUUID } from "crypto";
import { mkdir, readFile, rename, writeFile } from "fs/promises";
import path from "path";
import type {
  AuditEntry,
  CampaignProfile,
  Channel,
  CollectionMap,
  CollectionName,
  ConstituentCase,
  PendingProposal,
} from "@/lib/types";

const DATA_DIR = path.join(process.cwd(), "data");
const PROPOSAL_TTL_MS = 30 * 60 * 1000;

const SEED_PROFILE: CampaignProfile = {
  candidateName: "[Candidate Name]",
  party: "[Party]",
  slogan: "Kisumu Central Mbele Pamoja",
  pledges: [
    "Reliable clean water in every ward",
    "Jobs and skills for youth: digital hubs and jua kali support",
    "Fair, safe markets for traders (Kibuye, Jubilee, Kondele)",
    "Transparent NG-CDF bursaries, published online",
  ],
  tone: "Warm, hopeful, practical. Speaks like a neighbour, not a politician. Respectful to opponents.",
  verifiedFacts: [],
};

const SEED_CASES: ConstituentCase[] = [
  {
    id: "11111111-1111-4111-8111-111111111111",
    createdAt: "2026-11-25T08:00:00.000Z",
    ward: "Market Milimani",
    category: "Water & sanitation",
    summary: "(sample) Standing water outside the Kibuye market stalls after the rains.",
    consent: false,
    status: "new",
  },
  {
    id: "22222222-2222-4222-8222-222222222222",
    createdAt: "2026-11-01T08:00:00.000Z",
    ward: "Nyalenda B",
    category: "Roads & drainage",
    summary: "(sample) Drainage blocked on the road toward Dunga.",
    consent: true,
    contactName: "(sample) Resident",
    contactPhone: "0712000000",
    status: "in_progress",
    assignedTo: "Ward coordinator",
    notes: "Spoken to the county roads desk.",
  },
];

const SEED_CHANNELS: Channel[] = [
  {
    id: "33333333-3333-4333-8333-333333333333",
    platform: "whatsapp_group",
    name: "(sample) Market Milimani Traders",
    ward: "Market Milimani",
    audience: "traders",
    adminName: "(sample) Admin",
    adminPhone: "0700000001",
    members: 180,
    lastPostedAt: "2026-11-26T15:00:00.000Z",
  },
  {
    id: "44444444-4444-4444-8444-444444444444",
    platform: "facebook_page",
    name: "(sample) Kisumu Central Updates",
    ward: "Constituency-wide",
    audience: "general",
    adminName: "(sample) Page admin",
    adminPhone: "0700000002",
    members: 2400,
    lastPostedAt: "2026-11-01T15:00:00.000Z",
  },
];

function seedFor(name: CollectionName): CollectionMap[CollectionName][] {
  if (name === "cases") return SEED_CASES;
  if (name === "channels") return SEED_CHANNELS;
  return [];
}

async function writeJson(fileName: string, data: unknown) {
  await mkdir(DATA_DIR, { recursive: true });
  const file = path.join(DATA_DIR, fileName);
  const tmp = `${file}.${process.pid}.${randomUUID()}.tmp`;
  await writeFile(tmp, JSON.stringify(data, null, 2));
  await rename(tmp, file);
}

async function readJson<T>(fileName: string, fallback: T): Promise<T> {
  const file = path.join(DATA_DIR, fileName);
  try {
    const text = await readFile(file, "utf8");
    return JSON.parse(text) as T;
  } catch (error) {
    if ((error as NodeJS.ErrnoException).code === "ENOENT") {
      await writeJson(fileName, fallback);
      return fallback;
    }
    throw error;
  }
}

export async function list<K extends CollectionName>(name: K): Promise<CollectionMap[K][]> {
  const items = await readJson<CollectionMap[K][]>(`${name}.json`, seedFor(name) as CollectionMap[K][]);
  return items;
}

export async function get<K extends CollectionName>(name: K, id: string): Promise<CollectionMap[K] | null> {
  const items = await list(name);
  return items.find((item) => item.id === id) ?? null;
}

export async function create<K extends CollectionName>(
  name: K,
  input: Omit<CollectionMap[K], "id">,
): Promise<CollectionMap[K]> {
  const items = await list(name);
  const record = { ...input, id: randomUUID() } as CollectionMap[K];
  items.unshift(record);
  await writeJson(`${name}.json`, items);
  return record;
}

export async function update<K extends CollectionName>(
  name: K,
  id: string,
  patch: Partial<CollectionMap[K]>,
): Promise<CollectionMap[K]> {
  const items = await list(name);
  const index = items.findIndex((item) => item.id === id);
  if (index < 0) throw new Error("Record not found");
  const next = { ...items[index], ...patch, id } as CollectionMap[K];
  items[index] = next;
  await writeJson(`${name}.json`, items);
  return next;
}

export async function remove(name: CollectionName, id: string): Promise<void> {
  const items = await list(name);
  const next = items.filter((item) => item.id !== id);
  if (next.length === items.length) throw new Error("Record not found");
  await writeJson(`${name}.json`, next);
}

export async function getProfile(): Promise<CampaignProfile> {
  return readJson<CampaignProfile>("profile.json", SEED_PROFILE);
}

export async function saveProfile(profile: CampaignProfile): Promise<CampaignProfile> {
  await writeJson("profile.json", profile);
  return profile;
}

function fresh(proposal: PendingProposal, now: number) {
  return now - Date.parse(proposal.createdAt) <= PROPOSAL_TTL_MS;
}

async function writePending(items: PendingProposal[]) {
  await writeJson("pending.json", items);
}

export async function listPending(): Promise<PendingProposal[]> {
  const now = Date.now();
  const items = await readJson<PendingProposal[]>("pending.json", []);
  const kept = items.filter((item) => fresh(item, now));
  if (kept.length !== items.length) await writePending(kept);
  return kept;
}

export async function stageProposal(input: Omit<PendingProposal, "id" | "createdAt">): Promise<PendingProposal> {
  const items = await listPending();
  const proposal: PendingProposal = { ...input, id: randomUUID(), createdAt: new Date().toISOString() };
  items.unshift(proposal);
  await writePending(items);
  return proposal;
}

export async function getProposal(id: string): Promise<PendingProposal | null> {
  const items = await listPending();
  return items.find((item) => item.id === id) ?? null;
}

export async function removeProposal(id: string): Promise<void> {
  const items = await listPending();
  await writePending(items.filter((item) => item.id !== id));
}

export async function appendAudit(entry: AuditEntry): Promise<void> {
  const items = await readJson<AuditEntry[]>("audit.json", []);
  items.push(entry);
  await writeJson("audit.json", items);
}

export async function listAudit(): Promise<AuditEntry[]> {
  return readJson<AuditEntry[]>("audit.json", []);
}
