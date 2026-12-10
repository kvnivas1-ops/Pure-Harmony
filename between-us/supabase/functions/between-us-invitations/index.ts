import "jsr:@supabase/functions-js/edge-runtime.d.ts";
import { createClient } from "npm:@supabase/supabase-js@2";

// Deployed with verify_jwt = false so the invite landing page can "peek" before sign-in.
// Every other action authenticates the caller itself.

const cors = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type",
  "Access-Control-Allow-Methods": "POST, OPTIONS",
};
const reply = (body: unknown, status = 200) =>
  new Response(JSON.stringify(body), { status, headers: { ...cors, "Content-Type": "application/json" } });
const hash = async (s: string) =>
  Array.from(new Uint8Array(await crypto.subtle.digest("SHA-256", new TextEncoder().encode(s))))
    .map((b) => b.toString(16).padStart(2, "0")).join("");

function serviceKey() {
  const legacy = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY");
  if (legacy) return legacy;
  try { return JSON.parse(Deno.env.get("SUPABASE_SECRET_KEYS") ?? "{}").default ?? ""; } catch { return ""; }
}

const REDEEM_ERRORS: Record<string, [string, number]> = {
  invite_invalid: ["This invitation link isn't valid. Ask your partner to send a new one.", 404],
  invite_expired: ["This invitation has expired. Ask your partner to create a new link.", 410],
  invite_used: ["This invitation has already been used.", 409],
  invite_own: ["This is the invite you created. Send it to your partner — they need to open it from their own account.", 403],
  invite_full: ["This relationship space already has two partners.", 409],
  already_linked: ["Your account is already connected to a partner in another space.", 409],
};

Deno.serve(async (req: Request) => {
  if (req.method === "OPTIONS") return new Response("ok", { headers: cors });
  if (req.method !== "POST") return reply({ error: "Method not allowed." }, 405);
  try {
    const url = Deno.env.get("SUPABASE_URL")!;
    const admin = createClient(url, serviceKey(), { auth: { persistSession: false } });
    const body = await req.json().catch(() => ({}));
    const action = String(body.action ?? "");

    // Public: show who sent the invite, before the partner signs in.
    if (action === "peek") {
      const raw = String(body.invite_token ?? "");
      if (!raw) return reply({ valid: false, reason: "missing" });
      const { data: inv } = await admin.from("relationship_invitations")
        .select("created_by,expires_at,redeemed_at,relationship_id").eq("token_hash", await hash(raw)).maybeSingle();
      if (!inv) return reply({ valid: false, reason: "invalid" });
      const { data: prof } = await admin.from("profiles").select("display_name").eq("id", inv.created_by).maybeSingle();
      const inviter = prof?.display_name || "Your partner";
      if (inv.redeemed_at) return reply({ valid: false, reason: "used", inviter });
      if (new Date(inv.expires_at) < new Date()) return reply({ valid: false, reason: "expired", inviter });
      return reply({ valid: true, inviter });
    }

    const auth = req.headers.get("Authorization") ?? "";
    const jwt = auth.startsWith("Bearer ") ? auth.slice(7) : "";
    const { data: userData } = jwt ? await admin.auth.getUser(jwt) : { data: { user: null } };
    const user = userData?.user;
    if (!user) return reply({ error: "Please sign in again." }, 401);

    if (action === "create") {
      const { data: member } = await admin.from("relationship_members")
        .select("relationship_id,member_role").eq("user_id", user.id).maybeSingle();
      if (!member) return reply({ error: "Create your space before inviting your partner." }, 409);
      const rid = member.relationship_id;
      const { count } = await admin.from("relationship_members").select("user_id", { count: "exact", head: true }).eq("relationship_id", rid);
      if ((count ?? 0) >= 2) return reply({ error: "Your partner has already joined." }, 409);
      // Only the newest link works.
      await admin.from("relationship_invitations").update({ expires_at: new Date().toISOString() })
        .eq("relationship_id", rid).is("redeemed_at", null);
      const raw = crypto.randomUUID().replaceAll("-", "") + crypto.randomUUID().replaceAll("-", "");
      const expires = new Date(Date.now() + 14 * 86400000).toISOString();
      const { error } = await admin.from("relationship_invitations")
        .insert({ relationship_id: rid, created_by: user.id, token_hash: await hash(raw), expires_at: expires });
      if (error) throw error;
      return reply({ invite_token: raw, expires_at: expires });
    }

    if (action === "redeem") {
      const raw = String(body.invite_token ?? "");
      if (!raw) return reply({ error: "The invitation link is incomplete." }, 400);
      const consent = body.consent === true || !!user.user_metadata?.consent_version;
      const { data, error } = await admin.rpc("bu_redeem_invite", {
        p_user: user.id,
        p_token_hash: await hash(raw),
        p_consent_version: consent ? String(user.user_metadata?.consent_version ?? "2026-12-10-v3") : null,
      });
      if (error) {
        const key = Object.keys(REDEEM_ERRORS).find((k) => error.message?.includes(k));
        if (key) return reply({ error: REDEEM_ERRORS[key][0], code: key }, REDEEM_ERRORS[key][1]);
        throw error;
      }
      return reply(data);
    }

    return reply({ error: "Unknown action." }, 400);
  } catch (e) {
    console.error("between-us-invitations", e);
    return reply({ error: "Something went wrong with the invitation. Please try again." }, 500);
  }
});
