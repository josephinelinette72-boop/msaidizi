import "server-only";
/* eslint-disable @next/next/no-img-element -- satori renders plain <img>, not next/image */
import { readFile } from "fs/promises";
import path from "path";
import { ImageResponse } from "next/og";
import sharp from "sharp";
import { GRAPHIC_SIZES, templateNeedsPhoto, type GraphicSize, type GraphicTemplate } from "@/lib/media/types";

export interface GraphicInput {
  template: GraphicTemplate;
  size: GraphicSize;
  headline: string;
  candidateName: string;
  alias?: string | null;
  /** Cleaned JPEG from the library. Required for the photo templates. */
  photo?: Buffer;
  colors: { background: string; accent: string; text: string };
}

// Registered under its own family name so the Geist that next/og bundles by default is never mixed in.
// The fonts ship with the repo (SIL Open Font License, see src/assets/fonts/README.md), so rendering works offline.
const FONT_DIR = path.join(/*turbopackIgnore: true*/ process.cwd(), "src", "assets", "fonts");
let fonts: Promise<{ regular: Buffer; bold: Buffer }> | null = null;
function loadFonts() {
  fonts ??= Promise.all([readFile(path.join(FONT_DIR, "Geist-400.ttf")), readFile(path.join(FONT_DIR, "Geist-700.ttf"))]).then(([regular, bold]) => ({ regular, bold }));
  return fonts;
}

function rgba(hex: string, alpha: number) {
  const value = Number.parseInt(hex.slice(1), 16);
  return `rgba(${(value >> 16) & 255}, ${(value >> 8) & 255}, ${value & 255}, ${alpha})`;
}

function headlineSize(text: string, scale = 1) {
  const n = text.length;
  return Math.round((n <= 40 ? 86 : n <= 70 ? 72 : n <= 100 ? 60 : 52) * scale);
}

export function footerLine(candidateName: string) {
  return `Campaign team of ${candidateName}`;
}

function Headline({ text, size, color, lineHeight }: { text: string; size: number; color: string; lineHeight: number }) {
  return <div style={{ display: "flex", fontSize: size, fontWeight: 700, color, lineHeight, letterSpacing: Math.round(-size * 0.015) }}>{text}</div>;
}

function NameBlock({ input, size = 40 }: { input: GraphicInput; size?: number }) {
  return (
    <div style={{ display: "flex", flexDirection: "column" }}>
      <div style={{ fontSize: size, fontWeight: 700, color: input.colors.text }}>{input.candidateName}</div>
      {input.alias ? <div style={{ fontSize: Math.round(size * 0.72), fontWeight: 400, color: input.colors.accent, marginTop: 6 }}>{`“${input.alias}”`}</div> : null}
    </div>
  );
}

function Footer({ input }: { input: GraphicInput }) {
  return <div style={{ fontSize: 24, fontWeight: 400, color: rgba(input.colors.text, 0.78), marginTop: 28 }}>{footerLine(input.candidateName)}</div>;
}

function AccentBar({ input }: { input: GraphicInput }) {
  return <div style={{ width: 96, height: 10, borderRadius: 5, backgroundColor: input.colors.accent, marginBottom: 32 }} />;
}

