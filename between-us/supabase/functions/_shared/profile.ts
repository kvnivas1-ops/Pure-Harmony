// Between Us — partner profile questions and matching.
// Shared by between-us-profile and between-us-chat (deployed alongside each as ./profile.ts).
// To change questions: edit QUESTIONS, bump QUESTION_VERSION, redeploy both functions.

export const QUESTION_VERSION = "v1";

type Opt = { v: string; l: string; flex?: boolean };
export type Question = {
  id: string;
  section: string;
  type: "single" | "multi" | "scale" | "text";
  prompt: string;
  help?: string;
  options?: Opt[];
  max?: number;                       // multi
  ends?: [string, string];            // scale 1–5 labels
  match?: "same" | "overlap" | "scale" | "ordinal" | "pair" | "peeves" | "none";
  pairWith?: string;                  // for "pair": compare my answer to partner's answer on this question
  label?: string;                     // short name used in the match view
  critical?: boolean;                 // differences surface first
  optional?: boolean;
};

export const SECTIONS = [
  { id: "us", title: "You & us", intro: "A little context about your relationship." },
  { id: "enjoy", title: "What you enjoy", intro: "The things that light you up, and the ones that grate." },
  { id: "romance", title: "Romance", intro: "How you like to give and receive love." },
  { id: "relax", title: "Relaxing", intro: "How you unwind and recharge." },
  { id: "life", title: "Your ideal life", intro: "Where you'd like life to go." },
  { id: "career", title: "Work & career", intro: "How work fits into your life." },
  { id: "conflict", title: "When you disagree", intro: "Everyone argues. What matters is how." },
  { id: "words", title: "In your own words", intro: "Private: only you, the AI and Ashwini see this. Your partner never does." },
];

const LOVE: Opt[] = [
  { v: "time", l: "Quality time together" },
  { v: "words", l: "Kind, appreciative words" },
  { v: "touch", l: "Physical affection" },
  { v: "gifts", l: "Thoughtful gifts & surprises" },
  { v: "service", l: "Help with everyday things" },
];

// A pet peeve clashes with something the other person loves doing.
const PEEVE_CLASHES: Record<string, string[]> = {
  crowds: ["friends"], routine: ["home"], overspend: ["shopping"],
};

