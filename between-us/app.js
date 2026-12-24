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
const VIEWS = ["boot-view", "auth-view", "check-email-view", "paused-view", "reset-view", "consent-view", "profile-view", "match-view", "client-view", "conversation-view", "tool-view", "admin-view", "goodnight-view"];
function show(id) {
  $("public-landing")?.classList.toggle("hidden", id !== "public-landing");
  VIEWS.forEach((v) => $(v).classList.toggle("hidden", v !== id));
  document.body.classList.toggle("in-chat", id === "conversation-view");
  if (id !== "conversation-view") stopPolling();
  window.updateNavInstall?.();
  window.scrollTo(0, 0);
}
function openBetweenUsAuth(mode) { setAuthMode(mode); show("auth-view"); }
document.querySelectorAll("[data-start]").forEach((b) => b.addEventListener("click", () => openBetweenUsAuth("signup")));
document.querySelectorAll("[data-signin]").forEach((b) => b.addEventListener("click", () => openBetweenUsAuth("login")));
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
  const invite = pendingInvite();
  // Public visitors should see the SEO landing page. Only open auth directly
  // when they follow an invite link or need to see an auth/link error.
  if (!invite && !message) {
    $("invite-banner").classList.add("hidden");
    setAuthMode("login");
    show("public-landing");
    return;
  }
  show("auth-view");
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
        waitForConfirmation(email, password);
      }
      // With a session, onAuthStateChange takes it from here.
    } else {
      const { error } = await sb.auth.signInWithPassword({ email, password });
      if (error) {
        if (/confirm/i.test(error.message)) {
          $("check-email-address").textContent = email;
          show("check-email-view");
          $("check-email-message").textContent = "Your email isn't confirmed yet. Use the link we sent, or resend it.";
          waitForConfirmation(email, password);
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
$("check-email-back").onclick = () => { stopWaiting(); setAuthMode("signup"); show("auth-view"); };

// While "Check your inbox" is open, quietly try signing in every few seconds. As soon as the link
// has been tapped (on this device or another one), this tab signs in and goes straight to the quick start.
// The password stays in memory only, and only while this screen is showing.
const wait = { timer: null, creds: null, until: 0 };
function stopWaiting() { clearTimeout(wait.timer); wait.timer = null; wait.creds = null; }
async function tryConfirmedSignIn() {
  if (!wait.creds || $("check-email-view").classList.contains("hidden") || Date.now() > wait.until) return stopWaiting();
  if (!document.hidden) {
    const { error } = await sb.auth.signInWithPassword(wait.creds);
    if (!error) return stopWaiting(); // onAuthStateChange takes it from here
    if (!/confirm/i.test(error.message)) return stopWaiting(); // wrong password, rate limit etc.: leave it to the person
  }
  wait.timer = setTimeout(tryConfirmedSignIn, 12000);
}
function waitForConfirmation(email, password) {
  stopWaiting();
  wait.creds = { email, password };
  wait.until = Date.now() + 30 * 60 * 1000;
  wait.timer = setTimeout(tryConfirmedSignIn, 12000);
}
// Coming back to this tab after tapping the link elsewhere: check straight away.
document.addEventListener("visibilitychange", () => {
  if (!document.hidden && wait.creds) { clearTimeout(wait.timer); tryConfirmedSignIn(); }
});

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
    if (summary?.suspended_at) { signedInChrome(); return show("paused-view"); }
    // First stop for a new member: a three-tap quick start (under a minute). The rest of the profile is
    // asked for later, a section at a time, from the home screen.
    const fresh = await loadSummary();
    if (!fresh.members.find((m) => m.is_me)?.profile_done && !user.user_metadata?.quick_start && !state.profilePrompted) {
      state.profilePrompted = true;
      return await openProfile("quick");
    }
    // Home is "Our space"; the shared conversation is one tap away from there.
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
  if (s.suspended_at) { signedInChrome(me?.name); return show("paused-view"); }
  if (!me.consented) return show("consent-view");
  signedInChrome(me.name);
  show("client-view");

  const linked = !!partner;
  const sharedStarted = s.shared_messages > 0;

  $("client-title").textContent = `Hi ${me.name}.`;
  $("client-subtitle").textContent = !linked
    ? "Start in your shared conversation whenever you're ready. Invite your partner so you can hear each other's side."
    : `You and ${partner.name} share this space. Your private spaces stay private.`;
  $("status-pill").textContent = !linked ? (s.pending_invite ? "Invite sent" : "Waiting for your partner") : "You're both here";

  const steps = [
    ["Invite your partner", linked || !!s.pending_invite, "invite"],
    [linked ? `${partner.name} joins` : "Partner joins", linked, "invite"],
    ["Talk it through together", sharedStarted, "shared"],
    ["Add to home screen", !!me.installed, "install"],
    ["Help Ashwini AI know you", me.profile_done, "profile"],
  ];
  const current = steps.findIndex(([, done]) => !done);
  // Once onboarding is complete, the checklist (and partner card) step aside to save space.
  const onboarded = current === -1;
  $("steps").classList.toggle("hidden", onboarded);
  $("card-partner").classList.toggle("hidden", onboarded);
  $("status-pill").classList.toggle("hidden", onboarded);
  $("steps").innerHTML = steps.map(([label, done, act], i) => `<li class="${done ? "done" : i === current ? "current" : ""}"${done ? "" : ` data-act="${act}" role="button" tabindex="0"`}><span>${done ? "✓" : i + 1}</span>${esc(label)}</li>`).join("");
  $("steps").querySelectorAll("[data-act]").forEach((li) => {
    const go = () => {
      const act = li.dataset.act;
      if (act === "shared") return openConversation("shared");
      if (act === "profile") return openNextProfileSection();
      if (act === "invite" && window.showPartnerCard) return window.showPartnerCard();
      const el = $(act === "invite" ? "card-partner" : "card-install");
      if (el && !el.classList.contains("hidden")) el.scrollIntoView({ behavior: "smooth", block: "center" });
    };
    li.onclick = go;
    li.onkeydown = (e) => { if (e.key === "Enter" || e.key === " ") { e.preventDefault(); go(); } };
  });

  $("shared-title").textContent = sharedStarted ? "Continue your shared conversation" : "Start your shared conversation";
  $("shared-copy").textContent = linked
    ? `You and ${partner.name}, with Ashwini AI replying and the real Ashwini monitoring it.`
    : "With Ashwini AI replying and the real Ashwini monitoring it. Your partner sees it when they join.";
  $("open-shared").onclick = () => openConversation("shared");

  $("private-copy").textContent = `A space to think things through on your own before bringing something up together. Nothing here is shared with ${linked ? partner.name : "your partner"} or used in your shared conversation. Only Ashwini can review it.`;
  $("open-private").textContent = me.private_messages > 0 ? "Continue privately" : "Open my private space";
  $("open-private").onclick = () => openConversation("individual");

  renderProfileCard(me, partner);
  renderPartnerCard(s, partner);
  renderToday(partner);
  renderAgreements();
  window.renderToolsDashboard?.(s, me, partner);
  window.renderGoodnight?.(s, partner);
  window.afterClientRender?.();

  renderPlan();
}

async function renderProfileCard(me, partner) {
  const body = $("profile-body");
  if (!me.profile_done) {
    // A gentle nudge: one short section at a time, instead of the whole profile up front.
    body.innerHTML = `<h2>Help Ashwini AI know you</h2><p class="muted small">Loading…</p>`;
    let prog;
    try { prog = await profileProgress(); } catch { prog = null; }
    if (!prog) { body.innerHTML = `<h2>Help Ashwini AI know you</h2><p class="muted">A few short sections, about 30 seconds each.</p><button class="primary" id="go-profile" type="button">Continue</button>`; $("go-profile").onclick = () => openProfile(); return; }
    const { done, total, next } = prog;
    body.innerHTML = `<h2>Help Ashwini AI know you</h2>
      <p class="muted">The more she knows, the more her answers fit you${partner ? `, and finishing unlocks your match with ${esc(partner.name)}` : ""}. About 30 seconds a section.</p>
      <div class="love-foot"><span class="progress"><i style="width:${Math.round((done / total) * 100)}%"></i></span><small>${done} of ${total} sections</small></div>
      ${next ? `<button class="primary" id="go-section" type="button">Next: ${esc(next.title)}</button>` : ""}
      <button class="text-btn" id="go-profile" type="button">${done ? "See all sections" : "Do them all now"}</button>`;
    if (next) $("go-section").onclick = () => openProfile("section", next.id);
    $("go-profile").onclick = () => openProfile();
    return;
  } else if (!partner) {
    body.innerHTML = `<h2>Profile done ✓</h2><p class="muted">Once your partner joins and fills in theirs, you'll both see how you match: where you're in sync, and what's worth talking about.</p><button class="text-btn" id="go-profile" type="button">Edit my answers</button>`;
  } else if (!partner.profile_done) {
    body.innerHTML = `<h2>Waiting for ${esc(partner.name)}</h2><p class="muted">Your match unlocks when ${esc(partner.name)} finishes their profile.</p><button class="secondary" id="nudge-profile" type="button">Nudge on WhatsApp</button><button class="text-btn" id="go-profile" type="button">Edit my answers</button>`;
    $("nudge-profile").onclick = () => window.open("https://wa.me/?text=" + encodeURIComponent(`I've done my Between Us profile. Fill in yours so we can see how we match: ${APP_URL}`), "_blank");
  } else {
    body.innerHTML = `<h2>Your match is ready</h2><p class="muted">See where you and ${esc(partner.name)} are in sync, and the differences worth talking about.</p><button class="primary" id="go-match" type="button">See our match</button><button class="text-btn" id="go-profile" type="button">Edit my answers</button>`;
    $("go-match").onclick = openMatch;
  }
  $("go-profile").onclick = () => openProfile();
}

/* ---------- Profile questionnaire ---------- */
let QBANK = null;
async function loadQuestions() {
  if (QBANK) return QBANK;
  const { data, error } = await callFn("between-us-profile", { action: "questions" });
  if (error) throw new Error(error);
  QBANK = data;
  return QBANK;
}

// Three taps for the quick start: enough context for a good first reply. Everything else comes later.
const QUICK_IDS = ["stage", "living", "work_on"];
const wiz = { mode: "full", list: [], i: 0, answers: {}, done: false };
const sectionQuestions = (id) => QBANK.questions.filter((q) => q.section === id);
const requiredOpen = (sec) => sectionQuestions(sec.id).some((q) => !q.optional && !answered(q));
const hasRequired = (sec) => sectionQuestions(sec.id).some((q) => !q.optional);

async function loadMyAnswers() {
  const [bank, mine] = await Promise.all([loadQuestions(), callFn("between-us-profile", { action: "get" })]);
  if (mine.error) throw new Error(mine.error);
  const p = mine.data?.profile;
  wiz.answers = { ...(p?.answers || {}), ...(p?.private_answers || {}) };
  wiz.done = !!p?.completed_at;
  window.myProfileAnswers = wiz.answers;
  return bank;
}

// How far through the profile someone is, counting only sections with required questions.
async function profileProgress() {
  const bank = await loadMyAnswers();
  const secs = bank.sections.filter(hasRequired);
  const open = secs.filter(requiredOpen);
  return { done: secs.length - open.length, total: secs.length, next: open[0] || null };
}
async function openNextProfileSection() {
  try {
    const { next } = await profileProgress();
    return next ? openProfile("section", next.id) : openProfile();
  } catch { return openProfile(); }
}
window.openProfileSection = (id) => openProfile("section", id);

// mode: "quick" (first run), "section" (one section from a nudge), "full" (all sections / edit answers).
async function openProfile(mode = "full", sectionId = null) {
  signedInChrome();
  show("profile-view");
  window.scrollTo(0, 0);
  $("wiz-questions").innerHTML = '<div class="spinner"></div>';
  try {
    const bank = await loadMyAnswers();
    wiz.mode = mode;
    wiz.i = 0;
    if (mode === "quick") {
      wiz.list = [{ id: "quick", title: "Quick start", intro: "Three taps so Ashwini AI knows where you two are. Everything else can wait.", qs: QUICK_IDS.map((id) => bank.questions.find((q) => q.id === id)).filter(Boolean) }];
    } else if (mode === "section") {
      const sec = bank.sections.find((x) => x.id === sectionId) || bank.sections[0];
      wiz.list = [{ ...sec, qs: sectionQuestions(sec.id) }];
    } else {
      wiz.list = bank.sections.map((sec) => ({ ...sec, qs: sectionQuestions(sec.id) }));
      // Resume at the first section with something unanswered.
      const firstOpen = bank.sections.findIndex(requiredOpen);
      wiz.i = wiz.done || firstOpen < 0 ? 0 : firstOpen;
    }
    renderWizard();
  } catch (err) {
    $("wiz-questions").innerHTML = `<p class="notice">${esc(err.message)}</p>`;
  }
}
function answered(q) {
  const a = wiz.answers[q.id];
  return q.type === "multi" ? Array.isArray(a) && a.length > 0 : q.type === "text" ? true : a != null && a !== "";
}

function renderWizard() {
  const step = wiz.list[wiz.i];
  const total = wiz.list.length;
  const last = wiz.i === total - 1;
  const answeredHere = step.qs.filter((q) => !q.optional && answered(q)).length;
  const requiredHere = step.qs.filter((q) => !q.optional).length || 1;
  $("wiz-step").textContent = wiz.mode === "quick" ? "QUICK START · UNDER A MINUTE"
    : wiz.mode === "section" ? "GET TO KNOW YOU · ABOUT 30 SECONDS" : `YOUR PROFILE · ${wiz.i + 1} OF ${total}`;
  $("wiz-bar").style.width = `${Math.round((wiz.mode === "full" ? (wiz.i + 1) / total : answeredHere / requiredHere) * 100)}%`;
  $("wiz-later").textContent = wiz.mode === "quick" ? "Skip for now" : wiz.mode === "section" ? "Not now" : "Finish later";
  $("wiz-title").textContent = step.title;
  $("wiz-intro").textContent = step.intro;
  $("wiz-message").textContent = "";
  $("wiz-back").style.visibility = wiz.i === 0 ? "hidden" : "visible";
  $("wiz-next").textContent = wiz.mode === "quick" ? "Take me in" : wiz.mode === "section" ? "Save" : last ? (wiz.done ? "Save changes" : "Finish") : "Next";
  $("wiz-questions").innerHTML = step.qs.map((q) => {
    const a = wiz.answers[q.id];
    let field = "";
    if (q.type === "single" || q.type === "multi") {
      field = `<div class="chips" role="${q.type === "single" ? "radiogroup" : "group"}">${q.options.map((o) => {
        const on = q.type === "single" ? a === o.v : Array.isArray(a) && a.includes(o.v);
        return `<button type="button" class="chip ${on ? "on" : ""}" data-q="${q.id}" data-v="${esc(o.v)}" aria-pressed="${on}">${esc(o.l)}</button>`;
      }).join("")}</div>`;
    } else if (q.type === "scale") {
      field = `<div class="scale"><span>${esc(q.ends[0])}</span><div class="scale-dots">${[1, 2, 3, 4, 5].map((n) => `<button type="button" class="dot ${a === n ? "on" : ""}" data-q="${q.id}" data-n="${n}" aria-label="${n} of 5">${n}</button>`).join("")}</div><span>${esc(q.ends[1])}</span></div>`;
    } else {
      field = `<textarea data-q="${q.id}" rows="3" maxlength="1500" placeholder="Optional">${esc(a || "")}</textarea>`;
    }
    return `<div class="q"><p class="q-prompt">${esc(q.prompt)}${q.help ? ` <small>${esc(q.help)}</small>` : ""}</p>${field}</div>`;
  }).join("");

  document.querySelectorAll("#wiz-questions .chip").forEach((b) => (b.onclick = () => {
    const q = QBANK.questions.find((x) => x.id === b.dataset.q);
    if (q.type === "single") wiz.answers[q.id] = b.dataset.v;
    else {
      const cur = new Set(wiz.answers[q.id] || []);
      if (cur.has(b.dataset.v)) cur.delete(b.dataset.v);
      else if (cur.size >= (q.max || 99)) return toast(`Pick up to ${q.max}.`);
      else cur.add(b.dataset.v);
      wiz.answers[q.id] = [...cur];
    }
    renderWizard();
  }));
  document.querySelectorAll("#wiz-questions .dot").forEach((b) => (b.onclick = () => { wiz.answers[b.dataset.q] = Number(b.dataset.n); renderWizard(); }));
  document.querySelectorAll("#wiz-questions textarea").forEach((t) => (t.oninput = () => (wiz.answers[t.dataset.q] = t.value)));
}

// Remember that the quick start was seen, so it isn't shown again (on any device).
function markQuickStart() {
  if (state.user) state.user.user_metadata = { ...(state.user.user_metadata || {}), quick_start: "v1" };
  sb.auth.updateUser({ data: { quick_start: "v1" } }).then(({ data }) => { if (data?.user) state.user = data.user; });
}

$("wiz-back").onclick = () => { if (wiz.i > 0) { wiz.i--; renderWizard(); window.scrollTo(0, 0); } };
$("wiz-later").onclick = async () => {
  if (wiz.mode === "quick") markQuickStart();
  if (Object.keys(wiz.answers).length) await callFn("between-us-profile", { action: "save", answers: wiz.answers });
  renderClient();
};
$("wiz-next").onclick = async () => {
  const step = wiz.list[wiz.i];
  const missing = step.qs.filter((q) => !q.optional && !answered(q));
  if (missing.length) return ($("wiz-message").textContent = missing.length === 1 ? "One more tap to go." : "Please answer each question to continue.");
  const last = wiz.i === wiz.list.length - 1;
  const btn = $("wiz-next");
  busy(btn, true, "Saving…");
  // The profile counts as complete once every required question (across all sections) has an answer.
  const allDone = QBANK.questions.every((q) => q.optional || answered(q));
  const { data, error } = await callFn("between-us-profile", { action: "save", answers: wiz.answers, complete: allDone });
  busy(btn, false);
  if (error) return ($("wiz-message").textContent = error);
  if (!last) { wiz.i++; renderWizard(); window.scrollTo(0, 0); return; }
  if (wiz.mode === "quick") {
    markQuickStart();
    toast("You're in. Ashwini AI will use this from your first message.", "good");
    return renderClient();
  }
  const nowComplete = !!data?.complete && !wiz.done;
  wiz.done = !!data?.complete;
  if (nowComplete) {
    const s = await loadSummary();
    const partner = s.members.find((m) => !m.is_me);
    if (partner?.profile_done) { toast("Profile complete. Here's how you match.", "good"); return openMatch(); }
    toast("Profile complete. Ashwini AI now knows you much better.", "good");
    return renderClient();
  }
  if (wiz.mode === "section") {
    const left = QBANK.sections.filter(hasRequired).filter(requiredOpen).length;
    toast(left ? `Saved. ${left} short section${left === 1 ? "" : "s"} left, whenever you like.` : "Saved.", "good");
  } else toast("Saved.", "good");
  renderClient();
};

/* ---------- Match ---------- */
async function openMatch() {
  show("match-view");
  $("match-body").innerHTML = '<div class="spinner"></div>';
  const { data, error } = await callFn("between-us-profile", { action: "match" });
  if (error) return ($("match-body").innerHTML = `<p class="notice">${esc(error)}</p>`);
  const [me, them] = data.people;
  if (!data.ready) {
    $("match-sub").textContent = "";
    $("match-body").innerHTML = `<div class="panel narrow"><p class="muted">Your match appears once you've both finished your profiles. ${them ? (them.done ? "" : `${esc(them.name)} hasn't finished yet.`) : "Invite your partner first."}</p></div>`;
    return;
  }
  const m = data.match;
  $("match-title").textContent = `${me.name} & ${them.name}`;
  $("match-sub").textContent = "Differences aren't problems. They're the things worth understanding about each other.";
  const row = (i) => `<li class="m-item ${i.status}"><div class="m-label">${esc(i.label)}${i.critical && i.status !== "aligned" ? ' <span class="tag">big one</span>' : ""}</div><p>${esc(i.summary)}</p>
    ${i.status !== "aligned" && ["likes", "dislikes", "feel_loved", "work_on"].includes(i.id) ? `<div class="m-compare"><span><b>${esc(me.name)}</b> ${esc(i.mine)}</span><span><b>${esc(them.name)}</b> ${esc(i.theirs)}</span></div>` : ""}${i.status !== "aligned" ? `<button class="text-btn talk" data-label="${esc(i.label)}" type="button">Talk about this →</button>` : ""}</li>`;
  $("match-body").innerHTML = `
    <div class="match-top panel">
      <div class="ring" style="--p:${m.overall}"><strong>${m.overall}%</strong><span>in sync</span></div>
      <div class="m-sections">${m.sections.map((sec) => `<div class="m-sec"><span>${esc(sec.title)}</span><div class="m-bar"><i style="width:${sec.score}%"></i></div><b>${sec.score}%</b></div>`).join("")}</div>
    </div>
    <div class="match-cols">
      <div class="panel"><p class="eyebrow">WHERE YOU'RE IN SYNC</p><ul class="m-list">${m.strengths.map(row).join("") || '<li class="muted">Nothing fully aligned yet, which makes for good conversations.</li>'}</ul></div>
      <div class="panel"><p class="eyebrow">WORTH TALKING ABOUT</p><ul class="m-list">${m.talk_about.map(row).join("") || '<li class="muted">You are remarkably in sync.</li>'}</ul></div>
    </div>
    <p class="micro">Both of you see this page. Your written answers stay private: only you, the AI and Ashwini see them.</p>`;
  document.querySelectorAll("#match-body .talk").forEach((b) => (b.onclick = async () => {
    const s = await loadSummary();
    const both = s.members.length === 2 && s.members.every((x) => x.consented);
    await openConversation(both ? "shared" : "individual");
    $("chat-input").value = `I'd like to talk about "${b.dataset.label}" from our match.`;
    $("chat-input").focus();
  }));
}
$("match-back").onclick = () => renderClient();

function inviteMessage(link) {
  const name = state.summary.members.find((m) => m.is_me).name;
  return `${name} has invited you to Between Us by Pure Harmony — a private space where we can each share our side and talk things through, with support from counsellor Ashwini Rao.\n\nJoin here: ${link}`;
}

function renderPartnerCard(s, partner) {
  const body = $("partner-body");
  if (partner) {
    body.innerHTML = `<h2>${esc(partner.name)} is here</h2>
      <p class="muted">Joined ${fmtDate(partner.joined_at)}. ${partner.profile_done ? "Profile done." : "Their profile isn't finished yet."}${partner.last_active_at ? ` Last active ${fmtDate(partner.last_active_at)}.` : ""}</p>
      <button class="secondary" id="nudge" type="button">Ask ${esc(partner.name)} to join the conversation</button>`;
    $("nudge").onclick = () => window.open("https://wa.me/?text=" + encodeURIComponent(`I've started our conversation on Between Us. Have a look when you can and add your side: ${APP_URL}`), "_blank");
    return;
  }
  const saved = JSON.parse(localStorage.getItem("bu_last_invite_" + s.relationship_id) || "null");
  const pending = s.pending_invite;
  const link = saved && pending && new Date(saved.expires_at).getTime() === new Date(pending.expires_at).getTime() ? saved.link : null;
  body.innerHTML = `<h2>${pending ? "Waiting for your partner to join" : "Invite your partner"}</h2>
    <p class="muted">${pending ? "Didn't get the link, or can't find it? Send it again on WhatsApp." : "They get their own private conversation, and you'll share one space. The link works once and links their account to yours."}</p>
    ${pending ? `<button class="primary wa-invite" id="wa-invite" type="button">Invite on WhatsApp</button>
    <p class="muted small">Invite sent ${fmtDate(pending.created_at)} · expires ${fmtDate(pending.expires_at)}</p>` : ""}
    <div id="invite-share" class="invite-share ${link ? "" : "hidden"}"></div>
    <button class="${pending ? "text-btn" : "primary"}" id="create-invite" type="button">${pending ? (link ? "Create a fresh link" : "Lost the link? Create a new one") : "Create invite link"}</button>`;
  if (link) renderShare(link);
  // Re-send on WhatsApp: reuse the link on this device, or make a fresh one (the old link stops working).
  $("wa-invite") && ($("wa-invite").onclick = async () => {
    const btn = $("wa-invite");
    let url = link;
    const win = url ? null : window.open("", "_blank"); // open now so the browser doesn't block it after the wait
    if (!url) {
      busy(btn, true, "Getting your link…");
      const { data, error } = await callFn("between-us-invitations", { action: "create" });
      busy(btn, false);
      if (error) { win?.close(); return toast(error, "warn"); }
      url = `${APP_URL}?invite=${encodeURIComponent(data.invite_token)}`;
      localStorage.setItem("bu_last_invite_" + s.relationship_id, JSON.stringify({ link: url, expires_at: data.expires_at }));
    }
    try { await navigator.clipboard.writeText(url); toast("Link copied. Opening WhatsApp…", "good"); } catch {}
    window.track?.("nudge_click", { kind: "invite" });
    const wa = "https://wa.me/?text=" + encodeURIComponent(inviteMessage(url));
    if (win) win.location.href = wa; else window.open(wa, "_blank");
    if (!link) renderClient();
  });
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

/* ---------- Book a session with Ashwini (WhatsApp) ---------- */
const ASHWINI_WHATSAPP = "919840761162";
const bookLink = () => `https://wa.me/${ASHWINI_WHATSAPP}?text=${encodeURIComponent("Hey Ashwini, I am looking for couple therapy sessions")}`;
document.querySelectorAll("[data-wa]").forEach((a) => (a.href = bookLink()));
const nudgeLink = (text) => "https://wa.me/?text=" + encodeURIComponent(`${text} ${APP_URL}`);

/* ---------- Today: check-in + question of the day ---------- */
const MOODS = [["great", "😄", "Great"], ["good", "🙂", "Good"], ["okay", "😐", "Okay"], ["low", "😔", "Low"], ["stressed", "😩", "Stressed"], ["upset", "😠", "Upset"]];
const moodOf = (k) => MOODS.find((m) => m[0] === k) || ["", "", k];
const today = { data: null, picked: null, editing: false };

async function renderToday(partner) {
  const grid = document.querySelector(".today-grid");
  const { data, error } = await sb.rpc("bu_today");
  if (error || !data) { grid.classList.add("hidden"); window.renderHomeToday?.(null); return; }
  grid.classList.remove("hidden");
  today.data = data;
  window.renderHomeToday?.(data, partner);
  const pName = partner?.name;
  const mine = data.my_checkin;
  const picked = today.picked || mine?.mood;

  $("streak").textContent = `🔥 ${data.streak} days in a row`;
  $("streak").classList.toggle("hidden", (data.streak || 0) < 2);
  $("moods").innerHTML = MOODS.map(([k, e, l]) => `<button type="button" role="radio" aria-checked="${picked === k}" class="mood ${picked === k ? "on" : ""}" data-mood="${k}"><span>${e}</span>${l}</button>`).join("");
  $("moods").querySelectorAll(".mood").forEach((b) => (b.onclick = () => {
    today.picked = b.dataset.mood;
    $("moods").querySelectorAll(".mood").forEach((x) => { const on = x === b; x.classList.toggle("on", on); x.setAttribute("aria-checked", on); });
    $("checkin-form").classList.remove("hidden");
    $("checkin-note").value = mine?.note || "";
    $("checkin-note").focus();
  }));
  $("checkin-form").classList.toggle("hidden", !today.picked || today.picked === mine?.mood && !today.editing);
  $("checkin-mine").innerHTML = mine
    ? `You shared ${moodOf(mine.mood)[1]} <b>${esc(moodOf(mine.mood)[2])}</b>${mine.note ? ` · “${esc(mine.note)}”` : ""}. <button class="text-btn small" id="checkin-edit" type="button">Change</button>`
    : pName ? `${esc(pName)} will see your check-in. It takes ten seconds.` : "Takes ten seconds. Your partner will see it once they join.";
  $("checkin-edit") && ($("checkin-edit").onclick = () => { today.editing = true; today.picked = mine.mood; $("checkin-form").classList.remove("hidden"); $("checkin-note").value = mine.note || ""; $("checkin-note").focus(); });

  const pc = data.partner_checkin;
  $("partner-checkin").innerHTML = !partner
    ? `<p class="muted small">Once your partner joins, you'll see how they're doing each day here.</p>`
    : pc
      ? `<div class="pc"><span class="pc-emoji">${moodOf(pc.mood)[1]}</span><div><b>${esc(pName)} is feeling ${esc(moodOf(pc.mood)[2].toLowerCase())}</b>${pc.day === data.day ? "" : ` <span class="muted small">(${pc.day === shiftDay(data.day, -1) ? "yesterday" : fmtDate(pc.day)})</span>`}${pc.note ? `<p>“${esc(pc.note)}”</p>` : ""}</div></div>`
      : `<p class="muted small">${esc(pName)} hasn't checked in today. <a href="${nudgeLink(`I just did my Between Us check-in. How are you feeling today?`)}" target="_blank" rel="noopener">Ask how they're doing</a></p>`;

  // Question of the day
  const q = data.question;
  $("q-text").textContent = q ? q.text : "No question today.";
  const body = $("q-body");
  if (!q) { body.innerHTML = ""; return; }
  if (!data.my_answer || today.answerEditing) {
    const hint = !partner ? "Your partner will be able to answer too once they join."
      : data.partner_answered ? `${esc(pName)} has answered. Share yours to see what they said.`
      : `You'll see ${esc(pName)}'s answer once you've both answered.`;
    body.innerHTML = `<form id="q-form" class="q-form"><textarea id="q-answer" rows="3" maxlength="1000" placeholder="Your answer…" required>${esc(data.my_answer || "")}</textarea><button class="primary" type="submit">${data.my_answer ? "Update my answer" : "Share my answer"}</button></form><p class="muted small">${hint}</p>`;
    $("q-form").onsubmit = async (e) => {
      e.preventDefault();
      const btn = e.target.querySelector("button");
      busy(btn, true, "Sharing…");
      const { error } = await sb.rpc("bu_answer_today", { p_answer: $("q-answer").value.trim() });
      busy(btn, false);
      if (error) return toast(error.message, "warn");
      today.answerEditing = false;
      renderToday(partner);
    };
    return;
  }
  const theirs = data.partner_answer;
  body.innerHTML = `<div class="answers">
      <div class="answer mine"><span class="who">You</span>${esc(data.my_answer)} <button class="text-btn small" id="q-edit" type="button">Edit</button></div>
      ${!partner ? `<p class="muted small">Your partner will answer once they join.</p>`
        : theirs ? `<div class="answer theirs"><span class="who">${esc(pName)}</span>${esc(theirs)}</div>`
        : `<div class="answer waiting"><span class="who">${esc(pName)}</span>Hasn't answered yet. <a href="${nudgeLink(`Today's Between Us question is a good one. Answer it so we can see each other's answers:`)}" target="_blank" rel="noopener">Nudge on WhatsApp</a></div>`}
    </div>
    ${theirs ? `<button class="secondary" id="q-talk" type="button">Talk about it together</button>` : ""}`;
  $("q-edit").onclick = () => { today.answerEditing = true; renderToday(partner); };
  $("q-talk") && ($("q-talk").onclick = async () => {
    window.track?.("talk_about_question");
    await openConversation("shared");
    $("chat-input").value = `About today's question, "${q.text}" — `;
    growInput(); $("chat-input").focus();
  });
}
const shiftDay = (d, n) => { const x = new Date(d + "T00:00:00Z"); x.setUTCDate(x.getUTCDate() + n); return x.toISOString().slice(0, 10); };

$("checkin-form").onsubmit = async (e) => {
  e.preventDefault();
  if (!today.picked) return;
  const btn = e.target.querySelector("button");
  busy(btn, true, "Sharing…");
  const { error } = await sb.rpc("bu_checkin", { p_mood: today.picked, p_note: $("checkin-note").value.trim() || null });
  busy(btn, false);
  if (error) return toast(error.message, "warn");
  today.picked = null; today.editing = false;
  toast("Check-in shared.", "good");
  const partner = state.summary?.members.find((m) => !m.is_me);
  renderToday(partner);
};

/* ---------- Agreements ---------- */
function agreementBy(a, nameOfUser) {
  const who = a.created_by === state.user?.id ? "you" : nameOfUser(a.created_by);
  if (a.source === "ashwini") return "Added by Ashwini Rao";
  if (a.source === "ashwini_suggested") return `Ashwini Rao's suggestion · saved by ${who}`;
  if (a.source === "ashwini_ai") return `From Ashwini AI · saved by ${who}`;
  return `Added by ${who}`;
}
async function renderAgreements() {
  const rid = state.summary?.relationship_id;
  if (!rid) return;
  const { data, error } = await sb.from("bu_agreements").select("id,text,source,status,created_by,created_at,retired_at").eq("relationship_id", rid).order("created_at");
  if (error) { $("card-agreements").classList.add("hidden"); return; }
  $("card-agreements").classList.remove("hidden");
  const names = Object.fromEntries((state.summary.members || []).map((m) => [m.user_id, m.name]));
  const nameOfUser = (id) => names[id] || "your partner";
  const active = (data || []).filter((a) => a.status === "active");
  const retired = (data || []).filter((a) => a.status === "retired");
  $("agreements-copy").textContent = active.length
    ? "What you've decided together, in one place. Ashwini AI keeps these in mind when it replies."
    : "Write down what you decide together, so neither of you has to remember who said what. You can also save a suggestion straight from your conversation.";
  const item = (a, actionLabel, action) => `<li class="agreement ${a.source.startsWith("ashwini") ? "from-ashwini" : ""}"><div><p>${esc(a.text)}</p><small>${esc(agreementBy(a, nameOfUser))} · ${fmtDate(a.created_at)}</small></div><button class="text-btn small" type="button" data-id="${a.id}" data-act="${action}">${actionLabel}</button></li>`;
  $("agreement-list").innerHTML = active.map((a) => item(a, "Done with this", "retire")).join("") || "";
  $("retired-wrap").classList.toggle("hidden", !retired.length);
  $("retired-summary").textContent = `${retired.length} past agreement${retired.length === 1 ? "" : "s"}`;
  $("retired-list").innerHTML = retired.map((a) => item(a, "Bring back", "restore")).join("");
  document.querySelectorAll("#card-agreements [data-act]").forEach((b) => (b.onclick = async () => {
    const retire = b.dataset.act === "retire";
    const { error } = await sb.from("bu_agreements").update({ status: retire ? "retired" : "active", retired_at: retire ? new Date().toISOString() : null }).eq("id", b.dataset.id);
    if (error) return toast(error.message, "warn");
    renderAgreements();
  }));
}
async function addAgreement(text, source = "couple") {
  const { error } = await sb.from("bu_agreements").insert({ relationship_id: state.summary.relationship_id, text, source, created_by: state.user.id });
  if (error) { toast(error.message, "warn"); return false; }
  return true;
}
$("agreement-form").onsubmit = async (e) => {
  e.preventDefault();
  const text = $("agreement-input").value.trim();
  if (text.length < 3) return;
  const btn = e.target.querySelector("button");
  busy(btn, true, "Adding…");
  const ok = await addAgreement(text);
  busy(btn, false);
  if (ok) { $("agreement-input").value = ""; renderAgreements(); }
};

// Save a suggestion from the shared conversation as an agreement.
let agreeSource = "ashwini_ai";
function openAgreeDialog(text, source) {
  agreeSource = source;
  $("agree-dialog-text").value = text.length > 300 ? text.slice(0, 297).replace(/\s+\S*$/, "") + "…" : text;
  $("agree-dialog").showModal();
  $("agree-dialog-text").focus();
}
$("agree-cancel").onclick = () => $("agree-dialog").close();
$("agree-dialog-form").onsubmit = async (e) => {
  e.preventDefault();
  const text = $("agree-dialog-text").value.trim();
  if (text.length < 3) return;
  if (await addAgreement(text, agreeSource)) { $("agree-dialog").close(); toast("Saved to your agreements.", "good"); }
};
$("chat-log").addEventListener("click", (e) => {
  const b = e.target.closest(".save-agree");
  if (!b) return;
  const m = state.messages?.[Number(b.dataset.i)];
  if (m) openAgreeDialog(m.content, m.role === "therapist" ? "ashwini_suggested" : "ashwini_ai");
});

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
  const me = s.members.find((m) => m.is_me);
  state.conversation = { id, kind };
  signedInChrome(me?.name);
  show("conversation-view");
  $("paywall").classList.add("hidden");
  $("conversation-eyebrow").textContent = kind === "shared" ? "YOUR SHARED CONVERSATION" : "PRIVATE SPACE · OPTIONAL";
  $("conversation-title").textContent = kind === "shared" ? (partner ? `${me.name} & ${partner.name}` : "Your shared conversation") : "Just for you";
  $("conversation-note").textContent = kind === "shared"
    ? (partner ? `You both read everything here. The AI hears both of you out before suggesting anything.` : `Your partner will see this conversation when they join.`)
    : `Only you and Ashwini can read this. Nothing here is shared with ${partner ? partner.name : "your partner"} or used in your shared conversation.`;
  const banner = $("conv-banner");
  if (kind === "shared" && !partner) {
    banner.innerHTML = `<button class="chip-btn strong" id="banner-invite" type="button">Invite your partner</button>`;
  } else if (kind === "shared") {
    banner.innerHTML = `<button class="chip-btn" id="banner-nudge" type="button" title="Let ${esc(partner.name)} know on WhatsApp">Nudge ${esc(partner.name)}</button><button class="chip-btn" id="banner-private" type="button" title="Your optional private space">Private space</button><a class="chip-btn" href="${bookLink()}" target="_blank" rel="noopener" title="Book a session with the real Ashwini on WhatsApp">Book Ashwini</a>`;
  } else {
    banner.innerHTML = `<a class="chip-btn" href="${bookLink()}" target="_blank" rel="noopener" title="Book a session with the real Ashwini on WhatsApp">Book Ashwini</a><button class="chip-btn strong" id="banner-shared" type="button">Shared conversation →</button>`;
  }
  banner.classList.remove("hidden");
  $("banner-invite") && ($("banner-invite").onclick = () => renderClient().then(() => (window.showPartnerCard ? window.showPartnerCard() : document.getElementById("card-partner").scrollIntoView({ behavior: "smooth" }))));
  $("banner-nudge") && ($("banner-nudge").onclick = () => window.open("https://wa.me/?text=" + encodeURIComponent(`I've written something in our Between Us conversation. Have a look when you can and add your side: ${APP_URL}`), "_blank"));
  $("banner-private") && ($("banner-private").onclick = () => openConversation("individual"));
  $("banner-shared") && ($("banner-shared").onclick = () => openConversation("shared"));
  $("chat-input").placeholder = kind === "shared" ? "Write something for both of you…" : "Write privately…";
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
  state.messages = data || [];
  const html = (data || []).map((m, i) => {
    const mine = m.role === "user" && m.author_user_id === state.user.id;
    const who = m.role === "assistant" ? "Ashwini AI" : m.role === "therapist" ? "Ashwini Rao · Psychologist" : mine ? "You" : names[m.author_user_id] || "Partner";
    const cls = m.role === "assistant" ? "assistant" : m.role === "therapist" ? "therapist" : mine ? "user" : "partner";
    const save = shared && (m.role === "assistant" || m.role === "therapist") ? `<button class="save-agree" type="button" data-i="${i}">+ Save as agreement</button>` : "";
    return `<div class="row ${cls}"><div class="bubble ${cls}">${shared || m.role !== "user" ? `<span class="who">${m.role === "assistant" ? '<i class="ai-dot"></i>' : ""}${esc(who)}</span>` : ""}${esc(m.content)}</div>${save}</div>`;
  }).join("") || `<div class="empty-chat"><h3>${shared ? "What's on your minds?" : "Just for you"}</h3><p>${shared ? "Start with whatever's on your mind. The AI will listen, then ask your partner for their side too before suggesting anything." : "Think out loud here. When you're ready, you can bring it to your shared conversation."}</p></div>`;
  if (html === lastRender && quiet) return;
  lastRender = html;
  const log = $("chat-log");
  const atBottom = log.scrollHeight - log.scrollTop - log.clientHeight < 80;
  log.innerHTML = html;
  if (!quiet || atBottom) log.scrollTop = log.scrollHeight;
}

