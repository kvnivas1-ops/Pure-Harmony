/* Between Us — Pure Harmony
 * Static client for https://pureharmony.in/between-us/ backed by Supabase.
 * Flow: sign up → confirm email (lands back here signed in) → space created → share your side →
 *       invite partner (link) → partner signs up from the link → both linked → shared conversation.
 */
const SUPABASE_URL = "https://erzsszeiijuzrnzxckge.supabase.co";
const SUPABASE_KEY = "sb_publishable_euiHRuJfigU2sPgdW5DViw_0P33Sbhv";
const CONSENT_VERSION = "2026-12-10-v3";
const APP_URL = location.origin + location.pathname; // must be in Supabase Auth → URL Configuration → Redirect URLs
const INVITE_KEY = "bu_invite";

const sb = window.supabase.createClient(SUPABASE_URL, SUPABASE_KEY, {
  auth: { flowType: "implicit", detectSessionInUrl: true, persistSession: true, autoRefreshToken: true },
});

const $ = (id) => document.getElementById(id);
const esc = (s) => String(s ?? "").replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
const fmtDate = (d) => new Date(d).toLocaleDateString(undefined, { day: "numeric", month: "short" });
const fmtTime = (d) => new Date(d).toLocaleString(undefined, { day: "numeric", month: "short", hour: "numeric", minute: "2-digit" });

const state = { user: null, summary: null, conversation: null, poll: null, authMode: "login", routing: false, recovery: false };

/* ---------- small UI helpers ---------- */
const VIEWS = ["boot-view", "auth-view", "check-email-view", "reset-view", "consent-view", "client-view", "conversation-view", "admin-view"];
function show(id) {
  VIEWS.forEach((v) => $(v).classList.toggle("hidden", v !== id));
  if (id !== "conversation-view") stopPolling();
  window.scrollTo(0, 0);
}
let toastTimer;
function toast(text, kind = "") {
  const t = $("toast");
  t.textContent = text;
  t.className = "toast " + kind;
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => t.classList.add("hidden"), 6000);
}
function busy(btn, on, label) {
  if (!btn) return;
  if (on) { btn.dataset.label = btn.textContent; btn.textContent = label || "Please wait…"; btn.disabled = true; }
  else { btn.textContent = btn.dataset.label || btn.textContent; btn.disabled = false; }
}
function signedInChrome(label) {
  $("logout").classList.remove("hidden");
  $("session-label").textContent = label || state.user?.email || "";
}

/* Call an edge function and always get a readable message back. */
async function callFn(name, body) {
  const { data, error } = await sb.functions.invoke(name, { body });
  if (!error) return { data };
  let payload = null;
  try { payload = await error.context?.clone?.().json(); } catch {}
  return { data: payload, error: payload?.error || "We couldn't reach the server. Please check your connection and try again.", code: payload?.code, status: error.context?.status };
}