export const QUESTIONS: Question[] = [
  // You & us (context only)
  { id: "together_for", section: "us", type: "single", prompt: "How long have you been together?", match: "none",
    options: [{ v: "lt1", l: "Less than a year" }, { v: "1to3", l: "1–3 years" }, { v: "3to7", l: "3–7 years" }, { v: "7plus", l: "7+ years" }] },
  { id: "stage", section: "us", type: "single", prompt: "Where are you as a couple?", match: "none",
    options: [{ v: "dating", l: "Dating" }, { v: "engaged", l: "Engaged" }, { v: "married", l: "Married" }, { v: "other", l: "It's complicated" }] },
  { id: "living", section: "us", type: "single", prompt: "How do you live right now?", match: "none",
    options: [{ v: "together", l: "Together, just us" }, { v: "joint", l: "Together, with family" }, { v: "apart", l: "Apart, same city" }, { v: "ld", l: "Long distance" }] },
  { id: "kids_now", section: "us", type: "single", prompt: "Children?", match: "none",
    options: [{ v: "none", l: "None yet" }, { v: "have", l: "We have children" }, { v: "expecting", l: "Expecting" }] },

  // Enjoy
  { id: "likes", section: "enjoy", type: "multi", max: 5, prompt: "What do you love doing?", help: "Pick up to 5.", match: "overlap", label: "Things you love",
    options: [{ v: "travel", l: "Travel" }, { v: "movies", l: "Movies & shows" }, { v: "music", l: "Music" }, { v: "food", l: "Cooking & food" },
      { v: "fitness", l: "Fitness & sport" }, { v: "reading", l: "Reading" }, { v: "gaming", l: "Gaming" }, { v: "friends", l: "Going out with friends" },
      { v: "nature", l: "Nature & outdoors" }, { v: "spiritual", l: "Spirituality & faith" }, { v: "art", l: "Art & creating" }, { v: "learning", l: "Learning new things" },
      { v: "shopping", l: "Shopping" }, { v: "home", l: "Making a cosy home" }] },
  { id: "dislikes", section: "enjoy", type: "multi", max: 4, prompt: "What gets on your nerves?", help: "Pick up to 4.", match: "peeves", label: "Pet peeves",
    options: [{ v: "crowds", l: "Crowds & loud parties" }, { v: "mess", l: "Mess & clutter" }, { v: "late", l: "Lateness" }, { v: "phones", l: "Phones at meals" },
      { v: "lastminute", l: "Last-minute plans" }, { v: "routine", l: "Too much routine" }, { v: "rushed", l: "Being rushed" }, { v: "interrupt", l: "Being interrupted" },
      { v: "silent", l: "Silent treatment" }, { v: "overspend", l: "Overspending" }] },

  // Romance
  { id: "feel_loved", section: "romance", type: "single", prompt: "You feel most loved when your partner gives you…", match: "pair", pairWith: "show_love", label: "How you feel loved", options: LOVE },
  { id: "show_love", section: "romance", type: "single", prompt: "You most naturally show love through…", match: "pair", pairWith: "feel_loved", label: "How you show love", options: LOVE },
  { id: "ideal_date", section: "romance", type: "single", prompt: "Your idea of a perfect date", match: "same", label: "Perfect date",
    options: [{ v: "in", l: "A cosy night in" }, { v: "dinner", l: "Dinner out" }, { v: "adventure", l: "Something new & adventurous" }, { v: "trip", l: "A trip away" }, { v: "friends", l: "Out with friends" }] },
  { id: "affection", section: "romance", type: "scale", prompt: "How much everyday physical affection do you like?", ends: ["A little", "Lots"], match: "scale", label: "Everyday affection" },

  // Relax
  { id: "recharge", section: "relax", type: "single", prompt: "After a hard week, you recharge best with…", match: "same", label: "How you recharge",
    options: [{ v: "alone", l: "Time on my own" }, { v: "together", l: "Time with my partner" }, { v: "friends", l: "Friends" }, { v: "family", l: "Family" }, { v: "active", l: "Getting active" }] },
  { id: "weekend", section: "relax", type: "single", prompt: "Your ideal weekend", match: "same", label: "Ideal weekend",
    options: [{ v: "home", l: "Slow, at home" }, { v: "out", l: "Out and about" }, { v: "social", l: "Plans with friends" }, { v: "family", l: "Family time" }, { v: "outdoors", l: "Outdoors" }, { v: "mix", l: "A bit of everything", flex: true }] },
  { id: "social", section: "relax", type: "scale", prompt: "Homebody or social butterfly?", ends: ["Homebody", "Social butterfly"], match: "scale", label: "Social energy" },

  // Life
  { id: "where", section: "life", type: "single", prompt: "Where would you ideally build your life?", match: "same", label: "Where to live",
    options: [{ v: "city", l: "A big city" }, { v: "town", l: "Smaller town or near nature" }, { v: "abroad", l: "Abroad" }, { v: "near_family", l: "Close to our families" }, { v: "open", l: "Open to anything", flex: true }] },
  { id: "family_setup", section: "life", type: "single", prompt: "Ideal home set-up", match: "same", label: "Home set-up", critical: true,
    options: [{ v: "nuclear", l: "Just us (and our kids)" }, { v: "joint", l: "Joint family" }, { v: "near", l: "Near parents, separate home" }, { v: "open", l: "Open / not sure", flex: true }] },
  { id: "kids_future", section: "life", type: "single", prompt: "Children in the future?", match: "same", label: "Children", critical: true,
    options: [{ v: "yes", l: "Yes" }, { v: "no", l: "No" }, { v: "unsure", l: "Not sure yet", flex: true }, { v: "done", l: "We're done / have them" }] },
  { id: "money_style", section: "life", type: "single", prompt: "With money, you're more of a…", match: "ordinal", label: "Money style",
    options: [{ v: "saver", l: "Saver" }, { v: "balanced", l: "Somewhere in between" }, { v: "spender", l: "Spender" }] },
  { id: "money_sharing", section: "life", type: "single", prompt: "How should a couple handle money?", match: "same", label: "Sharing money", critical: true,
    options: [{ v: "joint", l: "All joint" }, { v: "separate", l: "All separate" }, { v: "mix", l: "Shared for the home, own money too" }, { v: "open", l: "Haven't decided", flex: true }] },

  // Career
  { id: "career_focus", section: "career", type: "scale", prompt: "How central is your career right now?", ends: ["Life comes first", "Career comes first"], match: "scale", label: "Career focus" },
  { id: "work_clash", section: "career", type: "single", prompt: "When work and home clash, usually…", match: "same", label: "When work and home clash",
    options: [{ v: "work", l: "Work wins" }, { v: "home", l: "Home wins" }, { v: "depends", l: "It depends", flex: true }] },
  { id: "careers", section: "career", type: "single", prompt: "In your home, careers should be…", match: "same", label: "Whose career leads", critical: true,
    options: [{ v: "equal", l: "Equally important" }, { v: "mine", l: "Mine leads" }, { v: "theirs", l: "My partner's leads" }, { v: "turns", l: "We take turns", flex: true }, { v: "open", l: "Haven't thought about it", flex: true }] },

  // Conflict
  { id: "conflict_style", section: "conflict", type: "single", prompt: "In a disagreement, you tend to…", match: "same", label: "How you handle conflict", critical: true,
    options: [{ v: "now", l: "Want to talk it out right away" }, { v: "space", l: "Need space, then talk" }, { v: "avoid", l: "Avoid it and hope it passes" }, { v: "heated", l: "Get heated, then cool down" }] },
  { id: "repair", section: "conflict", type: "single", prompt: "After an argument, what helps most?", match: "same", label: "What helps after an argument",
    options: [{ v: "sorry", l: "A sincere apology" }, { v: "reassure", l: "Reassurance we're okay" }, { v: "fix", l: "A practical fix" }, { v: "space", l: "Some space" }, { v: "hug", l: "A hug" }] },
  { id: "work_on", section: "conflict", type: "multi", max: 3, prompt: "What would you like help with?", help: "Pick up to 3.", match: "overlap", label: "What you want to work on",
    options: [{ v: "communication", l: "Communication" }, { v: "trust", l: "Trust" }, { v: "intimacy", l: "Intimacy & closeness" }, { v: "money", l: "Money" },
      { v: "family", l: "In-laws & family" }, { v: "chores", l: "Chores & fairness" }, { v: "parenting", l: "Parenting" }, { v: "time", l: "Time together" },
      { v: "stress", l: "Work stress" }, { v: "decisions", l: "A big decision" }] },

  // Words (private)
  { id: "hope", section: "words", type: "text", prompt: "What do you most want from this relationship?", optional: true, match: "none" },
  { id: "notes", section: "words", type: "text", prompt: "Anything you'd like the AI and Ashwini to know?", optional: true, match: "none" },
];

