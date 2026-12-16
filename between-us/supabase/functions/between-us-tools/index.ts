import "jsr:@supabase/functions-js/edge-runtime.d.ts";
import { createClient } from "npm:@supabase/supabase-js@2";
import { describe } from "./profile.ts";
import { coupleContext } from "./couple.ts";
// Deploy with ../_shared/profile.ts and ../_shared/couple.ts uploaded as ./profile.ts and ./couple.ts
// AI tools for Between Us: Help me say this, family scripts + practice, decision guides,
// fight repair, weekly surprise date, love-language challenges.
// Secrets: OPENAI_API_KEY. Optional: BETWEEN_US_MODEL (default gpt-6-luna).

const cors = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type",
  "Access-Control-Allow-Methods": "POST, OPTIONS",
};
const reply = (body: unknown, status = 200) =>
  new Response(JSON.stringify(body), { status, headers: { ...cors, "Content-Type": "application/json" } });
const fail = (error: string, status = 400, extra: Record<string, unknown> = {}) => reply({ error, ...extra }, status);

function serviceKey() {
  const legacy = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY");
  if (legacy) return legacy;
  try { return JSON.parse(Deno.env.get("SUPABASE_SECRET_KEYS") ?? "{}").default ?? ""; } catch { return ""; }
}
const MODEL = Deno.env.get("BETWEEN_US_MODEL") || "gpt-6-luna";

const CORE = `You are Ashwini AI, the relationship-support AI inside Between Us, an app from Ashwini Rao's counselling practice, Pure Harmony (Chennai). You are an AI, not Ashwini Rao herself and not a therapist.
Rules that always apply:
- Never take sides or blame. Describe feelings and needs, not faults.
- Deep Indian context: joint families, in-laws, duty to parents, festivals, money sent home, gender expectations, family involvement in big decisions. Don't default to Western "just set boundaries" advice; look for options that work in Indian families (the son or daughter speaking to their own parents, good timing, a respected elder, face-saving compromises).
- Plain, warm, everyday English unless the person writes in another language or Hinglish; then mirror it. Use ₹ and Indian examples. No emojis. No clinical labels or diagnoses.
- Safety: if anything suggests violence, threats, coercive control, or self-harm, do not treat it as ordinary conflict. Gently point to help (India: Tele-MANAS 14416, Women's Helpline 181, emergency 112) and to booking Ashwini.
- Always reply with a single JSON object only, exactly in the shape asked for.`;

async function ai(system: string, user: string, maxTokens = 1200): Promise<any | null> {
  const key = Deno.env.get("OPENAI_API_KEY");
  if (!key) return null;
  const body: any = {
    model: MODEL, store: false, max_output_tokens: maxTokens,
    input: [{ role: "developer", content: CORE + "\n\n" + system }, { role: "user", content: user }],
    text: { format: { type: "json_object" } },
  };
  const call = async (b: any) => fetch("https://api.openai.com/v1/responses", {
    method: "POST", headers: { Authorization: `Bearer ${key}`, "Content-Type": "application/json" }, body: JSON.stringify(b),
  });
  let r = await call(body);
  if (r.status === 400) { const { text: _t, ...rest } = body; r = await call(rest); }
  if (!r.ok) { console.error("responses failed", r.status, await r.text()); return null; }
  const j = await r.json();
  const text = ((j.output ?? []).flatMap((i: any) => i.content ?? []).filter((p: any) => p.type === "output_text").map((p: any) => p.text).join("\n") || j.output_text || "").trim();
  try { return JSON.parse(text); } catch {
    const m = text.match(/\{[\s\S]*\}/);
    try { return m ? JSON.parse(m[0]) : null; } catch { return null; }
  }
}

// ---------- dates in India time ----------
const IST = 330 * 60 * 1000;
const istDate = (t = Date.now()) => new Date(t + IST).toISOString().slice(0, 10);
function weekStart(t = Date.now()) { // Monday, India time
  const d = new Date(t + IST); const dow = (d.getUTCDay() + 6) % 7;
  d.setUTCDate(d.getUTCDate() - dow); return d.toISOString().slice(0, 10);
}
// New surprise date unlocks every Friday at 6 PM India time.
const revealAt = (ws: string) => new Date(Date.parse(ws + "T00:00:00Z") + 4 * 864e5 + 18 * 36e5 - IST);
const addDays = (d: string, n: number) => { const x = new Date(d + "T00:00:00Z"); x.setUTCDate(x.getUTCDate() + n); return x.toISOString().slice(0, 10); };

