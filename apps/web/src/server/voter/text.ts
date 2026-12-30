/** Text rules for the voter assistant. All plain code: no model is involved here. */

/**
 * Remove what could identify someone before text is stored or sent to a model:
 * links, emails, phone numbers and ID-like numbers (VIN, NIN, account). Names
 * can't be caught reliably, so the page also asks people to leave them out.
 */
export function scrub(text: string): string {
  return (
    text
      .replace(/\b(?:https?:\/\/|www\.)\S+/gi, "[link removed]")
      .replace(/[\w.+-]+@[\w-]+(?:\.[\w-]+)+/g, "[email removed]")
      // Mixed letters and digits first, or the digit rule would leave half a VIN behind.
      .replace(/\b(?=[A-Za-z]*\d)[A-Za-z0-9]{10,}\b/g, "[number removed]")
      .replace(/\+?\d(?:[\s().-]?\d){9,}/g, "[number removed]")
      .replace(/\s+/g, " ")
      .trim()
  );
}

/** Party acronyms and names. A small list: it decides when to stay silent, never what to say. */
const PARTIES =
  /\b(?:APC|PDP|NNPP|APGA|ADC|SDP|YPP|PRP|ZLP|AAC|ADP|LP|all progressives congress|peoples? democratic party|labou?r party)\b/i;

const PARTISAN = [
  /\bwho\b.{0,30}\b(?:i|we|you|nigerians)\b.{0,10}\bvote\s+(?:for|in)\b/i,
  /\bwho\b.{0,25}\b(?:win|winning|won)\b/i,
  /\b(?:best|better|worst|corrupt)\b.{0,15}\b(?:candidate|party|president|governor)\b/i,
  /\bwhich\b.{0,12}\b(?:candidate|party)\b/i,
];

/** Asks us to take a side, or names a party. Questions like this get a neutral refusal. */
export function isPartisan(text: string): boolean {
  return PARTIES.test(text) || PARTISAN.some((re) => re.test(text));
}

const STOP = new Set(
  (
    "a an the is are was were be been am i you he she it we they my your his her their our me him them us " +
    "of to in on at for and or but if so as by from with this that these those there here do does did doing " +
    "have has had having will would shall should may might must can could what which who whom whose when " +
    "why how please tell know hear heard say said about into up out inec election elections nigeria " +
    "nigerian use get go happen happens allowed true im ive"
  ).split(" "),
);

/** Words that flip a claim's meaning. */
const NEGATION: Record<string, string> = {
  not: "not",
  no: "not",
  never: "not",
  cannot: "not",
  cant: "not",
  dont: "not",
  doesnt: "not",
  wont: "not",
  isnt: "not",
  arent: "not",
};

const SAME: Record<string, string> = {
  telephone: "phone",
  mobile: "phone",
  photo: "picture",
  pic: "picture",
  snap: "picture",
  selfie: "picture",
  disabled: "disability",
  pwd: "disability",
  elderly: "old",
  aged: "old",
  booth: "cubicle",
  begin: "start",
  commence: "start",
  finish: "close",
  end: "close",
  spoiled: "spoil",
  spoilt: "spoil",
  fingerprint: "thumbprint",
  thumbprinting: "thumbprint",
  poll: "polling",
  station: "unit",
  votes: "vote",
  voting: "vote",
  voted: "vote",
  voter: "voter",
  voters: "voter",
};

function stem(word: string): string {
  const same = SAME[word];
  if (same) return same;
  let s = word;
  if (s.length > 5 && s.endsWith("ing")) s = s.slice(0, -3);
  else if (s.length > 4 && s.endsWith("ed")) s = s.slice(0, -2);
  else if (s.length > 3 && s.endsWith("s") && !s.endsWith("ss")) s = s.slice(0, -1);
  const alias = SAME[s];
  if (alias) return alias;
  return s.length > 4 && s.endsWith("e") ? s.slice(0, -1) : s;
}

function words(text: string): string[] {
  return (
    text
      .toLowerCase()
      .replace(/[’']/g, "")
      .match(/[\p{L}\p{M}]+|\d+(?:[:.]\d+)*/gu) ?? []
  );
}

/** Words that carry the topic, for finding a clause. */
export function topicTokens(text: string): string[] {
  return [...new Set(words(text).flatMap((w) => (STOP.has(w) || NEGATION[w] ? [] : [stem(w)])))];
}

const FILLER = new Set("a an the please pls that is are was were be".split(" "));

/**
 * The claim's identity: the same words in the same order, ignoring case,
 * punctuation and the plainest filler. Deliberately strict. A reviewed verdict
 * is reused only on an exact key, so "can" never inherits the verdict for
 * "can't", nor "opens at 2:30" the one for "closes at 2:30".
 */
export function claimKey(text: string): string {
  return words(text)
    .filter((w) => !FILLER.has(w))
    .join(" ");
}

/** 0 to 1: how many topic words two claims share. For "similar claim" hints only. */
export function similarity(a: string, b: string): number {
  const x = new Set(topicTokens(a));
  const y = new Set(topicTokens(b));
  if (x.size === 0 || y.size === 0) return 0;
  const shared = [...x].filter((t) => y.has(t)).length;
  return shared / (x.size + y.size - shared);
}

/** Numbers in a text, normalised so "8.30am" and "8:30" match. */
export function numbers(text: string): Set<string> {
  return new Set((text.match(/\d+(?:[:.]\d+)*/g) ?? []).map((n) => n.replace(/\./g, ":")));
}