const byId = Object.fromEntries(QUESTIONS.map((q) => [q.id, q]));
const optLabel = (q: Question, v: string) => q.options?.find((o) => o.v === v)?.l ?? v;
const isFlex = (q: Question, v: string) => !!q.options?.find((o) => o.v === v)?.flex;

/** Validate and split raw answers into shareable answers and private text. */
export function cleanAnswers(raw: Record<string, unknown>) {
  const answers: Record<string, unknown> = {};
  const priv: Record<string, string> = {};
  const missing: string[] = [];
  for (const q of QUESTIONS) {
    const a = raw?.[q.id];
    if (q.type === "text") {
      const t = typeof a === "string" ? a.trim().slice(0, 1500) : "";
      if (t) priv[q.id] = t;
      continue;
    }
    if (q.type === "scale") {
      const n = Number(a);
      if (Number.isInteger(n) && n >= 1 && n <= 5) answers[q.id] = n; else if (!q.optional) missing.push(q.id);
      continue;
    }
    const valid = new Set(q.options!.map((o) => o.v));
    if (q.type === "single") {
      if (typeof a === "string" && valid.has(a)) answers[q.id] = a; else if (!q.optional) missing.push(q.id);
      continue;
    }
    const arr = Array.isArray(a) ? [...new Set(a.filter((x) => typeof x === "string" && valid.has(x)))].slice(0, q.max ?? 99) : [];
    if (arr.length) answers[q.id] = arr; else if (!q.optional) missing.push(q.id);
  }
  return { answers, priv, missing };
}

