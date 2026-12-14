// Between Us — couple memory shared by between-us-chat, between-us-tools and between-us-memory
// (deployed alongside each as ./couple.ts).
// - coupleContext(): the couple story + most relevant memory items + Ashwini's approach, ready to put in a prompt.
// - refreshMemory(): fills in missing embeddings and rebuilds the couple story when something new has happened.
import { describe } from "./profile.ts";

const MODEL = Deno.env.get("BETWEEN_US_MODEL") || "gpt-6-luna";

export async function embed(key: string, input: string): Promise<number[] | null> {
  try {
    const r = await fetch("https://api.openai.com/v1/embeddings", {
      method: "POST", headers: { Authorization: `Bearer ${key}`, "Content-Type": "application/json" },
      body: JSON.stringify({ model: "text-embedding-3-small", input: input.slice(0, 8000) }),
    });
    if (!r.ok) { console.error("embedding failed", r.status, await r.text()); return null; }
    return (await r.json()).data?.[0]?.embedding ?? null;
  } catch (e) { console.error("embedding error", e); return null; }
}

export async function loadApproach(admin: any): Promise<string> {
  const { data } = await admin.from("ai_settings").select("value").eq("key", "marriage_approach").maybeSingle();
  return (data?.value ?? "").trim();
}

/** Context block for any AI call about this couple. `scopes` controls which memories may be used
 *  (shared only, unless this is the person's own private conversation). */
export async function coupleContext(admin: any, rid: string, opts: { key?: string | null; query?: string | null; scopes?: string[]; count?: number } = {}) {
  const scopes = opts.scopes ?? ["shared"];
  const [{ data: cm }, approach] = await Promise.all([
    admin.from("bu_couple_memory").select("story").eq("relationship_id", rid).maybeSingle(),
    loadApproach(admin),
  ]);
  let memories: string[] = [];
  const count = opts.count ?? 6;
  const q = (opts.query ?? "").trim();
  const vec = count && q && opts.key ? await embed(opts.key, q) : null;
  if (vec) {
    const { data } = await admin.rpc("match_relationship_memories", {
      query_embedding: JSON.stringify(vec), match_relationship_id: rid, match_scopes: scopes, match_count: count,
    });
    memories = (data ?? []).map((m: any) => m.memory_text);
  } else if (count) {
    const { data } = await admin.from("relationship_memories").select("memory_text").eq("relationship_id", rid)
      .in("scope", scopes).is("hidden_at", null).order("created_at", { ascending: false }).limit(count);
    memories = (data ?? []).map((m: any) => m.memory_text);
  }
  const story = (cm?.story ?? "").trim();
  const parts: string[] = [];
  if (story) parts.push("WHAT YOU KNOW ABOUT THIS COUPLE (their couple story, built from everything they've shared and done in Between Us). Use it so your answer fits these two people specifically: their families, their patterns, what has helped them before, what they've agreed. Refer to it naturally (\"last time you two…\"), never recite it, and don't bring up something painful they haven't raised:\n" + story);
  if (memories.length) parts.push("Moments from their history that may be relevant:\n" + memories.map((m) => "- " + m).join("\n"));
  if (approach) parts.push("ASHWINI'S APPROACH TO A HAPPY MARRIAGE (the principles of Ashwini Rao, Pure Harmony's psychologist). Let these guide what you notice and suggest:\n" + approach);
  return { story, approach, memories, text: parts.join("\n\n") };
}

async function respond(key: string, system: string, user: string, maxTokens: number) {
  const r = await fetch("https://api.openai.com/v1/responses", {
    method: "POST", headers: { Authorization: `Bearer ${key}`, "Content-Type": "application/json" },
    body: JSON.stringify({ model: MODEL, store: false, max_output_tokens: maxTokens, input: [{ role: "developer", content: system }, { role: "user", content: user }] }),
  });
  if (!r.ok) { console.error("responses failed", r.status, await r.text()); return null; }
  const j = await r.json();
  return ((j.output ?? []).flatMap((i: any) => i.content ?? []).filter((p: any) => p.type === "output_text").map((p: any) => p.text).join("\n") || j.output_text || "").trim();
}

