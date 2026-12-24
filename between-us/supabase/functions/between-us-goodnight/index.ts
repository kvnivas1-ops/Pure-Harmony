import "jsr:@supabase/functions-js/edge-runtime.d.ts";
import { createClient } from "npm:@supabase/supabase-js@2";
import { coupleContext } from "./couple.ts";
// Deploy with ../_shared/couple.ts uploaded as ./couple.ts (only coupleContext is used).
// GoodNight AI: tonight's optional question (from the couple memory) and Ashwini AI's note after the reveal.
// Secrets: OPENAI_API_KEY. Optional: BETWEEN_US_MODEL (default gpt-6-luna).

const cors = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type",
  "Access-Control-Allow-Methods": "POST, OPTIONS",
};
const reply = (body: unknown, status = 200) =>
  new Response(JSON.stringify(body), { status, headers: { ...cors, "Content-Type": "application/json" } });

function serviceKey() {
  const legacy = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY");
  if (legacy) return legacy;
  try { return JSON.parse(Deno.env.get("SUPABASE_SECRET_KEYS") ?? "{}").default ?? ""; } catch { return ""; }
}
const MODEL = Deno.env.get("BETWEEN_US_MODEL") || "gpt-6-luna";

const CORE = `You are Ashwini AI inside Between Us, an app from psychologist Ashwini Rao's practice, Pure Harmony (Chennai). You are an AI, not Ashwini herself.
This is GoodNight, the couple's 2-minute ritual before bed. Keep it warm, light and specific to these two people. Plain everyday English (mirror Hinglish/Tanglish if they use it). No emojis except at most one. No advice lists, no clinical words, no diagnosing, never take sides.
If anything suggests violence, threats, fear or self-harm, gently suggest talking to Ashwini or calling Tele-MANAS 14416 instead of being playful.
Reply with a single JSON object only.`;

// Used if the AI is unavailable, so the question step never breaks.
const FALLBACK_QUESTIONS = [
  "What's one small moment from this week you'd like to live again?",
  "What's something your partner does that they probably don't know you notice?",
  "Where would you go together if you had one free day next week?",
  "What's a song that reminds you of the two of you?",
  "What did you love about your partner when you first met?",
  "What's one thing you're looking forward to this month, together?",
  "What made you smile today, even for a second?",
];

const IST = 330 * 60 * 1000;
const nightIst = () => new Date(Date.now() + IST - 4 * 36e5).toISOString().slice(0, 10);

async function ai(system: string, user: string, maxTokens = 400): Promise<any | null> {
  const key = Deno.env.get("OPENAI_API_KEY");
  if (!key) return null;
  const body: any = {
    model: MODEL, store: false, max_output_tokens: maxTokens,
    input: [{ role: "developer", content: CORE + "\n\n" + system }, { role: "user", content: user }],
    text: { format: { type: "json_object" } },
  };
  const call = (b: any) => fetch("https://api.openai.com/v1/responses", {
    method: "POST", headers: { Authorization: `Bearer ${key}`, "Content-Type": "application/json" }, body: JSON.stringify(b),
  });
  let r = await call(body);
  if (r.status === 400) { const { text: _t, ...rest } = body; r = await call(rest); }
  if (!r.ok) { console.error("responses failed", r.status, await r.text()); return null; }
  const j = await r.json();
  const text = ((j.output ?? []).flatMap((i: any) => i.content ?? []).filter((p: any) => p.type === "output_text").map((p: any) => p.text).join("\n") || j.output_text || "").trim();
  try { return JSON.parse(text); } catch { const m = text.match(/\{[\s\S]*\}/); try { return m ? JSON.parse(m[0]) : null; } catch { return null; } }
}

const describeEntry = (e: any, name: string) =>
  `${name}: day was ${e.mood}${e.high ? `; best part: "${e.high}"` : ""}${e.low ? `; hardest part: "${e.low}"` : ""}; thankful for: "${e.thanks}"${e.wish ? `; wish for tomorrow: "${e.wish}"` : ""}${e.answer ? `; answer to tonight's question: "${e.answer}"` : ""}`;