// ---------- decision guides (single source of truth; the app fetches these) ----------
const DECISIONS: Record<string, { title: string; intro: string; questions: { id: string; q: string; hint?: string }[] }> = {
  joint_family: {
    title: "Joint family or our own home?",
    intro: "Moving in with family, moving out, or staying close. Each of you answers on your own first.",
    questions: [
      { id: "now", q: "How does our current living arrangement feel to you day to day?" },
      { id: "want", q: "What would you ideally want, and why does it matter to you?" },
      { id: "fear", q: "What worries you most about changing things (or not changing them)?" },
      { id: "parents", q: "How do you think your parents and in-laws would feel, and how much does that weigh on you?" },
      { id: "money", q: "What would it mean for money, work and commute?" },
      { id: "flex", q: "What are you willing to be flexible on?" },
    ],
  },
  relocate: {
    title: "Should we move cities (or countries)?",
    intro: "A job, a new city, moving abroad, or moving back home.",
    questions: [
      { id: "why", q: "What's pulling you toward (or away from) this move?" },
      { id: "career", q: "How would it affect your career and your partner's?" },
      { id: "family", q: "What about being near (or far from) our families? Who would need us?" },
      { id: "fear", q: "What's your biggest fear about moving, and about not moving?" },
      { id: "life", q: "Picture a normal day two years after the move. What does it look like?" },
      { id: "flex", q: "What would make this a yes for you? What would make it a no?" },
    ],
  },
  money_parents: {
    title: "Supporting our parents with money",
    intro: "How much, how often, and how we decide together.",
    questions: [
      { id: "now", q: "What do we give or spend on our parents now, and how do you feel about it?" },
      { id: "duty", q: "What did you grow up believing a son or daughter owes their parents?" },
      { id: "fair", q: "What would feel fair between both our families?" },
      { id: "goals", q: "Which of our own goals (house, savings, children) worry you if support grows?" },
      { id: "decide", q: "How should we decide on big amounts or emergencies?" },
      { id: "flex", q: "What are you willing to be flexible on?" },
    ],
  },
  children: {
    title: "When (or whether) to have children",
    intro: "Timing, readiness and family pressure, in your own words.",
    questions: [
      { id: "want", q: "How do you feel about having children, honestly, apart from what others expect?" },
      { id: "when", q: "When would feel right to you, and what would need to be true first?" },
      { id: "pressure", q: "How much pressure are you feeling from family or friends, and how does it affect you?" },
      { id: "work", q: "How would it change your work and your partner's? Who would do what at home?" },
      { id: "fear", q: "What scares you about it? What excites you?" },
      { id: "flex", q: "What are you willing to be flexible on?" },
    ],
  },
  career: {
    title: "A big career change",
    intro: "A new job, quitting, studying further, or starting something.",
    questions: [
      { id: "what", q: "What change are we considering, and why now?" },
      { id: "money", q: "What would it mean for our money for the next year or two?" },
      { id: "home", q: "How would it change time at home, and who would carry more?" },
      { id: "family", q: "What will our families think, and how much does that matter to you?" },
      { id: "fear", q: "What's your biggest worry and biggest hope here?" },
      { id: "flex", q: "What would make this a yes for you?" },
    ],
  },
};

const BUDGETS: Record<string, string> = {
  free: "free or almost free (under ₹200)", under500: "under ₹500", "500to1500": "₹500–₹1,500", "1500to4000": "₹1,500–₹4,000", splurge: "a special splurge (₹4,000+)",
};
const THEMES = ["in-laws and family", "money", "chores and fairness", "time together", "intimacy", "work and career", "parenting", "tone and communication", "trust", "phones and attention", "other"];

