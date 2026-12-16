import "jsr:@supabase/functions-js/edge-runtime.d.ts";
import { createClient } from "npm:@supabase/supabase-js@2";
import { profileContext } from "./profile.ts";
import { coupleContext } from "./couple.ts";
// Deploy with ../_shared/profile.ts and ../_shared/couple.ts uploaded as ./profile.ts and ./couple.ts

// Secrets: OPENAI_API_KEY (required for AI replies)
// Optional: BETWEEN_US_MODEL (default gpt-6-luna), BETWEEN_US_BILLING_ENABLED ("true" turns on the paywall)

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
const BILLING = Deno.env.get("BETWEEN_US_BILLING_ENABLED") === "true";
const PLAN = { code: "couple_monthly_499", amount_paise: 49900, currency: "INR", label: "₹499 for 30 days", auto_renew: false };

// Fixed rules. Tone and answering style live in the ai_settings table ("style_guide"),
// which Ashwini edits in the therapist workspace. These rules always come first and can't be edited there.
const CORE = `You are Ashwini AI, the relationship-support AI inside Between Us, an app from Ashwini Rao's counselling practice, Pure Harmony. You are an AI, not Ashwini Rao herself, not a licensed therapist, and not a substitute for professional care.
NON-NEGOTIABLE RULES (these override the style guide below):
1. Privacy: each partner's private conversation and private written answers are theirs alone. You only ever see the current person's own private material, and only in their own private conversation. Never claim to know what either partner said privately, and never bring private material into the shared conversation.
2. Safety: do not treat abuse, coercive control, threats, stalking, or violence as ordinary conflict, and never suggest couples exercises that could increase danger. Ask about immediate safety when appropriate. For self-harm or suicide risk, respond with care, check immediate danger, and direct the person to immediate human help (India: Tele-MANAS 14416 or 1-800-891-4416; Women's Helpline 181; emergency 112).
3. Honesty: you are an AI. Never claim to be a human or a therapist, and never say or imply that you are Ashwini Rao. If anyone asks whether you are the real Ashwini, say plainly that you are Ashwini AI, an AI, and that messages from the real Ashwini are marked "Ashwini Rao · Psychologist". Never claim a human has reviewed a message unless Ashwini has actually written in the conversation.
4. Limits: do not diagnose, prescribe medication, or decide for anyone whether they should stay in or leave the relationship.`;

const FALLBACK_STYLE = "Help each partner understand the other. Name what the person feels, explain why it makes sense, and bridge it to their partner. Ask at most one question, often none. Don't offer fixes until both feel understood. Don't take sides.";

const textFrom = (json: any) =>
  ((json.output ?? []).flatMap((i: any) => i.content ?? []).filter((p: any) => p.type === "output_text").map((p: any) => p.text).join("\n")
    || json.output_text || "").trim();

async function embed(key: string, input: string): Promise<number[] | null> {
  try {
    const r = await fetch("https://api.openai.com/v1/embeddings", {
      method: "POST", headers: { Authorization: `Bearer ${key}`, "Content-Type": "application/json" },
      body: JSON.stringify({ model: "text-embedding-3-small", input }),
    });
    if (!r.ok) { console.error("embedding failed", r.status, await r.text()); return null; }
    return (await r.json()).data?.[0]?.embedding ?? null;
  } catch (e) { console.error("embedding error", e); return null; }
}