function layout(input: GraphicInput, photo: string | null, width: number, height: number) {
  const { colors } = input;
  if (input.template === "photo-overlay") {
    return (
      <div style={{ display: "flex", width, height, position: "relative", backgroundColor: colors.background, fontFamily: "CampaignSans" }}>
        {photo ? <img src={photo} alt="" width={width} height={height} style={{ position: "absolute", top: 0, left: 0, width, height, objectFit: "cover" }} /> : null}
        <div
          style={{
            position: "absolute",
            top: 0,
            left: 0,
            width,
            height,
            backgroundImage: `linear-gradient(180deg, ${rgba(colors.background, 0)} 25%, ${rgba(colors.background, 0.7)} 55%, ${rgba(colors.background, 0.96)} 100%)`,
          }}
        />
        <div style={{ position: "absolute", left: 72, right: 72, bottom: 64, display: "flex", flexDirection: "column" }}>
          <AccentBar input={input} />
          <Headline text={input.headline} size={headlineSize(input.headline)} color={colors.text} lineHeight={1.08} />
          <div style={{ display: "flex", marginTop: 40 }}>
            <NameBlock input={input} />
          </div>
          <Footer input={input} />
        </div>
      </div>
    );
  }
  if (input.template === "photo-split") {
    const photoHeight = Math.round(height * 0.55);
    return (
      <div style={{ display: "flex", flexDirection: "column", width, height, backgroundColor: colors.background, fontFamily: "CampaignSans" }}>
        <div style={{ display: "flex", width, height: photoHeight, position: "relative" }}>
          {photo ? <img src={photo} alt="" width={width} height={photoHeight} style={{ width, height: photoHeight, objectFit: "cover" }} /> : null}
          <div style={{ position: "absolute", left: 0, bottom: 0, width, height: 12, backgroundColor: colors.accent }} />
        </div>
        <div style={{ display: "flex", flexDirection: "column", justifyContent: "space-between", flexGrow: 1, padding: "48px 72px 56px" }}>
          <Headline text={input.headline} size={headlineSize(input.headline, 0.82)} color={colors.text} lineHeight={1.1} />
          <div style={{ display: "flex", flexDirection: "column" }}>
            <NameBlock input={input} size={36} />
            <Footer input={input} />
          </div>
        </div>
      </div>
    );
  }
  return (
    <div style={{ display: "flex", width, height, position: "relative", backgroundColor: colors.background, fontFamily: "CampaignSans" }}>
      <div style={{ position: "absolute", right: -220, top: -220, width: 620, height: 620, borderRadius: 310, backgroundColor: rgba(colors.accent, 0.16) }} />
      <div style={{ position: "absolute", left: -160, bottom: -260, width: 520, height: 520, borderRadius: 260, backgroundColor: rgba(colors.text, 0.06) }} />
      <div style={{ display: "flex", flexDirection: "column", justifyContent: "space-between", width, height, padding: "88px 80px 72px" }}>
        <NameBlock input={input} size={42} />
        <div style={{ display: "flex", flexDirection: "column" }}>
          <AccentBar input={input} />
          <Headline text={input.headline} size={headlineSize(input.headline, 1.08)} color={colors.text} lineHeight={1.06} />
        </div>
        <Footer input={input} />
      </div>
    </div>
  );
}

/** Renders a branded card to PNG on the server. Text only from the campaign: name, alias, the post headline and the footer. */
export async function renderGraphic(input: GraphicInput): Promise<{ png: Buffer; width: number; height: number }> {
  const { width, height } = GRAPHIC_SIZES[input.size];
  if (templateNeedsPhoto(input.template) && !input.photo) throw new Error("Pick a photo for this template, or use the solid colour template.");
  if (!input.candidateName) throw new Error("Import the candidate profile in Settings first.");
  const headline = input.headline.trim().replace(/\s+/g, " ");
  if (!headline) throw new Error("Add a headline for the graphic.");
  let photo: string | null = null;
  if (input.photo && templateNeedsPhoto(input.template)) {
    const scaled = await sharp(input.photo).resize({ width, height: input.template === "photo-split" ? Math.round(height * 0.55) : height, fit: "cover", position: "attention" }).jpeg({ quality: 88 }).toBuffer();
    photo = `data:image/jpeg;base64,${scaled.toString("base64")}`;
  }
  const { regular, bold } = await loadFonts();
  const response = new ImageResponse(layout({ ...input, headline }, photo, width, height), {
    width,
    height,
    fonts: [
      { name: "CampaignSans", data: regular, weight: 400, style: "normal" },
      { name: "CampaignSans", data: bold, weight: 700, style: "normal" },
    ],
  });
  const png = Buffer.from(await response.arrayBuffer());
  return { png, width, height };
}