Deno.serve(async (req: Request) => {
  if (req.method === "OPTIONS") return new Response("ok", { headers: cors });
  try {
    const admin = createClient(Deno.env.get("SUPABASE_URL")!, serviceKey(), { auth: { persistSession: false } });
    const auth = req.headers.get("Authorization") ?? "";
    const jwt = auth.startsWith("Bearer ") ? auth.slice(7) : "";
    const { data: ud } = jwt ? await admin.auth.getUser(jwt) : { data: { user: null } };
    const user = ud?.user;
    if (!user) return fail("Please sign in again.", 401);
    const body = await req.json().catch(() => ({}));
    const action = String(body.action ?? "");

    if (action === "decision_topics") return reply({ topics: DECISIONS });

    // Space, partner, names, profiles
    const { data: me } = await admin.from("relationship_members").select("relationship_id").eq("user_id", user.id).maybeSingle();
    if (!me) return fail("Please set up your space first.", 403);
    const rid = me.relationship_id as string;
    const { data: members } = await admin.from("relationship_members").select("user_id").eq("relationship_id", rid);
    const partnerId: string | null = (members ?? []).find((m: any) => m.user_id !== user.id)?.user_id ?? null;
    const ids = (members ?? []).map((m: any) => m.user_id);
    const { data: people } = await admin.from("profiles").select("id,display_name").in("id", ids);
    const nameOf = (uid: string | null) => people?.find((p: any) => p.id === uid)?.display_name || "your partner";
    const { data: profs } = await admin.from("partner_profiles").select("user_id,answers,completed_at").in("user_id", ids);
    const profOf = (uid: string | null) => describe(profs?.find((p: any) => p.user_id === uid)?.answers ?? {});
    const myName = nameOf(user.id), pName = partnerId ? nameOf(partnerId) : null;

    if (!Deno.env.get("OPENAI_API_KEY")) return fail("The AI isn't switched on yet. Please try again later.", 503);
    const busyMsg = "Ashwini AI couldn't answer just now. Please try again in a moment.";

    // Everything Ashwini AI knows about this couple + Ashwini's approach, added to every tool's prompt.
    const query = [body.text, body.situation, body.details, body.person, action === "date_current" || action === "date_swap" ? "dates they enjoyed, what they love doing together" : "",
      action === "love_current" ? "how each partner feels loved, love challenges" : ""].filter(Boolean).join(" ").slice(0, 600);
    let couplePromise: Promise<{ text: string }> | null = null; // loaded only when an AI call is actually made
    const AI = async (system: string, userText: string, maxTokens?: number) => {
      couplePromise ??= coupleContext(admin, rid, { key: Deno.env.get("OPENAI_API_KEY"), query: query || "their relationship", count: 6 });
      const couple = await couplePromise;
      return ai(couple.text ? `${system}\n\n${couple.text}\nUse what you know about them so this fits their marriage, not couples in general.` : system, userText, maxTokens);
    };

    // ---------------- Help me say this ----------------
    if (action === "rephrase") {
      const text = String(body.text ?? "").trim();
      if (!text || text.length > 2000) return fail("Paste a message (under 2,000 characters).");
      const to = String(body.to ?? "partner");
      const toLabel = to === "partner" ? (pName ?? "my partner") : to === "mil" ? "my mother-in-law" : to === "fil" ? "my father-in-law" : to === "parent" ? "my parent" : "a family member";
      const out = await AI(
        `Task: "Help me say this". ${myName} wants to send a message to ${toLabel} but is upset. Rewrite it so it is kind and won't start a fight, while keeping exactly what they mean and need. Don't water down the actual request, don't add apologies they didn't intend, don't add fake positivity, keep their language (English, Hinglish or Tanglish) and roughly their length or shorter. Use "I" statements, name the feeling and the specific request.
Return JSON: {"gentle": "...", "clear": "...", "changed": "one short sentence on what you changed and why", "safety": false}
"gentle" is warm and soft; "clear" is kind but direct and short. If the message suggests danger or self-harm, set "safety": true and write a short caring note in "changed".`,
        `Message to ${toLabel}:\n"""${text}"""`, 700);
      if (!out?.gentle) return fail(busyMsg, 502);
      return reply({ versions: [{ label: "Gentle", text: out.gentle }, { label: "Clear and direct", text: out.clear }], changed: out.changed ?? "", safety: !!out.safety });
    }

    // ---------------- Family: script ----------------
    if (action === "script") {
      const person = String(body.person ?? "Amma").slice(0, 40), situation = String(body.situation ?? "").slice(0, 200), details = String(body.details ?? "").slice(0, 1500);
      if (!situation) return fail("Pick what you need to talk about.");
      const out = await AI(
        `Task: write a short, respectful script for ${myName} to talk to ${person} (Indian family context) about: ${situation}. Their partner is ${pName ?? "their spouse"}.
Keep respect and warmth for the elder, protect the couple's decision, and avoid blaming the spouse. Lines should sound natural for an Indian family (it's fine to use "Amma", "Appa", "Ma", "Papa" as given). Prefer the son or daughter speaking to their own parents where relevant.
Return JSON: {"when": "best time and setting, one sentence", "opening": "the first 1–2 lines to say", "points": ["3–4 key lines to get across"], "reactions": [{"they": "a likely reaction", "you": "a calm reply"}, ... 3 items], "avoid": ["2–3 things not to say"], "close": "a warm line to end on"}`,
        `Details from ${myName}: ${details || "(none)"}\nMy profile: ${JSON.stringify(profOf(user.id))}`, 1300);
      if (!out?.opening) return fail(busyMsg, 502);
      return reply({ script: out });
    }

    // ---------------- Family: practice (AI plays the family member) ----------------
    if (action === "practice" || action === "practice_feedback") {
      const person = String(body.person ?? "Amma").slice(0, 40), situation = String(body.situation ?? "").slice(0, 200), details = String(body.details ?? "").slice(0, 800);
      const transcript = (Array.isArray(body.transcript) ? body.transcript : []).slice(-24)
        .map((t: any) => `${t.role === "me" ? myName : person}: ${String(t.text ?? "").slice(0, 800)}`).join("\n");
      if (action === "practice") {
        const out = await AI(
          `Role-play for practice. You play ${person}, an Indian ${/amma|ma|mom|mother|mummy|aai/i.test(person) ? "mother" : /appa|papa|dad|father|baba/i.test(person) ? "father" : "family elder"} (realistic, loving but set in their ways), talking with ${myName} about: ${situation}. ${details ? "Background: " + details : ""}
Stay in character. Reply as ${person} would actually talk: short (1–3 sentences), natural, sometimes emotional (guilt, worry, "what will people say"), but never abusive or cruel. Start resistant; soften gradually if ${myName} stays calm, respectful and clear; push back harder if they are rude or vague. If there is no conversation yet, open as ${person} would when ${myName} says they want to talk.
Return JSON: {"reply": "what ${person} says"}`,
          transcript || "(no conversation yet)", 300);
        if (!out?.reply) return fail(busyMsg, 502);
        return reply({ reply: out.reply });
      }
      if (!transcript) return fail("Practise a little first.");
      const out = await AI(
        `Task: coach ${myName} after a practice conversation with ${person} about: ${situation}. Be encouraging and specific.
Return JSON: {"went_well": ["2–3 specific things"], "try_next": ["2–3 specific things"], "better_line": "one line they could use next time"}`,
        transcript, 600);
      if (!out?.went_well) return fail(busyMsg, 502);
      return reply({ feedback: out });
    }

    // ---------------- Decision guide summary ----------------
    if (action === "decision_summary") {
      const { data: d } = await admin.from("bu_decisions").select("*").eq("id", String(body.decision_id ?? "")).eq("relationship_id", rid).maybeSingle();
      if (!d) return fail("Decision not found.", 404);
      if (d.status === "summarised" && d.summary) return reply({ summary: JSON.parse(d.summary) });
      const { data: ans } = await admin.from("bu_decision_answers").select("user_id,answers").eq("decision_id", d.id);
      if ((ans ?? []).length < 2) return fail("You'll get the summary once you've both answered.");
      const guide = DECISIONS[d.topic];
      const fmt = (a: any) => guide.questions.map((q) => `- ${q.q}\n  ${String(a.answers?.[q.id] ?? "(skipped)").slice(0, 1200)}`).join("\n");
      const out = await AI(
        `Task: help a couple with a big decision: "${guide.title}". Both partners answered the same questions separately. Don't decide for them and don't pick a winner. Be fair to both, and make each person's reasons understandable to the other.
Return JSON: {"agree": ["where you already agree, 2–4 items"], "differ": ["where you see it differently, 2–4 items, each fair to both"], "underneath": {"${myName}": "what seems to matter most to ${myName} underneath", "${pName}": "same for ${pName}"}, "options": [{"title": "...", "good": "...", "hard": "..."}, 3 options including at least one middle path], "family": "one line on handling parents/in-laws around this", "next_step": "one small concrete step to take together this week", "ashwini": true/false (true if this looks stuck or very high-stakes and a session with Ashwini would help)}`,
        `${myName}'s answers:\n${fmt(ans!.find((a: any) => a.user_id === user.id))}\n\n${pName}'s answers:\n${fmt(ans!.find((a: any) => a.user_id !== user.id))}\n\nProfiles: ${myName}: ${JSON.stringify(profOf(user.id))}\n${pName}: ${JSON.stringify(profOf(partnerId))}`, 1600);
      if (!out?.agree) return fail(busyMsg, 502);
      await admin.from("bu_decisions").update({ status: "summarised", summary: JSON.stringify(out), summarised_at: new Date().toISOString() }).eq("id", d.id);
      return reply({ summary: out });
    }

    // ---------------- Fight repair ----------------
    if (action === "repair_generate") {
      const { data: r } = await admin.from("bu_repairs").select("*").eq("id", String(body.repair_id ?? "")).eq("relationship_id", rid).maybeSingle();
      if (!r) return fail("Repair not found.", 404);
      if (r.status === "ready" || r.status === "generating") return reply({ status: r.status });
      if (r.status !== "open") return fail("This repair is closed.");
      if (!partnerId) return fail("Your partner needs to join first.");
      const { data: sides } = await admin.from("bu_repair_sides").select("*").eq("repair_id", r.id);
      const mine = sides?.find((s: any) => s.user_id === user.id), theirs = sides?.find((s: any) => s.user_id === partnerId);
      if (!mine || !theirs) return fail("Waiting for both of you to write your side.");
      const readyAt = Math.max(Date.parse(mine.cool_until), Date.parse(theirs.cool_until));
      if (Date.now() < readyAt) return fail("Still cooling down.", 409, { ready_at: new Date(readyAt).toISOString() });
      const { data: claimed } = await admin.from("bu_repairs").update({ status: "generating" }).eq("id", r.id).eq("status", "open").select("id");
      if (!claimed?.length) return reply({ status: "generating" });

      const since = new Date(Date.now() - 90 * 864e5).toISOString();
      const { data: past } = await admin.from("bu_repairs").select("theme,created_at").eq("relationship_id", rid).neq("id", r.id).in("status", ["ready", "done"]).gte("created_at", since);
      const pa = profOf(user.id), pb = profOf(partnerId);
      const out = await AI(
        `Task: "We just had a fight" repair. ${myName} and ${pName} each wrote their side privately and have cooled down. Neither will ever see the other's raw words; they'll only see your fair version.
For each partner, write a fair, blame-free version of the OTHER partner's side: what they experienced, felt and needed, in a way the reader can hear without getting defensive. Keep their real point; drop insults, exaggerations ("always", "never") and accusations. Use the profiles to explain why each might feel this way (e.g. how they handle conflict, what helps after an argument, how they feel loved). Don't reveal private details that aren't in their side.
Then give each partner 1–2 sentences they could say to reopen the conversation (warm, owning their part, no "but"). Then one short repair step to do together (10–15 minutes, concrete, suited to an Indian home, e.g. a walk, chai on the balcony, each says one thing they appreciate and one thing they need).
Classify the fight's theme as one of: ${THEMES.join(", ")}.
If either side mentions violence, threats, fear for safety, or self-harm: set "safety": true and make the repair step about getting support and safety, not a joint exercise.
Return JSON: {"theme": "...", "for_${"a"}": {"other_view": "for ${myName}: ${pName}'s side, fair version (80–140 words)", "opener": "..."}, "for_b": {"other_view": "for ${pName}: ${myName}'s side, fair version (80–140 words)", "opener": "..."}, "repair_step": "...", "safety": false}`,
        `Topic: ${r.topic ?? "(not given)"}\n\n${myName}'s side:\n"""${mine.side}"""\n\n${pName}'s side:\n"""${theirs.side}"""\n\nProfiles:\n${myName}: ${JSON.stringify({ conflict: pa.conflict_style, after: pa.repair, feel_loved: pa.feel_loved })}\n${pName}: ${JSON.stringify({ conflict: pb.conflict_style, after: pb.repair, feel_loved: pb.feel_loved })}`, 1600);
      if (!out?.for_a?.other_view || !out?.for_b?.other_view) {
        await admin.from("bu_repairs").update({ status: "open" }).eq("id", r.id);
        return fail(busyMsg, 502);
      }
      const theme = THEMES.includes(out.theme) ? out.theme : "other";
      const repeat = (past ?? []).filter((p: any) => p.theme === theme && theme !== "other").length;
      await admin.from("bu_repair_sides").update({ other_view: out.for_a.other_view, opener: out.for_a.opener }).eq("repair_id", r.id).eq("user_id", user.id);
      await admin.from("bu_repair_sides").update({ other_view: out.for_b.other_view, opener: out.for_b.opener }).eq("repair_id", r.id).eq("user_id", partnerId);
      await admin.from("bu_repairs").update({
        status: "ready", ready_at: new Date().toISOString(), theme, repair_step: out.repair_step,
        repeat_count: repeat, suggest_ashwini: repeat >= 2 || !!out.safety,
      }).eq("id", r.id);
      return reply({ status: "ready" });
    }

    // ---------------- Weekly surprise date ----------------
    if (action === "date_current" || action === "date_swap") {
      const { data: rel } = await admin.from("relationships").select("city,locality,date_budget").eq("id", rid).single();
      if (!rel?.city || !rel?.date_budget) return reply({ needs_settings: true });
      const ws = weekStart();
      const { data: ideas } = await admin.from("bu_date_ideas").select("*").eq("relationship_id", rid).order("week_start", { ascending: false }).limit(12);
      let current = ideas?.find((i: any) => i.week_start === ws) ?? null;
      const due = !ideas?.length || Date.now() >= revealAt(ws).getTime();
      const swap = action === "date_swap";
      if (swap && (!current || current.swapped || current.done_at)) return fail("You can swap this week's idea once, before you've done it.");
      if (!current && !due) {
        return reply({ idea: ideas?.[0] ?? null, next_unlock_at: revealAt(ws).toISOString(), previous: true });
      }
      if (!current || swap) {
        const pastList = (ideas ?? []).map((i: any) => `- ${i.title}${i.rating ? ` (rated ${i.rating}/5)` : ""}${i.done_at ? "" : " (not done)"}`).join("\n");
        const pa = profOf(user.id), pb = profOf(partnerId);
        const month = new Date(Date.now() + IST).toLocaleString("en-IN", { month: "long", timeZone: "UTC" });
        const out = await AI(
          `Task: plan this week's surprise date for a couple in ${rel.city}${rel.locality ? ` (they live around ${rel.locality})` : ""}, India. Budget: ${BUDGETS[rel.date_budget] ?? rel.date_budget} for the two of them. It's ${month}; consider weather and festivals.
Make it feel special and specific to THEM, using their profiles (likes, ideal date, how they recharge, pet peeves, affection). Something they'd look forward to all week, not a generic "go to dinner".
Accuracy: you may name well-known public landmarks, beaches, parks, heritage sites or neighbourhoods in ${rel.city}, but do NOT invent specific restaurants, cafés or businesses. Describe the kind of place instead ("a rooftop café in ${rel.locality || "your area"}"). Remind them to check timings if relevant.
Don't repeat these past ideas; lean toward the kinds they rated highly:\n${pastList || "(none yet)"}
Return JSON: {"title": "short, exciting name (max 8 words)", "plan": "the plan in 3–5 short steps, each on its own line starting with a time or step", "why": "one line on why this fits the two of them", "budget_note": "rough cost in ₹"}`,
          `${myName}: ${JSON.stringify(pa)}\n${pName ?? "Partner"}: ${JSON.stringify(pb)}`, 900);
        if (!out?.title || !out?.plan) return fail(busyMsg, 502);
        const row = { relationship_id: rid, week_start: ws, title: String(out.title).slice(0, 120), plan: String(out.plan).slice(0, 2000), why: out.why ?? null, budget_note: out.budget_note ?? null, generated_at: new Date().toISOString() };
        if (current) {
          const { data } = await admin.from("bu_date_ideas").update({ ...row, swapped: true }).eq("id", current.id).select("*").single();
          current = data;
        } else {
          const { data, error } = await admin.from("bu_date_ideas").upsert(row, { onConflict: "relationship_id,week_start", ignoreDuplicates: true }).select("*");
          if (error) throw error;
          current = data?.[0] ?? (await admin.from("bu_date_ideas").select("*").eq("relationship_id", rid).eq("week_start", ws).single()).data;
        }
      }
      return reply({ idea: current, next_unlock_at: revealAt(addDays(ws, 7)).toISOString() });
    }

    // ---------------- Love-language challenge ----------------
    if (action === "love_current") {
      const ws = weekStart();
      const incoming = partnerId ? (await admin.from("bu_love_challenges").select("tasks").eq("user_id", partnerId).eq("for_user_id", user.id).eq("week_start", ws).maybeSingle()).data : null;
      const inc = incoming ? { total: incoming.tasks.length, done: incoming.tasks.filter((t: any) => t.done).length } : null;
      if (!partnerId) return reply({ needs_partner: true });
      // Only needs how the partner feels loved (the Romance questions), not the whole profile.
      const theirs = profs?.find((p: any) => p.user_id === partnerId && p.answers?.feel_loved);
      if (!theirs) return reply({ needs_partner_profile: true, partner: pName });
      const { data: existing } = await admin.from("bu_love_challenges").select("*").eq("user_id", user.id).eq("week_start", ws).maybeSingle();
      if (existing) return reply({ challenge: existing, incoming: inc });
      const { data: prev } = await admin.from("bu_love_challenges").select("title").eq("user_id", user.id).order("week_start", { ascending: false }).limit(6);
      const out = await AI(
        `Task: a weekly love-language challenge for ${myName} to do for ${pName} this week (it's a surprise; ${pName} only sees progress). Build it from the profiles: how ${pName} feels most loved, what ${pName} enjoys and dislikes, and how ${myName} naturally shows love (stretch them gently toward ${pName}'s way).
3 or 4 small, specific, doable tasks for a busy Indian couple (some home-based, little or no money needed; mindful of living with family if relevant). Not generic ("be nice"), not big gestures.
Don't repeat recent challenges: ${(prev ?? []).map((p: any) => p.title).join("; ") || "none"}.
Return JSON: {"title": "short title", "why": "one line explaining ${pName}'s love language and why these tasks", "tasks": ["...", "...", "..."]}`,
        `${myName} (doing the challenge): ${JSON.stringify(profOf(user.id))}\n${pName} (receiving): ${JSON.stringify(profOf(partnerId))}`, 700);
      if (!out?.tasks?.length) return fail(busyMsg, 502);
      const row = { relationship_id: rid, user_id: user.id, for_user_id: partnerId, week_start: ws, title: String(out.title).slice(0, 120), why: out.why ?? null,
        tasks: out.tasks.slice(0, 4).map((t: any) => ({ text: String(t).slice(0, 240), done: false })) };
      const { data, error } = await admin.from("bu_love_challenges").upsert(row, { onConflict: "relationship_id,user_id,week_start", ignoreDuplicates: true }).select("*");
      if (error) throw error;
      const challenge = data?.[0] ?? (await admin.from("bu_love_challenges").select("*").eq("user_id", user.id).eq("week_start", ws).single()).data;
      return reply({ challenge, incoming: inc });
    }

    return fail("Unknown action.");
  } catch (e) {
    console.error("between-us-tools", e);
    return fail("Something went wrong. Please try again.", 500);
  }
});