/** Human-readable version of someone's answers (labels, not codes). */
export function describe(answers: Record<string, any>) {
  const out: Record<string, string> = {};
  for (const q of QUESTIONS) {
    const a = answers?.[q.id];
    if (a == null || q.type === "text") continue;
    if (q.type === "scale") out[q.id] = `${a}/5 (1 = ${q.ends![0]}, 5 = ${q.ends![1]})`;
    else if (Array.isArray(a)) out[q.id] = a.map((v) => optLabel(q, v)).join(", ");
    else out[q.id] = optLabel(q, a);
  }
  return out;
}

export type MatchItem = {
  id: string; label: string; section: string; score: number;
  status: "aligned" | "close" | "different"; critical: boolean; summary: string;
  mine: string; theirs: string;
};

/** Compare two people's answers. `me`/`them` are display names used in summaries. */
export function matchProfiles(a: Record<string, any>, b: Record<string, any>, me: string, them: string) {
  const items: MatchItem[] = [];
  const show = (q: Question, v: any) => q.type === "scale" ? `${v}/5` : Array.isArray(v) ? v.map((x) => optLabel(q, x)).join(", ") : optLabel(q, v);
  for (const q of QUESTIONS) {
    if (!q.match || q.match === "none") continue;
    if (q.id === "show_love") continue; // scored together with feel_loved
    const x = a?.[q.id], y = b?.[q.id];
    if (x == null || y == null) continue;
    let score = 0, summary = "", label = q.label ?? q.prompt, mine = show(q, x), theirs = show(q, y);

    if (q.match === "same") {
      score = x === y ? 1 : (isFlex(q, x) || isFlex(q, y)) ? 0.6 : 0;
      summary = x === y ? `You both chose “${optLabel(q, x)}”` : `${me}: “${optLabel(q, x)}” · ${them}: “${optLabel(q, y)}”`;
    } else if (q.match === "scale" || q.match === "ordinal") {
      const max = q.match === "scale" ? 4 : (q.options!.length - 1);
      const xi = q.match === "scale" ? x : q.options!.findIndex((o) => o.v === x);
      const yi = q.match === "scale" ? y : q.options!.findIndex((o) => o.v === y);
      score = 1 - Math.abs(xi - yi) / max;
      summary = score >= 0.75 ? `You're in a similar place (${mine} and ${theirs})` : `${me}: ${mine} · ${them}: ${theirs}`;
    } else if (q.match === "overlap") {
      const common = x.filter((v: string) => y.includes(v));
      score = common.length >= 2 ? 1 : common.length === 1 ? 0.6 : 0.2;
      summary = common.length ? `In common: ${common.map((v: string) => optLabel(q, v)).join(", ")}` : "No overlap yet, which is something to explore together";
    } else if (q.match === "peeves") {
      const likes = byId.likes;
      const clashes: string[] = [];
      for (const [peeves, loves, who, other] of [[x, b?.likes ?? [], me, them], [y, a?.likes ?? [], them, me]] as [string[], string[], string, string][])
        for (const p of peeves) for (const l of PEEVE_CLASHES[p] ?? []) if (loves.includes(l))
          clashes.push(`${who} dislikes ${optLabel(q, p).toLowerCase()} while ${other} loves ${optLabel(likes, l).toLowerCase()}`);
      const shared = x.filter((v: string) => y.includes(v));
      score = clashes.length ? Math.max(0.2, 1 - 0.4 * clashes.length) : 1;
      summary = clashes.length ? clashes.join("; ")
        : shared.length ? `You share pet peeves: ${shared.map((v: string) => optLabel(q, v).toLowerCase()).join(", ")}` : "None of your pet peeves clash with what the other enjoys";
    } else if (q.match === "pair") {
      // Does each person's way of showing love land with the other?
      const aShow = a.show_love, bShow = b.show_love, aFeel = a.feel_loved, bFeel = b.feel_loved;
      if (!aShow || !bShow || !aFeel || !bFeel) continue; // profiles can be partly answered
      const lov = byId.feel_loved;
      const hitA = bShow === aFeel, hitB = aShow === bFeel;
      score = ((hitA ? 1 : 0) + (hitB ? 1 : 0)) / 2;
      label = "Love that lands";
      mine = `Feels loved by ${optLabel(lov, aFeel).toLowerCase()}; shows it through ${optLabel(lov, aShow).toLowerCase()}`;
      theirs = `Feels loved by ${optLabel(lov, bFeel).toLowerCase()}; shows it through ${optLabel(lov, bShow).toLowerCase()}`;
      summary = hitA && hitB ? "The way each of you shows love is exactly how the other likes to receive it"
        : !hitA && !hitB ? `${me} most feels loved through ${optLabel(lov, aFeel).toLowerCase()} and ${them} through ${optLabel(lov, bFeel).toLowerCase()}, but you each tend to show love differently. Small, deliberate changes go a long way here`
        : hitA ? `${them}'s way of showing love lands well with ${me}; ${them} would feel more loved through ${optLabel(lov, bFeel).toLowerCase()}`
        : `${me}'s way of showing love lands well with ${them}; ${me} would feel more loved through ${optLabel(lov, aFeel).toLowerCase()}`;
    }
    const status = score >= 0.75 ? "aligned" : score >= 0.45 ? "close" : "different";
    items.push({ id: q.id, label, section: q.section, score: Math.round(score * 100) / 100, status, critical: !!q.critical, summary, mine, theirs });
  }
  const sections = SECTIONS.filter((s) => items.some((i) => i.section === s.id)).map((s) => {
    const its = items.filter((i) => i.section === s.id);
    return { id: s.id, title: s.title, score: Math.round((its.reduce((t, i) => t + i.score, 0) / its.length) * 100) };
  });
  const weight = (i: MatchItem) => (i.critical ? 2 : 1);
  const overall = Math.round((items.reduce((t, i) => t + i.score * weight(i), 0) / Math.max(1, items.reduce((t, i) => t + weight(i), 0))) * 100);
  const strengths = items.filter((i) => i.status === "aligned").sort((p, q) => q.score - p.score || (q.critical ? 1 : 0) - (p.critical ? 1 : 0));
  const talk = items.filter((i) => i.status !== "aligned").sort((p, q) => (q.critical ? 1 : 0) - (p.critical ? 1 : 0) || p.score - q.score);
  return { overall, sections, items, strengths, talk_about: talk };
}