/** Embed new memory items and rebuild the couple story if anything changed. Safe to call often. */
export async function refreshMemory(admin: any, rid: string, key: string, force = false) {
  // 1. Embeddings for new or changed items
  const { data: pending } = await admin.from("relationship_memories").select("id,memory_text")
    .eq("relationship_id", rid).is("embedding", null).is("hidden_at", null).limit(25);
  for (const m of pending ?? []) {
    const v = await embed(key, m.memory_text);
    if (v) await admin.from("relationship_memories").update({ embedding: JSON.stringify(v) }).eq("id", m.id);
  }

  // 2. Couple story
  const { data: cm } = await admin.from("bu_couple_memory").select("*").eq("relationship_id", rid).maybeSingle();
  if (cm && !cm.dirty && !force) return { updated: false, story: cm.story };
  if (cm?.story_updated_at && !force && Date.now() - Date.parse(cm.story_updated_at) < 90_000) return { updated: false, story: cm.story };

  const { data: members } = await admin.from("relationship_members").select("user_id,member_role,joined_at").eq("relationship_id", rid);
  const ids = (members ?? []).map((m: any) => m.user_id);
  const [{ data: people }, { data: profs }, { data: mems }, { data: agreements }, { data: checkins }, { data: visits }] = await Promise.all([
    admin.from("profiles").select("id,display_name").in("id", ids),
    admin.from("partner_profiles").select("user_id,answers,completed_at").in("user_id", ids),
    admin.from("relationship_memories").select("memory_text,source,created_at").eq("relationship_id", rid).eq("scope", "shared")
      .is("hidden_at", null).order("created_at", { ascending: false }).limit(40),
    admin.from("bu_agreements").select("text,status,source").eq("relationship_id", rid).order("created_at"),
    admin.from("bu_checkins").select("user_id,day,mood,note").eq("relationship_id", rid)
      .gte("day", new Date(Date.now() - 21 * 864e5).toISOString().slice(0, 10)).order("day", { ascending: false }),
    admin.from("bu_family_visits").select("family_of,kind,occasion,start_date,days").eq("relationship_id", rid)
      .gte("start_date", new Date(Date.now() - 365 * 864e5).toISOString().slice(0, 10)),
  ]);
  const nameOf = (uid: string) => people?.find((p: any) => p.id === uid)?.display_name || "Partner";
  const prof = ids.map((uid: string) => {
    const p = profs?.find((x: any) => x.user_id === uid && x.completed_at);
    return `${nameOf(uid)}: ${p ? JSON.stringify(describe(p.answers)) : "(profile not finished)"}`;
  }).join("\n");
  const moodLine = ids.map((uid: string) => {
    const c = (checkins ?? []).filter((x: any) => x.user_id === uid);
    if (!c.length) return null;
    const counts: Record<string, number> = {};
    c.forEach((x: any) => (counts[x.mood] = (counts[x.mood] ?? 0) + 1));
    const notes = c.filter((x: any) => x.note).slice(0, 3).map((x: any) => `"${String(x.note).slice(0, 120)}"`).join(", ");
    return `${nameOf(uid)} checked in ${c.length} times in 3 weeks: ${Object.entries(counts).map(([k, v]) => `${k} ×${v}`).join(", ")}${notes ? `. Recent notes: ${notes}` : ""}`;
  }).filter(Boolean).join("\n");
  const visitDays: Record<string, number> = {};
  (visits ?? []).forEach((v: any) => (visitDays[v.family_of] = (visitDays[v.family_of] ?? 0) + v.days));
  const visitLine = Object.keys(visitDays).length ? "Days with each family in the last 12 months: " + Object.entries(visitDays).map(([uid, d]) => `${nameOf(uid)}'s family ${d}`).join(", ") : "";
  const agreeLine = (agreements ?? []).filter((a: any) => a.status === "active").map((a: any) => `- ${a.text}`).join("\n");

  const input = [
    `Partners and profiles:\n${prof}`,
    cm?.story ? `Previous couple story (update it; keep what is still true, drop what is outdated):\n${cm.story}` : "",
    agreeLine ? `Active agreements:\n${agreeLine}` : "",
    moodLine ? `Daily check-ins:\n${moodLine}` : "",
    visitLine,
    (mems ?? []).length ? `What they've shared and done (newest first):\n${mems!.map((m: any) => `- [${m.source}, ${String(m.created_at).slice(0, 10)}] ${m.memory_text}`).join("\n")}` : "",
  ].filter(Boolean).join("\n\n");

  const story = await respond(key,
    `You maintain the "couple story" for a couple using Between Us, a marriage companion app from Pure Harmony (psychologist Ashwini Rao, Chennai). It is read by the app's AI before every reply so that its help fits this couple, and the couple can read it too.
Write it in warm, plain English, in the third person, using their first names. 150–250 words, under these short headings, each with 1–3 sentences or bullets:
Who they are · What's going well · What they're working on · What helps them · Agreements and decisions · Worth keeping in mind
Rules: only state what the information supports; no diagnosis or clinical labels; no blame; nothing from anyone's private space (you are only given shared information); be specific (names, families, places, what worked); if there is very little information yet, say so briefly and keep it short. Output only the story.`,
    input || "They have just joined; there is almost no information yet.", 700);
  if (!story) return { updated: false, story: cm?.story ?? null };
  await admin.from("bu_couple_memory").upsert({ relationship_id: rid, story, story_updated_at: new Date().toISOString(), dirty: false });
  return { updated: true, story };
}