$("back-home").onclick = () => { state.conversation = null; renderClient(); };

const growInput = () => { const t = $("chat-input"); t.style.height = "auto"; t.style.height = Math.min(t.scrollHeight, 200) + "px"; };
$("chat-input").addEventListener("input", growInput);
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
  input.value = ""; growInput();
  input.disabled = btn.disabled = true;
  const log = $("chat-log");
  log.querySelector(".empty-chat")?.remove();
  log.insertAdjacentHTML("beforeend", `<div class="row user"><div class="bubble user">${state.conversation.kind === "shared" ? '<span class="who">You</span>' : ""}${esc(message)}</div></div><div class="row assistant" id="thinking"><div class="bubble assistant thinking"><span class="who"><i class="ai-dot"></i>Ashwini AI</span><span class="dots"><i></i><i></i><i></i></span></div></div>`);
  log.scrollTop = log.scrollHeight;
  try {
    const { data, error } = await callFn("between-us-chat", { relationship_id: state.summary.relationship_id, conversation_id: state.conversation.id, message });
    $("thinking")?.remove();
    if (data?.paywall) showPaywall(data.plan);
    if (data?.code === "profile_required") { input.value = message; toast(error); return openProfile(); }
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

document.querySelectorAll(".admin-tabs .tab").forEach((t) => (t.onclick = () => {
  document.querySelectorAll(".admin-tabs .tab").forEach((x) => x.classList.toggle("active", x === t));
  $("admin-couples").classList.toggle("hidden", t.dataset.admin !== "couples");
  $("admin-ai").classList.toggle("hidden", t.dataset.admin !== "ai");
  $("admin-approach").classList.toggle("hidden", t.dataset.admin !== "ai");
  if (t.dataset.admin === "ai") window.loadApproach?.();
  $("admin-insights").classList.toggle("hidden", t.dataset.admin !== "insights");
  $("admin-changelog").classList.toggle("hidden", t.dataset.admin !== "changelog");
  if (t.dataset.admin === "changelog") window.loadChangelog?.();
  if (t.dataset.admin === "ai") loadGuide();
  if (t.dataset.admin === "insights") window.loadInsights?.();
}));

let guideDefault = "";
async function loadGuide() {
  $("ai-message").textContent = "";
  const { data, error } = await sb.from("ai_settings").select("value,default_value,updated_at").eq("key", "style_guide").maybeSingle();
  if (error || !data) return ($("ai-message").textContent = error?.message || "Couldn't load the instructions.");
  $("ai-guide").value = data.value;
  guideDefault = data.default_value;
  $("ai-updated").textContent = "Last saved " + fmtTime(data.updated_at);
}
$("ai-save").onclick = async () => {
  const value = $("ai-guide").value.trim();
  if (value.length < 20) return ($("ai-message").textContent = "That looks too short. The AI needs some guidance.");
  const btn = $("ai-save");
  busy(btn, true, "Saving…");
  const { error } = await sb.from("ai_settings").update({ value, updated_at: new Date().toISOString(), updated_by: state.user.id }).eq("key", "style_guide");
  busy(btn, false);
  if (error) return ($("ai-message").textContent = error.message);
  toast("Saved. The AI uses this from its next reply.", "good");
  loadGuide();
};
$("ai-reset").onclick = () => { if (guideDefault) { $("ai-guide").value = guideDefault; $("ai-message").textContent = "Original draft restored. Save to apply it."; } };

async function loadAdmin() {
  const { data, error } = await sb.rpc("bu_therapist_overview");
  if (error) { $("couple-list").innerHTML = `<p class="notice">${esc(error.message)}</p>`; return; }
  const list = data || [];
  $("stat-couples").textContent = list.length;
  $("stat-pending").textContent = list.filter((x) => (x.partners || []).length < 2).length;
  $("stat-active").textContent = list.filter((x) => (x.partners || []).length === 2).length;
  $("couple-list").innerHTML = list.map((r) => {
    const names = (r.partners || []).map((p) => p.name).join(" & ") + ((r.partners || []).length < 2 ? " (partner not joined)" : "");
    return `<button class="couple-item ${r.suspended_at ? "is-suspended" : ""}" data-id="${r.relationship_id}" type="button"><strong>${esc(names)}${r.suspended_at ? ' <span class="pill paused-pill">Suspended</span>' : ""}</strong><small>${r.message_count} messages · ${r.last_message_at ? "active " + fmtDate(r.last_message_at) : "started " + fmtDate(r.created_at)}</small>${r.new_since_seen > 0 ? `<span class="new-badge">${r.new_since_seen} new</span>` : ""}</button>`;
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
  const ordered = [...(convos || [])].sort((x, y) => (x.kind === "shared" ? -1 : 0) - (y.kind === "shared" ? -1 : 0));
  for (const c of ordered) {
    const items = (msgs || []).filter((m) => m.conversation_id === c.id);
    const title = c.kind === "shared" ? "Shared conversation" : `${esc(nameOf(c.owner_user_id))} · private space`;
    const audience = c.kind === "shared" ? partners.map((p) => esc(p.name)).join(" and ") : esc(nameOf(c.owner_user_id)) + " only";
    html += `<div class="thread"><h3>${title} <small>${items.filter((m) => m.role === "user").length} messages</small></h3>`;
    html += `<div class="admin-log">${items.map((m) => {
      const who = m.role === "assistant" ? "Ashwini AI" : m.role === "therapist" ? "You (Ashwini)" : esc(nameOf(m.author_user_id));
      return `<div class="admin-message ${m.role === "assistant" ? "ai" : m.role === "therapist" ? "me" : ""}"><span class="meta">${who} · ${fmtTime(m.created_at)}</span>${esc(m.content)}</div>`;
    }).join("") || '<p class="muted small">Nothing yet.</p>'}</div>`;
    html += `<form class="admin-reply" data-conv="${c.id}"><textarea rows="2" maxlength="6000" placeholder="Write to ${audience}…" required></textarea><button class="primary" type="submit">Send as Ashwini</button></form>`;
    html += "</div>";
  }
  const pm = await callFn("between-us-profile", { action: "match", relationship_id: rel.relationship_id });
  let prof = "";
  if (pm.data?.ready) {
    const m = pm.data.match, [a, b] = pm.data.people;
    const notes = (id) => Object.entries(pm.data.private?.[id] || {}).map(([k, v]) => `<p class="small"><b>${k === "hope" ? "Wants from the relationship" : "Notes"}:</b> ${esc(v)}</p>`).join("");
    prof = `<div class="thread"><h3>Profile match · ${m.overall}% in sync</h3>
      <div class="admin-match">${m.items.map((i) => `<div class="am ${i.status}"><b>${esc(i.label)}</b><span>${esc(a.name)}: ${esc(i.mine)}</span><span>${esc(b.name)}: ${esc(i.theirs)}</span></div>`).join("")}</div>
      <div class="admin-notes"><div><h4>${esc(a.name)} (private)</h4>${notes(a.user_id) || '<p class="muted small">No written notes.</p>'}</div><div><h4>${esc(b.name)} (private)</h4>${notes(b.user_id) || '<p class="muted small">No written notes.</p>'}</div></div></div>`;
  } else if (pm.data?.people) {
    prof = `<div class="thread"><h3>Profiles</h3><p class="muted small">${pm.data.people.map((p) => `${esc(p.name)}: ${p.done ? "done" : "not finished"}`).join(" · ")}</p></div>`;
  }
  // Agreements + daily check-ins and answers
  const since = new Date(Date.now() - 14 * 864e5).toISOString().slice(0, 10);
  const [{ data: agr }, { data: chk }, { data: ans }, { data: qs }] = await Promise.all([
    sb.from("bu_agreements").select("text,source,status,created_by,created_at").eq("relationship_id", rel.relationship_id).order("created_at"),
    sb.from("bu_checkins").select("user_id,day,mood,note").eq("relationship_id", rel.relationship_id).gte("day", since).order("day", { ascending: false }),
    sb.from("bu_daily_answers").select("user_id,day,question_id,answer").eq("relationship_id", rel.relationship_id).gte("day", since).order("day", { ascending: false }),
    sb.from("bu_daily_questions").select("id,text"),
  ]);
  const qText = Object.fromEntries((qs || []).map((q) => [q.id, q.text]));
  const srcLabel = (a) => a.source === "ashwini" ? "You added this" : a.source === "ashwini_suggested" ? `Your suggestion, saved by ${esc(nameOf(a.created_by))}` : a.source === "ashwini_ai" ? `From Ashwini AI, saved by ${esc(nameOf(a.created_by))}` : `Added by ${esc(nameOf(a.created_by))}`;
  const activeAgr = (agr || []).filter((a) => a.status === "active");
  let daily = `<div class="thread"><h3>Agreements <small>${activeAgr.length} active</small></h3>
    <ul class="agreement-list">${activeAgr.map((a) => `<li class="agreement ${a.source.startsWith("ashwini") ? "from-ashwini" : ""}"><div><p>${esc(a.text)}</p><small>${srcLabel(a)} · ${fmtDate(a.created_at)}</small></div></li>`).join("") || '<p class="muted small">No agreements yet.</p>'}</ul>
    <form class="agreement-form" id="admin-agree"><input maxlength="300" placeholder="Add an agreement for them, e.g. Ten-minute check-in every night before bed" required><button class="secondary" type="submit">Add as Ashwini</button></form></div>`;
  const perPerson = (p) => {
    const c = (chk || []).filter((x) => x.user_id === p.user_id).slice(0, 7);
    const a = (ans || []).filter((x) => x.user_id === p.user_id).slice(0, 5);
    return `<div><h4>${esc(p.name)}</h4><ul>${c.map((x) => `<li>${moodOf(x.mood)[1]} ${esc(moodOf(x.mood)[2])}${x.note ? ` · “${esc(x.note)}”` : ""}<small>${fmtDate(x.day)}</small></li>`).join("") || '<li class="muted">No check-ins in the last 2 weeks.</li>'}</ul>
      ${a.length ? `<h4 style="margin-top:12px">Daily answers</h4><ul>${a.map((x) => `<li><small>${esc(qText[x.question_id] || "")} · ${fmtDate(x.day)}</small>${esc(x.answer)}</li>`).join("")}</ul>` : ""}</div>`;
  };
  daily += `<div class="thread"><h3>Daily check-ins <small>last 2 weeks</small></h3><div class="admin-daily">${partners.map(perPerson).join("")}</div></div>`;

  const manage = `<div class="thread danger-zone"><h3>Manage this space</h3>
    ${rel.suspended_at
      ? `<p class="muted small">Suspended on ${fmtDate(rel.suspended_at)}. They see a "space paused" screen and can't send messages or use the tools. Nothing has been deleted.</p>
         <button class="secondary" type="button" id="space-restore">Restore access</button>`
      : `<p class="muted small">Suspending pauses the space: the couple sees a "space paused" screen and can't use it. Everything is kept, and you can restore it any time.</p>
         <button class="secondary" type="button" id="space-suspend">Suspend space</button>`}
    <details class="delete-box"><summary>Delete space and both accounts…</summary>
      <p class="small">This permanently erases ${esc(partners.map((p) => p.name).join(" and ") || "this couple")}'s space: every conversation, memory, check-in, agreement and their photo, plus both of their accounts and profiles. It can't be undone.</p>
      <form id="space-delete" class="delete-form"><input autocomplete="off" placeholder="Type DELETE to confirm" aria-label="Type DELETE to confirm"><button class="danger" type="submit">Delete permanently</button></form>
    </details></div>`;
  $("admin-threads").innerHTML = '<div id="admin-memory"></div>' + (html || '<p class="muted">No conversations yet.</p>') + daily + '<div id="admin-extras"></div>' + prof + manage;
  const setSuspended = async (on, btn) => {
    busy(btn, true, on ? "Suspending…" : "Restoring…");
    const { error } = await sb.rpc("bu_admin_set_suspended", { p_rid: rel.relationship_id, p_suspend: on });
    busy(btn, false);
    if (error) return toast(error.message, "warn");
    toast(on ? "Space suspended." : "Access restored.", "good");
    rel.suspended_at = on ? new Date().toISOString() : null;
    await loadAdmin();
    openAdminRelationship(rel, document.querySelector(`.couple-item[data-id="${rel.relationship_id}"]`));
  };
  if ($("space-suspend")) $("space-suspend").onclick = (e) => setSuspended(true, e.target);
  if ($("space-restore")) $("space-restore").onclick = (e) => setSuspended(false, e.target);
  $("space-delete").onsubmit = async (e) => {
    e.preventDefault();
    const input = e.target.querySelector("input"), btn = e.target.querySelector("button");
    if (input.value.trim() !== "DELETE") return toast("Type DELETE (in capitals) to confirm.", "warn");
    busy(btn, true, "Deleting…");
    // Their couple photo lives in storage under the space's folder; remove it first.
    const bucket = sb.storage.from("couple-icons");
    const { data: files } = await bucket.list(rel.relationship_id);
    if (files?.length) await bucket.remove(files.map((f) => `${rel.relationship_id}/${f.name}`));
    const { error } = await sb.rpc("bu_admin_delete_space", { p_rid: rel.relationship_id, p_confirm: "DELETE" });
    busy(btn, false);
    if (error) return toast(error.message, "warn");
    toast("Space and accounts deleted.", "good");
    $("admin-conversation").classList.add("hidden");
    $("admin-empty").classList.remove("hidden");
    loadAdmin();
  };
  window.renderAdminMemory?.(rel);
  window.renderAdminExtras?.(rel, partners, nameOf);
  $("admin-agree").onsubmit = async (e) => {
    e.preventDefault();
    const input = e.target.querySelector("input"), text = input.value.trim();
    if (text.length < 3) return;
    const { error } = await sb.from("bu_agreements").insert({ relationship_id: rel.relationship_id, text, source: "ashwini", created_by: state.user.id });
    if (error) return toast(error.message, "warn");
    toast("Added to their agreements.", "good");
    openAdminRelationship(rel, button);
  };
  document.querySelectorAll("#admin-threads .admin-log").forEach((l) => (l.scrollTop = l.scrollHeight));
  document.querySelectorAll("#admin-threads .admin-reply").forEach((f) => (f.onsubmit = async (e) => {
    e.preventDefault();
    const ta = f.querySelector("textarea"), btn = f.querySelector("button");
    const message = ta.value.trim();
    if (!message) return;
    busy(btn, true, "Sending…");
    const { error } = await callFn("between-us-chat", { action: "therapist_post", conversation_id: f.dataset.conv, message });
    busy(btn, false);
    if (error) return toast(error, "warn");
    toast("Sent. They'll see it in their conversation.", "good");
    openAdminRelationship(rel, button);
  }));
  await sb.from("therapist_audit_log").insert({ relationship_id: rel.relationship_id, actor_user_id: state.user.id, action: "therapist_opened_relationship", details: {} });
}

// Refresh the dashboard when someone comes back to the tab (e.g. after sending the invite).
document.addEventListener("visibilitychange", () => {
  if (!document.hidden && state.user && !$("client-view").classList.contains("hidden")) renderClient().catch(() => {});
});
