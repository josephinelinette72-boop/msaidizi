import type { PlaybookSection } from "@/lib/types";

export const PLAYBOOK: PlaybookSection[] = [
  {
    "title": "Facebook: getting the algorithm to carry the post",
    "points": [
      "Native video wins: 30–90s vertical clips (Reels) of the candidate on the ground in a ward outperform text and link posts. Subtitle every video — most people watch muted.",
      "Lead with a hook in the first line/2 seconds: a local place name, a problem people feel ('Maji Nyalenda?'), or a question.",
      "Ask for comments, not just likes: end with a question people can answer in one word or in their language. Early comments in the first 60 minutes push distribution.",
      "Put links in the first comment, not the post body — link posts are down-ranked.",
      "Post when Kisumu is on its phone: roughly 6:30–8:30am, 12:30–2pm and 7–10pm EAT. Sunday evening is strong. Check Page Insights after 2–3 weeks and trust your own data over this list.",
      "Mix languages: English for policy detail, Kiswahili for reach, Dholuo for warmth and identity, Sheng for youth. One language per post reads better than a mashup.",
      "Facebook Live town halls: announce 24h ahead, pin a comment with the topic, answer named people by name. Clip the best 60s into a Reel afterwards.",
      "Tag the location (ward, market, estate) and tag partners/leaders who agreed to be tagged — never tag people without consent.",
      "Photo albums of a real event (5–10 photos with faces, with permission) get shared by the people in them.",
      "Reply to comments within the first hour from the Page, including critical ones — calm, factual replies earn respect from onlookers.",
      "Paid boosts: political/electoral ads in Kenya require Meta's ad authorization and a 'Paid for by' disclaimer. Target by location (Kisumu Central radius) and age, not by ethnicity or sensitive traits."
    ]
  },
  {
    "title": "WhatsApp: spreading through groups without spamming",
    "points": [
      "Build a cascade: a core group of trusted ward coordinators → each relays to the groups they already admin (estate, chama, church youth, boda stage, market traders). Messages travel further from familiar admins than from the campaign.",
      "Make every message forward-ready: a short text (under ~80 words) + one image card or a 30–60s voice note. Voice notes in Dholuo or Kiswahili work very well for older audiences.",
      "Image cards: big readable text, the ward name, the date/venue, the candidate's face, and the slogan. Square 1080×1080.",
      "Use a WhatsApp Channel for one-way updates people opt into, and a Community to organise ward groups under one umbrella. Groups cap at 1,024 members.",
      "Broadcast lists only reach people who saved the campaign number — ask people to save it ('Save this number to get updates').",
      "Frequency: 1–2 campaign messages per group per day at most. Over-posting gets the campaign number reported and removed by admins.",
      "Only add people to groups who asked to be added. Unsolicited adds and bulk-messaging tools get numbers banned by WhatsApp.",
      "Ask admins for feedback: what questions are people asking in their group? Feed those into the next day's posts and into constituent cases.",
      "Rebut rumours fast: when a false claim circulates, send admins a short, calm, factual correction with a source within hours."
    ]
  },
  {
    "title": "Content that earns trust in Kisumu Central",
    "points": [
      "Show, don't promise: before/after photos of an issue followed up, a resolved constituent case (with the person's permission), receipts for bursaries.",
      "Ward-specific content beats constituency-wide slogans: 'Nyalenda B water plan' > 'Water for all'.",
      "Feature real residents speaking for themselves (with consent) — traders, boda riders, mama mbogas, students, fishermen at Dunga.",
      "Weekly rhythm idea: Mon – issue of the week; Wed – ward walk video; Fri – resolved case / 'Tumefanya'; Sun – Facebook Live Q&A.",
      "Contrast on policy and record, never on tribe, religion, or personal attacks."
    ]
  },
  {
    "title": "Rules the campaign must not break",
    "points": [
      "No hate speech or ethnic incitement (NCIC Act 2008; Penal Code). No content that stereotypes or targets any community.",
      "No false statements about opponents or results; cite a source for every factual claim about a rival.",
      "No voter bribery or 'facilitation' offers in posts (Election Offences Act 2016) — e.g. no 'come to the rally for lunch money'.",
      "No fake accounts, paid sock-puppets, or coordinated inauthentic behaviour — it violates Meta's policies and gets Pages taken down.",
      "Personal data (phone numbers, case details) is collected only with consent and kept private (Data Protection Act 2019). Never post a constituent's details publicly without written permission.",
      "Follow IEBC's Electoral Code of Conduct and campaign period dates; formal campaigning only opens when IEBC gazettes it.",
      "Don't use images of children without guardian consent, or national symbols/IEBC logos in ways that imply endorsement."
    ]
  }
];

export function playbookAsText(): string {
  return PLAYBOOK.map((section) => {
    const points = section.points.map((point) => `- ${point}`).join("\n");
    return `## ${section.title}\n${points}`;
  }).join("\n\n");
}
