import "jsr:@supabase/functions-js/edge-runtime.d.ts";
import { createClient } from "npm:@supabase/supabase-js@2";
import { refreshMemory } from "./couple.ts";
// Deploy with ../_shared/couple.ts and ../_shared/profile.ts uploaded as ./couple.ts and ./profile.ts
// Rebuilds a couple's memory (embeddings + couple story). Called by the app when a member opens it or does
// something meaningful, and by Ashwini from her dashboard. Cheap when nothing has changed.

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
    const admin = createClient(Deno.env.get("SUPABASE_URL")!, serviceKey(), { auth: { persistSession: false } });
    const auth = req.headers.get("Authorization") ?? "";
    const jwt = auth.startsWith("Bearer ") ? auth.slice(7) : "";
    const { data: ud } = jwt ? await admin.auth.getUser(jwt) : { data: { user: null } };
    const user = ud?.user;
    if (!user) return reply({ error: "Please sign in again." }, 401);
    const key = Deno.env.get("OPENAI_API_KEY");
    if (!key) return reply({ error: "The AI isn't switched on yet." }, 503);
    const body = await req.json().catch(() => ({}));

    let rid: string | null = null, force = false;
    if (user.app_metadata?.role === "therapist" && body.relationship_id) {
      rid = String(body.relationship_id); force = !!body.force;
      const { data: ok } = await admin.from("therapist_consents").select("user_id").eq("relationship_id", rid).eq("accepted", true);
      const { data: mem } = await admin.from("relationship_members").select("user_id").eq("relationship_id", rid);
      if (!mem?.length || !mem.every((m: any) => (ok ?? []).some((c: any) => c.user_id === m.user_id))) return reply({ error: "No consent." }, 403);
    } else {
      const { data: me } = await admin.from("relationship_members").select("relationship_id").eq("user_id", user.id).maybeSingle();
      if (!me) return reply({ error: "No relationship space." }, 403);
      rid = me.relationship_id;
    }
    const out = await refreshMemory(admin, rid!, key, force);
    return reply(out);
  } catch (e) {
    console.error("between-us-memory", e);
    return reply({ error: "Something went wrong." }, 500);
  }
});