Deno.serve(async (req: Request) => {
  if (req.method === "OPTIONS") return new Response("ok", { headers: cors });
  try {
    const admin = createClient(Deno.env.get("SUPABASE_URL")!, serviceKey(), { auth: { persistSession: false } });
    const auth = req.headers.get("Authorization") ?? "";
    const jwt = auth.startsWith("Bearer ") ? auth.slice(7) : "";
    const { data: ud } = jwt ? await admin.auth.getUser(jwt) : { data: { user: null } };
    const user = ud?.user;
    if (!user) return reply({ error: "Please sign in again." }, 401);
    const body = await req.json().catch(() => ({}));
    const action = String(body.action ?? "");

    const { data: me } = await admin.from("relationship_members").select("relationship_id").eq("user_id", user.id).maybeSingle();
    if (!me) return reply({ error: "Please set up your space first." }, 403);
    const rid = me.relationship_id as string;
    const { data: rel } = await admin.from("relationships").select("suspended_at").eq("id", rid).single();
    if (rel?.suspended_at) return reply({ error: "Your space is paused." }, 403);
    const { data: members } = await admin.from("relationship_members").select("user_id").eq("relationship_id", rid);
    const ids = (members ?? []).map((m: any) => m.user_id);
    const partnerId = ids.find((id: string) => id !== user.id) ?? null;
    if (!partnerId) return reply({ error: "GoodNight starts once your partner joins." }, 409);
    const { data: people } = await admin.from("profiles").select("id,display_name").in("id", ids);
    const nameOf = (id: string) => people?.find((p: any) => p.id === id)?.display_name || "Partner";
    const night = nightIst();

    const { data: existing } = await admin.from("bu_goodnight_nights").select("*").eq("relationship_id", rid).eq("night", night).maybeSingle();

    // ---------- Tonight's optional question, built from the couple memory ----------
    if (action === "question") {
      if (existing?.question) return reply({ question: existing.question });
      const { data: recent } = await admin.from("bu_goodnight_nights").select("question").eq("relationship_id", rid)
        .lt("night", night).order("night", { ascending: false }).limit(10);
      const asked = (recent ?? []).map((r: any) => r.question).filter(Boolean);
      const { data: lastNights } = await admin.from("bu_goodnight").select("user_id,night,mood,high,low,thanks,wish,answer")
        .eq("relationship_id", rid).lt("night", night).order("night", { ascending: false }).limit(8);
      const couple = await coupleContext(admin, rid, { key: Deno.env.get("OPENAI_API_KEY"), query: "what they enjoy together, family, plans, recent moments", count: 4 });
      const out = await ai(
        `Task: write ONE optional question for ${nameOf(user.id)} and ${nameOf(partnerId)} to answer tonight in GoodNight (both answer separately and see each other's answers).
Make it personal to them using what you know (their story, recent nights, plans, families, what they enjoy), but keep it positive and gentle: curiosity, appreciation, memories, dreams, small plans. Not about a current fight or anything painful. Under 20 words, answerable in one line, natural Indian context where it fits.
Don't repeat or closely resemble these recent questions: ${asked.join(" | ") || "none"}.
Return JSON: {"question": "..."}`,
        `${couple.text || "(no couple story yet)"}\n\nRecent GoodNights:\n${(lastNights ?? []).map((e: any) => `${e.night} ${describeEntry(e, nameOf(e.user_id))}`).join("\n") || "(none yet)"}`, 200);
      let question = String(out?.question ?? "").trim().slice(0, 200);
      if (!question) {
        const pool = FALLBACK_QUESTIONS.filter((q) => !asked.includes(q));
        question = (pool.length ? pool : FALLBACK_QUESTIONS)[new Date(night).getUTCDate() % (pool.length || FALLBACK_QUESTIONS.length)];
      }
      // Both partners must get the same question: only the first one written counts.
      await admin.from("bu_goodnight_nights").upsert({ relationship_id: rid, night, question }, { onConflict: "relationship_id,night", ignoreDuplicates: true });
      const { data: row } = await admin.from("bu_goodnight_nights").select("question").eq("relationship_id", rid).eq("night", night).single();
      if (!row?.question) await admin.from("bu_goodnight_nights").update({ question }).eq("relationship_id", rid).eq("night", night).is("question", null);
      return reply({ question: row?.question || question });
    }

    // ---------- Ashwini AI's note, once both cards are open ----------
    if (action === "note") {
      if (existing?.note) return reply({ note: existing.note });
      const { data: entries } = await admin.from("bu_goodnight").select("*").eq("relationship_id", rid).eq("night", night);
      if ((entries ?? []).length < 2) return reply({ error: "The note comes once you've both said goodnight." }, 409);
      // Claim the note so both partners don't trigger two AI calls at the same moment.
      const claimAt = new Date().toISOString();
      if (existing) {
        if (existing.note_at && Date.now() - Date.parse(existing.note_at) < 60_000) return reply({ pending: true });
        await admin.from("bu_goodnight_nights").update({ note_at: claimAt }).eq("relationship_id", rid).eq("night", night).is("note", null);
      } else {
        await admin.from("bu_goodnight_nights").upsert({ relationship_id: rid, night, note_at: claimAt }, { onConflict: "relationship_id,night", ignoreDuplicates: true });
      }
      const since = new Date(Date.parse(night + "T00:00:00Z") - 7 * 864e5).toISOString().slice(0, 10);
      const { data: week } = await admin.from("bu_goodnight").select("user_id,night,mood,wish,wish_fulfilled,thanks").eq("relationship_id", rid)
        .gte("night", since).lt("night", night).order("night");
      const cameTrue = (week ?? []).filter((e: any) => e.wish_fulfilled).length;
      const couple = await coupleContext(admin, rid, { count: 0 });
      const out = await ai(
        `Task: Ashwini AI's short goodnight note to the couple, shown under both of their GoodNight cards tonight. They both read it.
2 or 3 sentences, about 50 words. Connect what the two of them wrote tonight (their days, the thank-yous, the wishes, their answers), notice something tender or a pattern from this week, and end softly. Their wishes for tomorrow become each other's missions; you may mention them lightly. Don't summarise both cards back to them, don't give instructions, don't judge.
${cameTrue ? `This week ${cameTrue} of their wishes came true; you can celebrate that lightly.` : ""}
Return JSON: {"note": "..."}`,
        `${couple.text ? couple.text + "\n\n" : ""}Tonight's question: ${existing?.question ?? "(none)"}\n${(entries ?? []).map((e: any) => describeEntry(e, nameOf(e.user_id))).join("\n")}\n\nEarlier this week:\n${(week ?? []).map((e: any) => `${e.night} ${nameOf(e.user_id)}: ${e.mood}${e.wish ? `, wished "${e.wish}"${e.wish_fulfilled ? " (came true)" : ""}` : ""}`).join("\n") || "(nothing yet)"}`, 350);
      const note = String(out?.note ?? "").trim().slice(0, 600);
      if (!note) { await admin.from("bu_goodnight_nights").update({ note_at: null }).eq("relationship_id", rid).eq("night", night).is("note", null); return reply({ error: "Ashwini AI couldn't write tonight's note just now." }, 502); }
      await admin.from("bu_goodnight_nights").update({ note, note_at: new Date().toISOString() }).eq("relationship_id", rid).eq("night", night).is("note", null);
      const { data: row } = await admin.from("bu_goodnight_nights").select("note").eq("relationship_id", rid).eq("night", night).single();
      return reply({ note: row?.note || note });
    }

    return reply({ error: "Unknown action." }, 400);
  } catch (e) {
    console.error("between-us-goodnight", e);
    return reply({ error: "Something went wrong. Please try again." }, 500);
  }
});
