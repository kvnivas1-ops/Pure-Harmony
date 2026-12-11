import "jsr:@supabase/functions-js/edge-runtime.d.ts";
import { createClient } from "npm:@supabase/supabase-js@2";
import { cleanAnswers, matchProfiles, QUESTION_VERSION, QUESTIONS, SECTIONS } from "./profile.ts";

// Actions: questions | get | save | match
// Deploy with ../_shared/profile.ts uploaded as ./profile.ts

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

Deno.serve(async (req: Request) => {
  if (req.method === "OPTIONS") return new Response("ok", { headers: cors });
  try {
    const body = await req.json().catch(() => ({}));
    if (body.action === "questions") return reply({ version: QUESTION_VERSION, sections: SECTIONS, questions: QUESTIONS });

    const admin = createClient(Deno.env.get("SUPABASE_URL")!, serviceKey(), { auth: { persistSession: false } });
    const auth = req.headers.get("Authorization") ?? "";
    const jwt = auth.startsWith("Bearer ") ? auth.slice(7) : "";
    const { data: ud } = jwt ? await admin.auth.getUser(jwt) : { data: { user: null } };
    const user = ud?.user;
    if (!user) return reply({ error: "Please sign in again." }, 401);

    if (body.action === "get") {
      const { data } = await admin.from("partner_profiles").select("answers,private_answers,completed_at").eq("user_id", user.id).maybeSingle();
      return reply({ profile: data ?? null });
    }

    if (body.action === "save") {
      const { answers, priv, missing } = cleanAnswers(body.answers ?? {});
      const complete = body.complete === true;
      if (complete && missing.length) return reply({ error: "A few questions still need an answer.", missing }, 400);
      const { data: existing } = await admin.from("partner_profiles").select("completed_at").eq("user_id", user.id).maybeSingle();
      const row = {
        user_id: user.id, answers, private_answers: priv, question_version: QUESTION_VERSION, updated_at: new Date().toISOString(),
        completed_at: complete ? (existing?.completed_at ?? new Date().toISOString()) : (existing?.completed_at ?? null),
      };
      const { error } = await admin.from("partner_profiles").upsert(row);
      if (error) throw error;
      return reply({ saved: true, complete: !!row.completed_at, missing });
    }

    if (body.action === "match") {
      // Partners see their own space's match; the therapist can ask for any space she's allowed to view.
      const isTherapist = user.app_metadata?.role === "therapist";
      let rid = String(body.relationship_id ?? "");
      if (!isTherapist || !rid) {
        const { data: m } = await admin.from("relationship_members").select("relationship_id").eq("user_id", user.id).maybeSingle();
        if (!m) return reply({ error: "No relationship space yet." }, 404);
        rid = m.relationship_id;
      }
      const { data: members } = await admin.from("relationship_members").select("user_id,member_role").eq("relationship_id", rid).order("member_role");
      if (!members?.length) return reply({ error: "Space not found." }, 404);
      if (isTherapist && !members.some((m: any) => m.user_id === user.id)) {
        const { data: consents } = await admin.from("therapist_consents").select("user_id").eq("relationship_id", rid).eq("accepted", true);
        if (!members.every((m: any) => (consents ?? []).some((c: any) => c.user_id === m.user_id))) return reply({ error: "Not available." }, 403);
      }
      const ids = members.map((m: any) => m.user_id);
      const { data: profs } = await admin.from("partner_profiles").select("user_id,answers,private_answers,completed_at").in("user_id", ids);
      const { data: names } = await admin.from("profiles").select("id,display_name").in("id", ids);
      const nameOf = (id: string) => names?.find((n: any) => n.id === id)?.display_name || "Partner";
      // From a partner's point of view, "me" is the caller; for the therapist, partner A comes first.
      const order = isTherapist && !ids.includes(user.id) ? ids : [user.id, ...ids.filter((i: string) => i !== user.id)];
      const done = (id: string) => profs?.find((p: any) => p.user_id === id && p.completed_at);
      const people = order.map((id: string) => ({ user_id: id, name: nameOf(id), done: !!done(id) }));
      if (order.length < 2 || !done(order[0]) || !done(order[1])) return reply({ ready: false, people });
      const a = done(order[0]).answers, b = done(order[1]).answers;
      const match = matchProfiles(a, b, people[0].name, people[1].name);
      const result: any = { ready: true, people, match };
      if (isTherapist) result.private = Object.fromEntries(order.map((id: string) => [id, done(id).private_answers]));
      return reply(result);
    }

    return reply({ error: "Unknown action." }, 400);
  } catch (e) {
    console.error("between-us-profile", e);
    return reply({ error: "Something went wrong saving your profile. Please try again." }, 500);
  }
});