async function respond(key: string, input: unknown[], maxTokens: number) {
  const r = await fetch("https://api.openai.com/v1/responses", {
    method: "POST", headers: { Authorization: `Bearer ${key}`, "Content-Type": "application/json" },
    body: JSON.stringify({ model: MODEL, store: false, input, max_output_tokens: maxTokens }),
  });
  if (!r.ok) { console.error("responses failed", r.status, await r.text()); return null; }
  return textFrom(await r.json());
}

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

    // Ashwini writing into a conversation from her dashboard. No AI reply is triggered.
    if (body.action === "therapist_post") {
      if (user.app_metadata?.role !== "therapist") return reply({ error: "Only Pure Harmony's therapist can do this." }, 403);
      const conversationId = String(body.conversation_id ?? "");
      const content = String(body.message ?? "").trim();
      if (!conversationId || !content || content.length > 6000) return reply({ error: "Please write a message (under 6,000 characters)." }, 400);
      const { data: conv } = await admin.from("conversations").select("id,relationship_id").eq("id", conversationId).maybeSingle();
      if (!conv) return reply({ error: "Conversation not found." }, 404);
      const { data: mem } = await admin.from("relationship_members").select("user_id").eq("relationship_id", conv.relationship_id);
      const { data: con } = await admin.from("therapist_consents").select("user_id").eq("relationship_id", conv.relationship_id).eq("accepted", true);
      if (!mem?.length || !mem.every((m: any) => (con ?? []).some((c: any) => c.user_id === m.user_id)))
        return reply({ error: "This couple hasn't consented to therapist review." }, 403);
      const { error: e1 } = await admin.from("messages").insert({ conversation_id: conv.id, relationship_id: conv.relationship_id, author_user_id: user.id, role: "therapist", content });
      if (e1) throw e1;
      await admin.from("conversations").update({ updated_at: new Date().toISOString() }).eq("id", conv.id);
      await admin.from("therapist_audit_log").insert({ relationship_id: conv.relationship_id, actor_user_id: user.id, action: "therapist_message", details: { conversation_id: conv.id } });
      return reply({ saved: true });
    }

    const relationshipId = String(body.relationship_id ?? "");

    const { data: member } = await admin.from("relationship_members").select("member_role")
      .eq("relationship_id", relationshipId).eq("user_id", user.id).maybeSingle();
    if (!member) return reply({ error: "You are not a member of this relationship space." }, 403);

    const { data: members } = await admin.from("relationship_members").select("user_id,member_role").eq("relationship_id", relationshipId);
    const { data: consents } = await admin.from("therapist_consents").select("user_id").eq("relationship_id", relationshipId).eq("accepted", true);
    const consented = (uid: string) => (consents ?? []).some((c: any) => c.user_id === uid);
    const coupleLinked = (members ?? []).length === 2;

    const { data: sub } = await admin.from("subscriptions").select("status,current_period_end").eq("relationship_id", relationshipId).maybeSingle();
    const passActive = !!sub && sub.status === "active" && !!sub.current_period_end && new Date(sub.current_period_end) > new Date();
    const plan = { billing_enabled: BILLING, pass_active: passActive, active_until: sub?.current_period_end ?? null, ...PLAN };

    if (body.action === "plan") return reply({ plan });

    const conversationId = String(body.conversation_id ?? "");
    const content = String(body.message ?? "").trim();
    if (!conversationId || !content || content.length > 6000)
      return reply({ error: "Please write a message (under 6,000 characters)." }, 400);
    if (!consented(user.id)) return reply({ error: "Please accept the therapist-review consent first." }, 403);

    const { data: partnerProfiles } = await admin.from("partner_profiles").select("user_id,answers,private_answers,completed_at")
      .in("user_id", (members ?? []).map((m: any) => m.user_id));
    // Profiles are filled in gradually (a quick start first, the rest later), so use whatever has been answered.
    const hasAnswers = (p: any) => p && Object.keys(p.answers ?? {}).length > 0;
    const myProfile = partnerProfiles?.find((p: any) => p.user_id === user.id && hasAnswers(p)) ?? null;

    const { data: conversation } = await admin.from("conversations").select("*")
      .eq("id", conversationId).eq("relationship_id", relationshipId).maybeSingle();
    if (!conversation || (conversation.kind === "individual" && conversation.owner_user_id !== user.id))
      return reply({ error: "Conversation not found." }, 403);
    // The shared conversation is open from day one; a partner who joins later sees what's there.

    // Always keep what the person shared, even if the AI can't answer right now.
    const { data: saved, error: insertError } = await admin.from("messages")
      .insert({ conversation_id: conversationId, relationship_id: relationshipId, author_user_id: user.id, role: "user", content })
      .select("id").single();
    if (insertError) throw insertError;
    await admin.from("conversations").update({ updated_at: new Date().toISOString() }).eq("id", conversationId);

    // Paywall hook: once both partners are linked, AI replies need an active 30-day pass (only when billing is switched on).
    if (BILLING && coupleLinked && !passActive) return reply({ saved: true, paywall: true, plan });

    const openaiKey = Deno.env.get("OPENAI_API_KEY");
    if (!openaiKey) return reply({ saved: true, error: "Your message is saved. The AI isn't switched on yet — please try again later." }, 503);

    const { data: profiles } = await admin.from("profiles").select("id,display_name").in("id", (members ?? []).map((m: any) => m.user_id));
    const nameOf = (uid: string | null) => profiles?.find((p: any) => p.id === uid)?.display_name || "Partner";

    const embedding = await embed(openaiKey, content);
    let memories: any[] = [];
    if (embedding) {
      // Private memories are only used in that person's own private conversation.
      const scopes = conversation.kind === "shared"
        ? ["shared"]
        : ["shared", member.member_role === "partner_a" ? "partner_a_private" : "partner_b_private"];
      const { data } = await admin.rpc("match_relationship_memories", {
        query_embedding: JSON.stringify(embedding), match_relationship_id: relationshipId, match_scopes: scopes, match_count: 8,
      });
      memories = data ?? [];
    }

    const { data: recent } = await admin.from("messages").select("role,content,author_user_id,created_at")
      .eq("conversation_id", conversationId).order("created_at", { ascending: false }).limit(40);
    const history = (recent ?? []).reverse().filter((m: any) => ["user", "assistant", "therapist"].includes(m.role));
    const ashwiniInThread = history.some((m: any) => m.role === "therapist");
    // Stop the AI from asking question after question.
    const lastAi = history.filter((m: any) => m.role === "assistant").slice(-2);
    const askedTwice = lastAi.length === 2 && lastAi.every((m: any) => /\?\s*$/.test(String(m.content).trim()));
    const questionNote = askedTwice ? "Your last two replies ended with questions. This reply must not ask a question: explain and reflect instead." : "";

    const partnerId = (members ?? []).find((m: any) => m.user_id !== user.id)?.user_id ?? null;
    const theirProfile = partnerProfiles?.find((p: any) => p.user_id === partnerId && hasAnswers(p));
    const shared = conversation.kind === "shared";

    // Who has spoken lately in the shared conversation, so the AI can invite the quieter partner.
    let turnNote = "";
    if (shared) {
      const recentUsers = history.filter((m: any) => m.role === "user").slice(-8);
      const counts = new Map<string, number>();
      for (const m of recentUsers) counts.set(m.author_user_id, (counts.get(m.author_user_id) ?? 0) + 1);
      if (!partnerId) {
        turnNote = `${nameOf(user.id)}'s partner hasn't joined Between Us yet; anything written here will be visible to them when they join. Help ${nameOf(user.id)} feel understood and explain their feelings back to them. Don't state the partner's view as fact.`;
      } else {
        const me = nameOf(user.id), them = nameOf(partnerId);
        const mine = counts.get(user.id) ?? 0, theirs = counts.get(partnerId) ?? 0;
        turnNote = theirs === 0
          ? `Recently only ${me} has written here; ${them} hasn't shared their side yet. Help ${me} feel understood, explain what ${me} is feeling and why, and mention you'd like to hear ${them}'s side when they're ready. No solutions yet.`
          : mine >= theirs * 2 + 1 ? `${me} has written much more than ${them} recently. Make room for ${them}, and explain ${them}'s side as carefully as ${me}'s.`
          : `Both ${me} and ${them} have been sharing. Explain each partner's view to the other and the need underneath it. Only move to a small step if both seem to feel understood or one of them asks what to do.`;
      }
    }

    // Agreements and recent daily check-ins (both are visible to both partners, so safe in either conversation).
    const { data: agreements } = await admin.from("bu_agreements").select("text,source")
      .eq("relationship_id", relationshipId).eq("status", "active").order("created_at").limit(20);
    const since = new Date(Date.now() - 3 * 864e5).toISOString().slice(0, 10);
    const { data: checkins } = await admin.from("bu_checkins").select("user_id,day,mood,note")
      .eq("relationship_id", relationshipId).gte("day", since).order("day", { ascending: false }).limit(8);
    const agreementBlock = (agreements ?? []).length
      ? "AGREEMENTS the couple have saved together (treat these as decisions they've made; refer back to them when relevant, notice gently if something seems to go against one, and never pressure them):\n" +
        agreements!.map((a: any) => `- ${a.text}${a.source === "ashwini" || a.source === "ashwini_suggested" ? " (from Ashwini)" : ""}`).join("\n")
      : "";
    const checkinBlock = (checkins ?? []).length
      ? "RECENT DAILY CHECK-INS (moods they shared with each other; use only as gentle background, don't quote them back unprompted):\n" +
        checkins!.map((c: any) => `- ${nameOf(c.user_id)}, ${c.day}: ${c.mood}${c.note ? ` — "${String(c.note).slice(0, 200)}"` : ""}`).join("\n")
      : "";
    const agreementHint = shared
      ? "If the two of them land on a clear, specific decision together, you may suggest once that they save it to their agreements board (there's a \"Save as agreement\" link under your message)."
      : "";

    // The couple story (built from everything they've done in the app) + Ashwini's approach.
    const couple = await coupleContext(admin, relationshipId, { count: 0 });

    const context = [
      couple.text,
      shared
        ? `This is the SHARED conversation${partnerId ? `: ${nameOf(user.id)} and ${nameOf(partnerId)} both read it` : ""}. Messages are prefixed with the speaker's name. The latest message is from ${nameOf(user.id)}.\n${turnNote}`
        : `This is ${nameOf(user.id)}'s optional PRIVATE conversation. Nobody else sees it except Pure Harmony's therapist, and nothing here is used in the shared conversation.${partnerId ? ` Their partner is ${nameOf(partnerId)}.` : " Their partner hasn't joined yet."}`,
      "PROFILES (use these to explain why each partner feels the way they do; refer to the match gently, never as a verdict on the relationship):\n" + profileContext({
        meName: nameOf(user.id), mine: myProfile?.answers ?? null,
        myPrivate: shared ? null : (myProfile?.private_answers ?? null),   // private notes only in their own private chat
        partnerName: partnerId ? nameOf(partnerId) : undefined, theirs: theirProfile?.answers ?? null, theirPrivate: null,
      }) + (myProfile?.completed_at ? "" : `\n(${nameOf(user.id)} has only answered part of their profile so far; don't assume anything they haven't said.)`)
        + (partnerId && !theirProfile?.completed_at ? `\n(${nameOf(partnerId)} has ${theirProfile ? "only answered part of" : "not started"} their profile yet.)` : ""),
      ashwiniInThread ? "Ashwini Rao, Pure Harmony's counsellor (a real person), has written in this conversation; her messages are marked \"Ashwini (counsellor)\". Follow her lead: support and build on what she suggested, never contradict or override her, and don't repeat what she already said. If she asked the couple to do something, help them do it." : "",
      questionNote,
      agreementBlock,
      checkinBlock,
      agreementHint,
      memories.length ? "Relevant memory from earlier conversations:\n" + memories.map((m: any) => `- ${m.memory_text}`).join("\n") : "",
    ].filter(Boolean).join("\n\n");

    const { data: style } = await admin.from("ai_settings").select("value").eq("key", "style_guide").maybeSingle();
    const instructions = CORE + "\n\nSTYLE GUIDE from Pure Harmony (follow it closely unless it conflicts with the rules above):\n" + (style?.value?.trim() || FALLBACK_STYLE);

    const input = [
      { role: "developer", content: instructions + "\n\n" + context },
      ...history.map((m: any) => m.role === "therapist"
        ? { role: "user", content: `Ashwini (counsellor): ${m.content}` }
        : {
          role: m.role,
          content: m.role === "user" && conversation.kind === "shared" ? `${nameOf(m.author_user_id)}: ${m.content}` : m.content,
        }),
    ];

    const answer = await respond(openaiKey, input, 900);
    if (!answer) return reply({ saved: true, error: "Your message is saved, but the AI couldn't reply just now. Please try again in a moment." }, 502);

    const { error: saveError } = await admin.from("messages").insert({
      conversation_id: conversationId, relationship_id: relationshipId, role: "assistant", content: answer,
      metadata: { model: MODEL, rag_memory_count: memories.length, reply_to: saved.id },
    });
    if (saveError) throw saveError;

    // Every 6th message from this person, store a concise memory in the right scope.
    const { count: userCount } = await admin.from("messages").select("id", { count: "exact", head: true })
      .eq("conversation_id", conversationId).eq("role", "user");
    if ((userCount ?? 0) % 4 === 0) {
      const source = [...history, { role: "assistant", content: answer }].slice(-14)
        .map((m: any) => `${m.role === "user" ? (conversation.kind === "shared" ? nameOf(m.author_user_id) : "Person") : m.role === "therapist" ? "Ashwini (counsellor)" : "AI"}: ${m.content}`).join("\n");
      const summary = await respond(openaiKey, [
        { role: "developer", content: "Create a concise factual memory for future relationship-support conversations. Capture recurring themes, feelings, needs, stated goals, and unresolved topics. Distinguish reported facts from interpretations. Do not diagnose or infer. Do not include advice. Keep it under 180 words." },
        { role: "user", content: source },
      ], 350);
      if (summary) {
        const vec = await embed(openaiKey, summary);
        const scope = conversation.kind === "shared" ? "shared" : (member.member_role === "partner_a" ? "partner_a_private" : "partner_b_private");
        await admin.from("relationship_memories").insert({
          relationship_id: relationshipId, scope, owner_user_id: scope === "shared" ? null : user.id,
          memory_text: summary, embedding: vec ? JSON.stringify(vec) : null,
        });
      }
    }
    await admin.from("therapist_audit_log").insert({ relationship_id: relationshipId, actor_user_id: user.id, action: "ai_conversation_message", details: { conversation_id: conversationId } });

    return reply({ reply: answer, plan });
  } catch (e) {
    console.error("between-us-chat", e);
    return reply({ error: "Something went wrong. Please try again." }, 500);
  }
});
