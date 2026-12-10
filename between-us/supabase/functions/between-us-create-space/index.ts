import "jsr:@supabase/functions-js/edge-runtime.d.ts";
import { createClient } from "npm:@supabase/supabase-js@2";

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
    const { data } = jwt ? await admin.auth.getUser(jwt) : { data: { user: null } };
    const user = data?.user;
    if (!user) return reply({ error: "Please sign in again." }, 401);
    if (!user.email_confirmed_at) return reply({ error: "Please confirm your email address first." }, 403);

    const body = await req.json().catch(() => ({}));
    // The app only calls this after the consent step (sign-up checkbox or consent screen).
    const consent = body.consent !== false;
    if (!consent) return reply({ error: "Please accept the therapist-review consent to continue." }, 400);

    const { data: result, error } = await admin.rpc("bu_create_space", {
      p_user: user.id,
      p_consent_version: String(user.user_metadata?.consent_version ?? "2026-12-10-v3"),
    });
    if (error) throw error;
    return reply(result);
  } catch (e) {
    console.error("between-us-create-space", e);
    return reply({ error: "We couldn't create your space. Please try again." }, 500);
  }
});
