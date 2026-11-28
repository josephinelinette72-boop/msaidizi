import { connection } from "next/server";
import { fail } from "@/lib/outreach/http";
import { addPhoto, listMedia, publicMediaBase } from "@/lib/media/store";
import { MAX_UPLOAD_BYTES, MAX_UPLOAD_MB } from "@/lib/media/types";

export async function GET() {
  await connection();
  return Response.json({ items: await listMedia(), publicMedia: Boolean(publicMediaBase()) });
}

/** Multipart upload: file, consentPeople=yes, children=yes|no, guardianConsent=yes (when children=yes). */
export async function POST(request: Request) {
  await connection();
  try {
    const declared = Number(request.headers.get("content-length") ?? 0);
    if (declared > MAX_UPLOAD_BYTES + 64 * 1024) throw new Error(`The photo is larger than ${MAX_UPLOAD_MB} MB.`);
    const form = await request.formData().catch(() => null);
    const file = form?.get("file");
    if (!form || !(file instanceof File) || file.size === 0) throw new Error("Choose a photo to upload.");
    if (file.size > MAX_UPLOAD_BYTES) throw new Error(`The photo is larger than ${MAX_UPLOAD_MB} MB.`);
    const children = form.get("children");
    if (children !== "yes" && children !== "no") throw new Error("Say whether the photo shows children.");
    const item = await addPhoto({
      data: Buffer.from(await file.arrayBuffer()),
      mime: file.type || undefined,
      originalName: file.name,
      consent: { identifiablePeople: form.get("consentPeople") === "yes", childrenPresent: children === "yes", guardianConsent: form.get("guardianConsent") === "yes" },
    });
    return Response.json({ item });
  } catch (error) {
    return fail(error);
  }
}
