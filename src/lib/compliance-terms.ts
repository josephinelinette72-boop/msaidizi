/** Team-editable bribery phrases. A match blocks approval and scheduling. */
export const BRIBERY_PHRASES = [
  "lunch money",
  "fare refund",
  "pesa ya chai",
  "pesa ya lunch",
  "chakula ya bure",
  "tutawalipa",
];

/**
 * Community, ethnic and religious terms the campaign team maintains.
 * This ships empty on purpose. The team knows the local terms; the agent does not write this list.
 * A term blocks a post only when it sits next to a word in HOSTILE_OR_TARGETING_WORDS.
 */
export const COMMUNITY_TERMS: string[] = [];

/** Hostile or targeting words. Used only together with COMMUNITY_TERMS. */
export const HOSTILE_OR_TARGETING_WORDS = [
  "hate",
  "attack",
  "drive out",
  "kick out",
  "not welcome",
  "go back",
  "enemy",
  "enemies",
  "incite",
  "incitement",
  "stereotype",
  "wipe out",
  "expel",
];