/* ---------- URL handling: invite links + email link results ---------- */
const query = new URLSearchParams(location.search);
const hash = new URLSearchParams(location.hash.replace(/^#/, ""));
if (query.get("invite")) localStorage.setItem(INVITE_KEY, query.get("invite"));
state.recovery = hash.get("type") === "recovery";
const linkError = hash.get("error_description") || query.get("error_description");
const linkErrorCode = hash.get("error_code") || query.get("error_code");
if (query.toString() || linkError) history.replaceState({}, "", location.pathname + (location.hash && !linkError ? location.hash : ""));
const pendingInvite = () => localStorage.getItem(INVITE_KEY);
// Carry the invite through the confirmation email so it works even if the email is opened on another device.
const redirectUrl = () => (pendingInvite() ? `${APP_URL}?invite=${encodeURIComponent(pendingInvite())}` : APP_URL);

/* ---------- Auth screens ---------- */
function setAuthMode(mode) {
  state.authMode = mode;
  document.querySelectorAll("#auth-tabs .tab").forEach((t) => t.classList.toggle("active", t.dataset.mode === mode));
  $("auth-tabs").classList.toggle("hidden", mode === "forgot");
  $("forgot-title").classList.toggle("hidden", mode !== "forgot");
  document.querySelectorAll(".signup-only").forEach((x) => x.classList.toggle("hidden", mode !== "signup"));
  document.querySelector(".pw-field").classList.toggle("hidden", mode === "forgot");
  $("password").autocomplete = mode === "signup" ? "new-password" : "current-password";
  $("auth-submit").textContent = { login: "Sign in", signup: "Create account", forgot: "Email me a reset link" }[mode];
  $("forgot-link").classList.toggle("hidden", mode !== "login");
  $("back-to-login").classList.toggle("hidden", mode !== "forgot");
  $("auth-message").textContent = "";
}
document.querySelectorAll("#auth-tabs .tab").forEach((t) => (t.onclick = () => setAuthMode(t.dataset.mode)));
$("forgot-link").onclick = () => setAuthMode("forgot");
$("back-to-login").onclick = () => setAuthMode("login");

async function showAuth(message) {
  $("logout").classList.add("hidden");
  $("session-label").textContent = "";
  show("auth-view");
  const invite = pendingInvite();
  if (invite) {
    setAuthMode("signup");
    const { data } = await callFn("between-us-invitations", { action: "peek", invite_token: invite });
    const banner = $("invite-banner");
    banner.classList.remove("hidden");
    if (data?.valid) {
      banner.innerHTML = `<strong>${esc(data.inviter)} invited you to Between Us.</strong><span>Create your account (or sign in) to join your shared space. You'll have your own private conversation too.</span>`;
    } else {
      const why = { expired: "has expired", used: "has already been used", invalid: "isn't valid" }[data?.reason] || "couldn't be checked";
      banner.innerHTML = `<strong>This invitation ${why}.</strong><span>Ask ${esc(data?.inviter || "your partner")} to send you a new link. You can still create an account.</span>`;
      banner.classList.add("warn");
      if (data && data.reason !== undefined) localStorage.removeItem(INVITE_KEY);
    }
  } else {
    $("invite-banner").classList.add("hidden");
  }
  if (message) $("auth-message").textContent = message;
}

$("auth-form").onsubmit = async (e) => {
  e.preventDefault();
  const btn = $("auth-submit");
  const email = $("email").value.trim().toLowerCase();
  const password = $("password").value;
  const msg = (t) => ($("auth-message").textContent = t || "");
  if (!email || !/^\S+@\S+\.\S+$/.test(email)) return msg("Please enter a valid email address.");
  busy(btn, true);
  try {
    if (state.authMode === "forgot") {
      const { error } = await sb.auth.resetPasswordForEmail(email, { redirectTo: APP_URL });
      if (error) throw error;
      msg("If that email has an account, a reset link is on its way.");
      return;
    }
    if (password.length < 8) return msg("Your password needs at least 8 characters.");
    if (state.authMode === "signup") {
      const name = $("name").value.trim();
      if (!name) return msg("Please tell us your first name.");
      if (!$("consent").checked) return msg("Please tick the consent box to continue.");
      const { data, error } = await sb.auth.signUp({
        email, password,
        options: { emailRedirectTo: redirectUrl(), data: { display_name: name, consent_version: CONSENT_VERSION } },
      });
      if (error) throw error;
      if (data.user && Array.isArray(data.user.identities) && data.user.identities.length === 0) {
        setAuthMode("login");
        $("email").value = email;
        return msg("You already have an account with this email. Sign in instead.");
      }
      if (!data.session) {
        $("check-email-address").textContent = email;
        $("check-email-message").textContent = "";
        show("check-email-view");
      }
      // With a session, onAuthStateChange takes it from here.
    } else {
      const { error } = await sb.auth.signInWithPassword({ email, password });
      if (error) {
        if (/confirm/i.test(error.message)) {
          $("check-email-address").textContent = email;
          show("check-email-view");
          $("check-email-message").textContent = "Your email isn't confirmed yet. Use the link we sent, or resend it.";
          return;
        }
        throw error;
      }
    }
  } catch (err) {
    msg(/invalid login/i.test(err.message) ? "That email and password don't match. Try again or reset your password." : err.message || "Something went wrong.");
  } finally {
    busy(btn, false);
  }
};

$("resend-email").onclick = async () => {
  const btn = $("resend-email");
  busy(btn, true, "Sending…");
  const { error } = await sb.auth.resend({ type: "signup", email: $("check-email-address").textContent, options: { emailRedirectTo: redirectUrl() } });
  busy(btn, false);
  $("check-email-message").textContent = error ? error.message : "Sent again. It can take a minute to arrive.";
};
$("check-email-back").onclick = () => { setAuthMode("signup"); show("auth-view"); };

$("reset-form").onsubmit = async (e) => {
  e.preventDefault();
  const pw = $("new-password").value;
  if (pw.length < 8) return ($("reset-message").textContent = "At least 8 characters, please.");
  const { error } = await sb.auth.updateUser({ password: pw });
  if (error) return ($("reset-message").textContent = error.message);
  state.recovery = false;
  history.replaceState({}, "", location.pathname);
  toast("Password updated.");
  enterApp();
};

$("logout").onclick = async () => { await sb.auth.signOut(); };

/* ---------- Routing after sign-in ---------- */
sb.auth.onAuthStateChange((event, session) => {
  // Never await Supabase calls inside this callback (it can deadlock the auth client).
  setTimeout(() => {
    if (event === "PASSWORD_RECOVERY") { state.recovery = true; state.user = session?.user; return show("reset-view"); }
    if (event === "SIGNED_OUT") { state.user = null; state.summary = null; return showAuth(); }
    if (event === "INITIAL_SESSION" || event === "SIGNED_IN") {
      if (!session) return showAuth(linkError ? friendlyLinkError() : "");
      if (event === "SIGNED_IN" && state.user?.id === session.user.id) return; // token refresh / tab focus
      state.user = session.user;
      enterApp();
    }
  }, 0);
});

function friendlyLinkError() {
  if (linkErrorCode === "otp_expired") return "That email link has expired or was already used. If you've confirmed already, just sign in — otherwise sign in to get a fresh link.";
  return linkError;
}

async function enterApp() {
  if (state.routing) return;
  state.routing = true;
  try {
    if (state.recovery) return show("reset-view");
    const user = state.user;
    if (user.app_metadata?.role === "therapist") return await renderAdmin();

    // Join the partner's space if this person arrived from an invite link.
    const invite = pendingInvite();
    if (invite) {
      const { data, error, code } = await callFn("between-us-invitations", { action: "redeem", invite_token: invite });
      if (!error) {
        localStorage.removeItem(INVITE_KEY);
        if (!data?.already_joined) toast("You're in. You and your partner now share one space.", "good");
      } else {
        if (code || /invalid|expired|used|already/i.test(error)) localStorage.removeItem(INVITE_KEY);
        toast(error, "warn");
      }
    }

    const { data: summary, error } = await sb.rpc("bu_space_summary");
    if (error) throw error;
    if (!summary?.relationship_id) {
      if (!user.user_metadata?.consent_version) { signedInChrome(); return show("consent-view"); }
      const created = await callFn("between-us-create-space", { consent: true });
      if (created.error) throw new Error(created.error);
    }
    await renderClient();
  } catch (err) {
    console.error(err);
    signedInChrome();
    show("boot-view");
    $("boot-spinner").classList.add("hidden");
    $("boot-msg").textContent = "We couldn't open your space: " + (err.message || "unknown error") + ". Please try again.";
    $("boot-retry").classList.remove("hidden");
    $("boot-retry").onclick = () => location.reload();
  } finally {
    state.routing = false;
  }
}

$("accept-consent").onclick = async () => {
  if (!$("client-consent").checked) return ($("consent-message").textContent = "Please tick the box to continue.");
  const btn = $("accept-consent");
  busy(btn, true, "Setting up your space…");
  const { data, error } = await sb.auth.updateUser({ data: { consent_version: CONSENT_VERSION } });
  if (error) { busy(btn, false); return ($("consent-message").textContent = error.message); }
  state.user = data.user;
  // An existing member who hadn't consented yet (e.g. older account) records consent through the same server call.
  const created = await callFn("between-us-create-space", { consent: true });
  busy(btn, false);
  if (created.error) return ($("consent-message").textContent = created.error);
  enterApp();
};

/* ---------- Couple dashboard ---------- */
async function loadSummary() {
  const { data, error } = await sb.rpc("bu_space_summary");
  if (error) throw error;
  state.summary = data;
  return data;
}

async function renderClient() {
  const s = await loadSummary();
  const me = s.members.find((m) => m.is_me);
  const partner = s.members.find((m) => !m.is_me);
  if (!me.consented) return show("consent-view");
  signedInChrome(me.name);
  show("client-view");

  const linked = !!partner;
  const bothConsented = linked && partner.consented;
  const iShared = me.private_messages > 0;
  const partnerShared = linked && partner.private_messages > 0;

  $("client-title").textContent = `Hi ${me.name}.`;
  $("client-subtitle").textContent = !linked
    ? "Start with your side whenever you're ready, and invite your partner so the AI can understand you both."
    : !bothConsented ? `${partner.name} has joined. They just need to accept therapist review.`
    : `You and ${partner.name} share this space. Your private conversations stay private.`;
  $("status-pill").textContent = !linked ? (s.pending_invite ? "Invite sent" : "Waiting for your partner") : bothConsented ? "You're both here" : "Almost there";

  const steps = [
    ["Create your space", true],
    ["Share your side", iShared],
    ["Invite your partner", linked || !!s.pending_invite],
    [linked ? `${partner.name} shares their side` : "Partner shares their side", partnerShared],
    ["Talk it through together", s.shared_messages > 0],
  ];
  const current = steps.findIndex(([, done]) => !done);
  $("steps").innerHTML = steps.map(([label, done], i) => `<li class="${done ? "done" : i === current ? "current" : ""}"><span>${done ? "✓" : i + 1}</span>${esc(label)}</li>`).join("");

  $("private-copy").textContent = iShared
    ? `You've shared ${me.private_messages} message${me.private_messages === 1 ? "" : "s"}. Pick up where you left off — the AI remembers.`
    : "Talk through what's been happening. The AI listens, asks gentle follow-up questions and remembers context over time. Only you (and Ashwini) can see this.";
  $("open-private").textContent = iShared ? "Continue my conversation" : "Start with my side";
  $("open-private").onclick = () => openConversation("individual");

  renderPartnerCard(s, partner);

  $("card-shared").classList.toggle("locked", !bothConsented);
  $("open-shared").disabled = !bothConsented;
  $("shared-copy").textContent = bothConsented
    ? `A conversation you and ${partner.name} can both read. The AI helps you hear each other — without revealing what either of you said privately.`
    : "Opens once your partner has joined. Until then, your private conversation is the best place to start.";
  $("open-shared").onclick = () => openConversation("shared");

  renderPlan();
}

function inviteMessage(link) {
  const name = state.summary.members.find((m) => m.is_me).name;
  return `${name} has invited you to Between Us by Pure Harmony — a private space where we can each share our side and talk things through, with support from counsellor Ashwini Rao.\n\nJoin here: ${link}`;
}

function renderPartnerCard(s, partner) {
  const body = $("partner-body");
  if (partner) {
    body.innerHTML = `<h2>${esc(partner.name)} is here</h2>
      <p class="muted">Joined ${fmtDate(partner.joined_at)}. ${partner.consented ? "" : "Waiting for them to accept therapist review. "}
      ${partner.private_messages > 0 ? `They've started sharing their side${partner.last_active_at ? ` (last active ${fmtDate(partner.last_active_at)})` : ""}.` : "They haven't started their side yet — a gentle nudge can help."}</p>
      ${partner.private_messages > 0 ? "" : `<button class="secondary" id="nudge" type="button">Send a nudge on WhatsApp</button>`}`;
    const nudge = $("nudge");
    if (nudge) nudge.onclick = () => window.open("https://wa.me/?text=" + encodeURIComponent(`I've started sharing my side on Between Us. Whenever you're ready, add yours: ${APP_URL}`), "_blank");
    return;
  }
  const saved = JSON.parse(localStorage.getItem("bu_last_invite_" + s.relationship_id) || "null");
  const pending = s.pending_invite;
  const link = saved && pending && new Date(saved.expires_at).getTime() === new Date(pending.expires_at).getTime() ? saved.link : null;
  body.innerHTML = `<h2>Invite your partner</h2>
    <p class="muted">They get their own private conversation, and you'll share one space. The link works once and links their account to yours.</p>
    ${pending ? `<p class="muted small">Invite sent ${fmtDate(pending.created_at)} · expires ${fmtDate(pending.expires_at)}</p>` : ""}
    <div id="invite-share" class="invite-share ${link ? "" : "hidden"}"></div>
    <button class="${pending ? "text-btn" : "primary"}" id="create-invite" type="button">${pending ? (link ? "Create a fresh link" : "Lost the link? Create a new one") : "Create invite link"}</button>`;
  if (link) renderShare(link);
  $("create-invite").onclick = async () => {
    const btn = $("create-invite");
    busy(btn, true, "Creating link…");
    const { data, error } = await callFn("between-us-invitations", { action: "create" });
    busy(btn, false);
    if (error) return toast(error, "warn");
    const newLink = `${APP_URL}?invite=${encodeURIComponent(data.invite_token)}`;
    localStorage.setItem("bu_last_invite_" + s.relationship_id, JSON.stringify({ link: newLink, expires_at: data.expires_at }));
    await renderClient();
    toast("Invite link ready. Send it to your partner.", "good");
  };
}

function renderShare(link) {
  const box = $("invite-share");
  const text = inviteMessage(link);
  box.innerHTML = `<input readonly value="${esc(link)}" aria-label="Invite link">
    <div class="share-row">
      <button class="primary" id="share-copy" type="button">Copy link</button>
      <a class="secondary btn" target="_blank" rel="noopener" href="https://wa.me/?text=${encodeURIComponent(text)}">WhatsApp</a>
      <a class="secondary btn" href="mailto:?subject=${encodeURIComponent("Join me on Between Us")}&body=${encodeURIComponent(text)}">Email</a>
      ${navigator.share ? `<button class="secondary" id="share-native" type="button">More…</button>` : ""}
    </div>`;
  box.classList.remove("hidden");
  $("share-copy").onclick = async () => {
    try { await navigator.clipboard.writeText(link); toast("Link copied.", "good"); }
    catch { box.querySelector("input").select(); toast("Press Ctrl/Cmd+C to copy."); }
  };
  const native = $("share-native");
  if (native) native.onclick = () => navigator.share({ title: "Between Us", text }).catch(() => {});
}

async function renderPlan() {
  const card = $("plan-card");
  const { data } = await callFn("between-us-chat", { action: "plan", relationship_id: state.summary.relationship_id });
  const plan = data?.plan;
  if (!plan || !plan.billing_enabled) {
    card.innerHTML = `<div><p class="eyebrow">YOUR PLAN</p><h3>Free while we're in beta</h3><p class="muted small">Everything is open while we test with our first couples. Later, Between Us will be a simple monthly pass for the two of you — pay only for the months you use it, and your history stays here if you take a break.</p></div><span class="pill">Beta</span>`;
    return;
  }
  card.innerHTML = plan.pass_active
    ? `<div><p class="eyebrow">YOUR PLAN</p><h3>Pass active until ${fmtDate(plan.active_until)}</h3><p class="muted small">No auto-renewal. Come back any month — everything you've shared stays here.</p></div><span class="pill">Active</span>`
    : `<div><p class="eyebrow">YOUR PLAN</p><h3>${esc(plan.label)} for the two of you</h3><p class="muted small">Sharing your side is always free. A pass unlocks AI replies once you're both here. No auto-renewal, and your history stays if you skip a month.</p></div><button class="primary" type="button" disabled>Payments coming soon</button>`;
}

/* ---------- Conversations ---------- */
async function openConversation(kind) {
  const s = await loadSummary();
  let id = kind === "shared" ? s.shared_conversation_id : s.my_conversation_id;
  if (!id && kind === "shared") {
    const { data, error } = await sb.from("conversations").insert({ relationship_id: s.relationship_id, kind: "shared", title: "Together" }).select("id").single();
    if (data) id = data.id;
    else if (error) id = (await loadSummary()).shared_conversation_id; // partner created it at the same moment
  }
  if (!id) return toast("We couldn't open that conversation. Please refresh.", "warn");
  const partner = s.members.find((m) => !m.is_me);
  state.conversation = { id, kind };
  show("conversation-view");
  $("paywall").classList.add("hidden");
  $("conversation-eyebrow").textContent = kind === "shared" ? "SHARED SPACE" : "YOUR PRIVATE SPACE";
  $("conversation-title").textContent = kind === "shared" ? `You, ${partner?.name || "your partner"} and Between Us` : "Your side";
  $("conversation-note").textContent = kind === "shared"
    ? `${partner?.name || "Your partner"} can read everything here. Your private conversations stay private.`
    : `Only you and Ashwini can read this.${partner ? ` ${partner.name} can't.` : ""}`;
  $("chat-input").placeholder = kind === "shared" ? "Write something for both of you…" : "Tell me what's on your mind…";
  await loadMessages();
  if (kind === "shared") state.poll = setInterval(() => !document.hidden && loadMessages(true), 7000);
  $("chat-input").focus();
}
function stopPolling() { clearInterval(state.poll); state.poll = null; }

let lastRender = "";
async function loadMessages(quiet) {
  const { data, error } = await sb.from("messages").select("id,role,content,author_user_id,created_at").eq("conversation_id", state.conversation.id).order("created_at");
  if (error) { if (!quiet) toast(error.message, "warn"); return; }
  const names = Object.fromEntries((state.summary?.members || []).map((m) => [m.user_id, m.name]));
  const shared = state.conversation.kind === "shared";
  const html = (data || []).map((m) => {
    const mine = m.role === "user" && m.author_user_id === state.user.id;
    const who = m.role === "assistant" ? "Between Us" : mine ? "You" : names[m.author_user_id] || "Partner";
    const cls = m.role === "assistant" ? "assistant" : mine ? "user" : "partner";
    return `<div class="bubble ${cls}">${shared || m.role === "assistant" ? `<span class="who">${esc(who)}</span>` : ""}${esc(m.content)}</div>`;
  }).join("") || `<div class="empty-chat"><p>${shared ? "This is your shared space. Try starting with something you appreciate about each other, then the thing you'd like to work on." : "Start wherever feels right — what's been on your mind lately?"}</p></div>`;
  if (html === lastRender && quiet) return;
  lastRender = html;
  const log = $("chat-log");
  const atBottom = log.scrollHeight - log.scrollTop - log.clientHeight < 80;
  log.innerHTML = html;
  if (!quiet || atBottom) log.scrollTop = log.scrollHeight;
}

$("back-home").onclick = () => { state.conversation = null; renderClient(); };

$("chat-input").addEventListener("keydown", (e) => {
  if (e.key === "Enter" && !e.shiftKey && !e.isComposing && window.matchMedia("(min-width: 761px)").matches) {
    e.preventDefault();
    $("chat-form").requestSubmit();
  }
});

$("chat-form").onsubmit = async (e) => {
  e.preventDefault();
  const input = $("chat-input");
  const message = input.value.trim();
  if (!message || !state.conversation) return;
  const btn = $("chat-form").querySelector("button");
  input.value = "";
  input.disabled = btn.disabled = true;
  const log = $("chat-log");
  log.querySelector(".empty-chat")?.remove();
  log.insertAdjacentHTML("beforeend", `<div class="bubble user">${state.conversation.kind === "shared" ? '<span class="who">You</span>' : ""}${esc(message)}</div><div class="bubble assistant thinking" id="thinking"><span class="dots"><i></i><i></i><i></i></span></div>`);
  log.scrollTop = log.scrollHeight;
  try {
    const { data, error } = await callFn("between-us-chat", { relationship_id: state.summary.relationship_id, conversation_id: state.conversation.id, message });
    $("thinking")?.remove();
    if (data?.paywall) showPaywall(data.plan);
    if (error) {
      if (!data?.saved) input.value = message; // nothing was saved — give the text back
      toast(error, "warn");
    }
    await loadMessages();
  } finally {
    $("thinking")?.remove();
    input.disabled = btn.disabled = false;
    input.focus();
  }
};

function showPaywall(plan) {
  const p = $("paywall");
  p.innerHTML = `<strong>Your message is saved.</strong><p>AI replies for couples need a 30-day pass (${esc(plan?.label || "")}). No auto-renewal, and everything you've shared stays here.</p><button class="primary" type="button" disabled>Payments coming soon</button>`;
  p.classList.remove("hidden");
}

/* ---------- Therapist workspace ---------- */
async function renderAdmin() {
  const name = state.user.user_metadata?.display_name || "Ashwini";
  signedInChrome(`${name} · Therapist`);
  $("admin-hello").textContent = `Good to see you, ${name}.`;
  show("admin-view");
  await loadAdmin();
}
$("refresh-admin").onclick = () => loadAdmin();

async function loadAdmin() {
  const { data, error } = await sb.rpc("bu_therapist_overview");
  if (error) { $("couple-list").innerHTML = `<p class="notice">${esc(error.message)}</p>`; return; }
  const list = data || [];
  $("stat-couples").textContent = list.length;
  $("stat-pending").textContent = list.filter((x) => (x.partners || []).length < 2).length;
  $("stat-active").textContent = list.filter((x) => (x.partners || []).length === 2).length;
  $("couple-list").innerHTML = list.map((r) => {
    const names = (r.partners || []).map((p) => p.name).join(" & ") + ((r.partners || []).length < 2 ? " (partner not joined)" : "");
    return `<button class="couple-item" data-id="${r.relationship_id}" type="button"><strong>${esc(names)}</strong><small>${r.message_count} messages · ${r.last_message_at ? "active " + fmtDate(r.last_message_at) : "started " + fmtDate(r.created_at)}</small></button>`;
  }).join("") || '<p class="muted">No couples yet.</p>';
  document.querySelectorAll(".couple-item").forEach((b) => (b.onclick = () => openAdminRelationship(list.find((r) => r.relationship_id === b.dataset.id), b)));
}

async function openAdminRelationship(rel, button) {
  document.querySelectorAll(".couple-item").forEach((x) => x.classList.toggle("active", x === button));
  const partners = rel.partners || [];
  const nameOf = (uid) => partners.find((p) => p.user_id === uid)?.name || "Partner";
  const { data: convos } = await sb.from("conversations").select("id,kind,owner_user_id,created_at").eq("relationship_id", rel.relationship_id).order("kind");
  const { data: msgs } = await sb.from("messages").select("conversation_id,role,content,author_user_id,created_at").eq("relationship_id", rel.relationship_id).order("created_at");
  $("admin-empty").classList.add("hidden");
  $("admin-conversation").classList.remove("hidden");
  $("admin-couple-title").textContent = partners.map((p) => p.name).join(" & ");
  $("admin-couple-meta").innerHTML = partners.map((p) => `${esc(p.name)} · ${esc(p.email || "")} · joined ${fmtDate(p.joined_at)}`).join("<br>");
  let html = "";
  for (const c of convos || []) {
    const items = (msgs || []).filter((m) => m.conversation_id === c.id);
    html += `<div class="thread"><h3>${c.kind === "shared" ? "Shared conversation" : `${esc(nameOf(c.owner_user_id))} · private`} <small>${items.filter((m) => m.role === "user").length} messages</small></h3>`;
    html += items.map((m) => `<div class="admin-message ${m.role === "assistant" ? "ai" : ""}"><span class="meta">${m.role === "assistant" ? "Between Us AI" : esc(nameOf(m.author_user_id))} · ${fmtTime(m.created_at)}</span>${esc(m.content)}</div>`).join("") || '<p class="muted small">Nothing yet.</p>';
    html += "</div>";
  }
  $("admin-threads").innerHTML = html || '<p class="muted">No conversations yet.</p>';
  await sb.from("therapist_audit_log").insert({ relationship_id: rel.relationship_id, actor_user_id: state.user.id, action: "therapist_opened_relationship", details: {} });
}

// Refresh the dashboard when someone comes back to the tab (e.g. after sending the invite).
document.addEventListener("visibilitychange", () => {
  if (!document.hidden && state.user && !$("client-view").classList.contains("hidden")) renderClient().catch(() => {});
});