/** Compact text for the AI prompt. The match is only included once there's enough in both profiles to compare fairly. */
export function profileContext(opts: {
  meName: string; mine: Record<string, any> | null; myPrivate: Record<string, string> | null;
  partnerName?: string; theirs?: Record<string, any> | null; theirPrivate?: Record<string, string> | null;
}) {
  const fmt = (ans: Record<string, any>) => Object.entries(describe(ans)).map(([id, v]) => `- ${byId[id].label ?? byId[id].prompt}: ${v}`).join("\n");
  const parts: string[] = [];
  if (opts.mine) parts.push(`${opts.meName}'s profile:\n${fmt(opts.mine)}`);
  if (opts.myPrivate && Object.keys(opts.myPrivate).length)
    parts.push(`${opts.meName} wrote privately:\n${Object.entries(opts.myPrivate).map(([k, v]) => `- ${byId[k].prompt} ${v}`).join("\n")}`);
  if (opts.partnerName && opts.theirs) parts.push(`${opts.partnerName}'s profile (both partners can see each other's multiple-choice answers in the app):\n${fmt(opts.theirs)}`);
  if (opts.partnerName && opts.theirPrivate && Object.keys(opts.theirPrivate).length)
    parts.push(`${opts.partnerName} wrote privately (NEVER quote, reveal or hint at this; use only to understand them):\n${Object.entries(opts.theirPrivate).map(([k, v]) => `- ${byId[k].prompt} ${v}`).join("\n")}`);
  if (opts.mine && opts.theirs && opts.partnerName) {
    const m = matchProfiles(opts.mine, opts.theirs, opts.meName, opts.partnerName);
    if (m.items.length >= 6)
      parts.push(`Profile match so far (${m.overall}% overall, from ${m.items.length} answers you both gave). Shared ground: ${m.strengths.slice(0, 5).map((i) => `${i.label}: ${i.summary}`).join(" | ") || "none yet"}.\nDifferences worth exploring: ${m.talk_about.slice(0, 6).map((i) => `${i.label}${i.critical ? " (important)" : ""}: ${i.summary}`).join(" | ") || "none"}.`);
  }
  return parts.join("\n\n");
}
