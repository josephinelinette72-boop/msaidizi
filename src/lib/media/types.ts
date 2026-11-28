/** Media library types. Safe to import from client components. */

export const MEDIA_KINDS = ["photo", "graphic"] as const;
export type MediaKind = (typeof MEDIA_KINDS)[number];

export const UPLOAD_TYPES = ["image/jpeg", "image/png", "image/webp"] as const;
export const MAX_UPLOAD_BYTES = 8 * 1024 * 1024;
export const MAX_UPLOAD_MB = MAX_UPLOAD_BYTES / (1024 * 1024);

export const GRAPHIC_TEMPLATES = ["photo-overlay", "photo-split", "solid"] as const;
export type GraphicTemplate = (typeof GRAPHIC_TEMPLATES)[number];
export const TEMPLATE_LABEL: Record<GraphicTemplate, string> = {
  "photo-overlay": "Photo with overlay",
  "photo-split": "Photo above, colour panel below",
  solid: "Solid colour",
};
export const templateNeedsPhoto = (template: GraphicTemplate) => template !== "solid";

export const GRAPHIC_SIZES = {
  square: { width: 1080, height: 1080, label: "Square 1080 × 1080" },
  portrait: { width: 1080, height: 1350, label: "Portrait 1080 × 1350" },
} as const;
export type GraphicSize = keyof typeof GRAPHIC_SIZES;

export interface MediaConsent {
  /** Everyone recognisable in the photo agreed to appear in campaign posts (or nobody is recognisable). */
  identifiablePeople: true;
  childrenPresent: boolean;
  /** Required when children are present: a parent or guardian agreed for each child. */
  guardianConsent: boolean;
  confirmedAt: string;
}

export interface MediaItem {
  id: string;
  kind: MediaKind;
  createdAt: string;
  /** File name inside data/media. Metadata (EXIF, GPS) is already stripped. */
  file: string;
  thumb: string;
  mime: "image/jpeg" | "image/png";
  width: number;
  height: number;
  bytes: number;
  originalName?: string;
  /** Random, unguessable name used in the public URL handed to Buffer. */
  publicToken: string;
  consent: MediaConsent;
  altText?: string;
  graphic?: { template: GraphicTemplate; size: GraphicSize; headline: string; photoId?: string };
}

export const extensionFor = (mime: MediaItem["mime"]) => (mime === "image/png" ? "png" : "jpg");
