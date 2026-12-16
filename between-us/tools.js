/* Between Us — tools: couple photo + home-screen app, fight repair, Help me say this,
 * family conversations, decision guides, weekly surprise date, love-language challenge.
 * Loaded after app.js and uses its globals (sb, $, esc, state, toast, busy, callFn, show, ...). */

const T = { s: null, me: null, partner: null, installPrompt: null, repairTimer: null, repairPoll: null, decisionTopics: null };
const tool = (body) => callFn("between-us-tools", body);
const partnerName = () => T.partner?.name || "your partner";
const lines = (t) => esc(t).replace(/\n+/g, "<br>");
const copyText = async (text, btn) => {
  try { await navigator.clipboard.writeText(text); if (btn) { const l = btn.textContent; btn.textContent = "Copied"; setTimeout(() => (btn.textContent = l), 1500); } }
  catch { toast("Couldn't copy. Press and hold the text to copy it.", "warn"); }
};
const waShare = (text) => "https://wa.me/?text=" + encodeURIComponent(text);
function until(iso) {
  const ms = Date.parse(iso) - Date.now();
  if (ms <= 0) return "now";
  const d = Math.floor(ms / 864e5), h = Math.floor((ms % 864e5) / 36e5), m = Math.ceil((ms % 36e5) / 6e4);
  return d ? `${d} day${d > 1 ? "s" : ""} ${h} hr` : h ? `${h} hr ${m} min` : `${m} min`;
}

/* =====================================================================
 * Couple photo → app icon, and the "add to home screen" task
 * ===================================================================== */
const standalone = () => matchMedia("(display-mode: standalone)").matches || navigator.standalone === true;
if ("serviceWorker" in navigator) navigator.serviceWorker.register("./sw.js").catch(() => {});
addEventListener("beforeinstallprompt", (e) => { e.preventDefault(); T.installPrompt = e; renderInstall(); $("install-dialog-btn")?.classList.remove("hidden"); });
addEventListener("appinstalled", () => markInstalled());

async function markInstalled() {
  try { localStorage.setItem("bu_installed", "1"); } catch {}
  if (state.user) await sb.rpc("bu_mark_installed");
  if (T.me) { T.me.installed = true; renderInstall(); }
}

// Point the home-screen icon (Android manifest + iPhone touch icon) at the couple's photo.
function applyAppIcon(photo512, photo192) {
  try {
    if (photo512) localStorage.setItem("bu_icon", JSON.stringify([photo512, photo192 || photo512]));
    else { const c = JSON.parse(localStorage.getItem("bu_icon") || "null"); if (c) [photo512, photo192] = c; }
  } catch {}
  if (!photo512) return;
  $("touch-icon").href = photo192 || photo512;
  const base = new URL("./", location.href).href;
  const manifest = {
    name: "Between Us · Pure Harmony", short_name: "Between Us", id: base, start_url: base + "?source=homescreen", scope: base,
    display: "standalone", background_color: "#f5f2ea", theme_color: "#f5f2ea",
    icons: [{ src: photo192 || photo512, sizes: "192x192", type: "image/png", purpose: "any" }, { src: photo512, sizes: "512x512", type: "image/png", purpose: "any" }],
  };
  $("app-manifest").href = "data:application/manifest+json," + encodeURIComponent(JSON.stringify(manifest));
}
applyAppIcon();

function platform() {
  const ua = navigator.userAgent;
  if (/FBAN|FBAV|Instagram|Line\/|; wv\)|WhatsApp/i.test(ua)) return "inapp";
  if (/iPhone|iPad|iPod/i.test(ua) || (navigator.platform === "MacIntel" && navigator.maxTouchPoints > 1)) return "ios";
  if (/Android/i.test(ua)) return "android";
  return "desktop";
}

function renderInstall() {
  const card = $("card-install");
  if (!card || !T.me) return;
  if (standalone() && !T.me.installed) markInstalled();
  const hide = T.me.installed || standalone();
  card.classList.toggle("hidden", hide);
  if (hide) return;
  const photo = T.s?.photo_192_url;
  $("install-icon").innerHTML = photo ? `<img src="${esc(photo)}" alt="">` : `<img src="img/logo-192.png" alt="">`;
  $("install-icon-name").textContent = photo ? "your photo together" : "your photo (add one first)";
  $("install-steps").innerHTML = installStepsHtml(true);
  $("install-photo") && ($("install-photo").onclick = openSettings);
  $("install-btn").classList.toggle("hidden", !T.installPrompt);
}
function installStepsHtml(withPhoto) {
  const photo = T.s?.photo_192_url;
  const p = platform();
  const photoStep = photo || !withPhoto ? "" : `<li><button class="text-btn" type="button" id="install-photo">Add your photo together</button> so the icon is the two of you.</li>`;
  const steps = {
    ios: `<li>Tap the <b>Share</b> button <span class="kbd">⬆︎</span> at the bottom of Safari.</li><li>Scroll down and tap <b>Add to Home Screen</b>, then <b>Add</b>.</li><li>Open Between Us from your home screen and sign in once more.</li>`,
    android: T.installPrompt ? `<li>Tap <b>Add to home screen</b> and confirm.</li>` : `<li>In Chrome, tap the <b>⋮</b> menu at the top right.</li><li>Tap <b>Add to Home screen</b> (or <b>Install app</b>), then <b>Install</b>.</li>`,
    inapp: `<li>You're inside another app's browser. Tap <b>⋮</b> or <b>…</b> and choose <b>Open in Chrome</b> (Android) or <b>Open in Safari</b> (iPhone).</li><li>Then tap <b>Add app</b> at the top again.</li>`,
    desktop: T.installPrompt ? `<li>Click <b>Add to home screen</b> to install it on this computer.</li><li>For your phone, open <b>pureharmony.in/between-us</b> there and do the same.</li>` : `<li>On your phone, open <b>pureharmony.in/between-us</b> in Chrome (Android) or Safari (iPhone).</li><li>Sign in, then tap <b>Add app</b> at the top of the screen.</li>`,
  }[p];
  return `<ol class="install-list">${photoStep}${steps}</ol>`;
}

// Always-available "Add to home screen" in the top bar (in case the app was removed from the home screen).
window.updateNavInstall = () => $("nav-install").classList.toggle("hidden", !state.user || standalone());
$("nav-install").onclick = () => {
  $("install-dialog-steps").innerHTML = installStepsHtml(false);
  $("install-dialog-btn").classList.toggle("hidden", !T.installPrompt);
  $("install-dialog").showModal();
};
$("install-dialog-close").onclick = () => $("install-dialog").close();
$("install-dialog-btn").onclick = async () => { $("install-dialog").close(); $("install-btn").onclick(); };
$("install-btn").onclick = async () => {
  if (!T.installPrompt) return;
  window.track?.("install_click");
  T.installPrompt.prompt();
  const { outcome } = await T.installPrompt.userChoice.catch(() => ({}));
  T.installPrompt = null;
  if (outcome === "accepted") markInstalled(); else renderInstall();
};
$("install-done").onclick = () => { markInstalled(); toast("Lovely. Open Between Us from your home screen from now on.", "good"); };

function renderCouplePhoto() {
  const url = T.s?.photo_192_url;
  $("couple-photo-inner").innerHTML = url ? `<img src="${esc(url)}" alt="Your photo together">` : `<span class="add-photo">＋<small>Our photo</small></span>`;
  $("couple-photo").classList.toggle("has-photo", !!url);
}
$("couple-photo").onclick = () => openSettings();

// Settings dialog: photo, city, budget
let pendingPhoto = null;
function openSettings() {
  pendingPhoto = null;
  const s = T.s || {};
  $("photo-preview").innerHTML = s.photo_192_url ? `<img src="${esc(s.photo_192_url)}" alt="">` : "+";
  $("set-city").value = s.city || "";
  $("set-locality").value = s.locality || "";
  $("set-budget").value = s.date_budget || "";
  $("settings-dialog").showModal();
}
$("settings-cancel").onclick = () => $("settings-dialog").close();

function squareImage(img, size) {
  const c = document.createElement("canvas");
  c.width = c.height = size;
  const side = Math.min(img.naturalWidth, img.naturalHeight);
  const sx = (img.naturalWidth - side) / 2, sy = Math.max(0, (img.naturalHeight - side) / 2.6); // keep faces (upper part) in frame
  const ctx = c.getContext("2d");
  ctx.imageSmoothingQuality = "high";
  ctx.drawImage(img, sx, sy, side, side, 0, 0, size, size);
  return new Promise((res) => c.toBlob(res, "image/png"));
}
$("photo-input").onchange = async (e) => {
  const file = e.target.files?.[0];
  if (!file) return;
  if (!file.type.startsWith("image/")) return toast("Please choose a photo.", "warn");
  const img = new Image();
  img.src = URL.createObjectURL(file);
  try { await img.decode(); } catch { return toast("We couldn't read that photo. Try another one.", "warn"); }
  const [big, small] = await Promise.all([squareImage(img, 512), squareImage(img, 192)]);
  pendingPhoto = { big, small };
  $("photo-preview").innerHTML = `<img src="${URL.createObjectURL(small)}" alt="">`;
};
$("settings-form").onsubmit = async (e) => {
  e.preventDefault();
  const btn = $("settings-save");
  busy(btn, true, "Saving…");
  try {
    const p = { city: $("set-city").value, locality: $("set-locality").value, date_budget: $("set-budget").value || null };
    if (pendingPhoto) {
      const rid = T.s.relationship_id, key = crypto.randomUUID();
      const up = async (blob, size) => {
        const path = `${rid}/${key}-${size}.png`;
        const { error } = await sb.storage.from("couple-icons").upload(path, blob, { contentType: "image/png", cacheControl: "31536000" });
        if (error) throw error;
        return sb.storage.from("couple-icons").getPublicUrl(path).data.publicUrl;
      };
      p.photo_url = await up(pendingPhoto.big, 512);
      p.photo_192_url = await up(pendingPhoto.small, 192);
    }
    const { error } = await sb.rpc("bu_update_space", { p });
    if (error) throw error;
    Object.assign(T.s, p);
    if (p.photo_url) { applyAppIcon(p.photo_url, p.photo_192_url); window.track?.("photo_added"); }
    $("settings-dialog").close();
    toast(pendingPhoto && T.me?.installed ? "Saved. To see the new icon, remove Between Us from your home screen and add it again." : "Saved.", "good");
    renderCouplePhoto(); renderInstall(); renderDate();
  } catch (err) {
    toast(err.message || "Couldn't save. Please try again.", "warn");
  } finally { busy(btn, false); }
};

/* =====================================================================
 * Dashboard hook (called from renderClient in app.js)
 * ===================================================================== */
window.renderToolsDashboard = (s, me, partner) => {
  T.s = s; T.me = me; T.partner = partner;
  window.track?.("app_open", { standalone: standalone() });
  if (s.photo_url) applyAppIcon(s.photo_url, s.photo_192_url);
  renderCouplePhoto();
  renderInstall();
  renderRepairBanner();
  renderDate();
  renderLove();
  window.renderMemoryCard?.();
};
document.querySelectorAll("[data-tool]").forEach((b) => (b.onclick = () => openTool(b.dataset.tool)));
$("tool-back").onclick = () => { stopRepairTimers(); renderClient(); };

function openTool(name, arg) {
  stopRepairTimers();
  window.track?.("tool_open", { tool: name });
  show("tool-view");
  $("tool-body").innerHTML = '<div class="spinner"></div>';
  ({ repair: openRepair, say: openSay, family: openFamily, decide: openDecisions, memory: window.openMemory })[name]?.(arg);
}
function toolHead(eyebrow, title, intro) {
  $("tool-eyebrow").textContent = eyebrow; $("tool-title").textContent = title; $("tool-intro").innerHTML = intro || "";
}

/* =====================================================================
 * 1. We just had a fight — repair flow
 * ===================================================================== */
function stopRepairTimers() { clearInterval(T.repairTimer); clearInterval(T.repairPoll); T.repairTimer = T.repairPoll = null; }

async function renderRepairBanner() {
  const b = $("repair-banner");
  const { data } = await sb.rpc("bu_repair_state");
  const a = data?.active;
  if (!a) return b.classList.add("hidden");
  const text = a.status === "ready" ? "Your repair is ready. See how your partner sees it, and how to reopen the conversation."
    : !data.mine ? (a.started_by_me ? "You started a repair. Write your side when you're ready." : `${esc(partnerName())} started a repair after your fight. Write your side privately when you're ready.`)
    : !data.partner_submitted ? `You've written your side. Waiting for ${esc(partnerName())}.` : "You're both cooling down. Your repair will be ready soon.";
  b.innerHTML = `<span class="rb-ico">🌧️</span><p>${text}</p><button class="primary small-btn" type="button">Open</button>`;
  b.querySelector("button").onclick = () => openTool("repair");
  b.classList.remove("hidden");
}

async function openRepair() {
  toolHead("WE JUST HAD A FIGHT", "Two perspectives, not a right and a wrong",
    `Each of you writes your side privately. Then you take 2 minutes to reflect while Ashwini AI shows each of you a fair, blame-free version of the other's side, and how to reopen the conversation. Your exact words are never shown to ${esc(partnerName())}.`);
  stopRepairTimers();
  const { data, error } = await sb.rpc("bu_repair_state");
  if (error) return ($("tool-body").innerHTML = `<p class="muted">${esc(error.message)}</p>`);
  const body = $("tool-body");
  const a = data.active;

  if (!data.has_partner) {
    body.innerHTML = `<div class="panel tool-panel"><h3>This works best with both of you</h3><p class="muted">Invite your partner first. Until then, you can talk it through in your private space.</p><button class="primary" id="rp-private" type="button">Open my private space</button></div>`;
    $("rp-private").onclick = () => openConversation("individual");
    return;
  }

  // Start
  if (!a) {
    body.innerHTML = `<div class="panel tool-panel repair-start">
      <ol class="how3"><li><b>Write your side</b><span>Privately. What happened, what you felt, what you need.</span></li><li><b>Reflect for 2 minutes</b><span>What might have made ${esc(partnerName())} react that way?</span></li><li><b>Understand each other</b><span>See a fair version of ${esc(partnerName())}'s side and words to reopen.</span></li></ol>
      <label class="field-label">What was it about? <span class="muted small">(a few words, optional, both of you see this)</span><input id="rp-topic" maxlength="120" placeholder="e.g. Sunday plans with Amma"></label>
      <button class="primary" id="rp-start" type="button">Start the repair</button>
      ${data.past ? `<p class="muted small">You've worked through ${data.past} fight${data.past > 1 ? "s" : ""} here before.</p>` : ""}
      <p class="muted small safety-note">If anyone is unsafe or there has been violence, please don't use this. Call 112, or the Women's Helpline on 181.</p></div>`;
    $("rp-start").onclick = async () => {
      const { error } = await sb.rpc("bu_repair_start", { p_topic: $("rp-topic").value.trim() || null });
      if (error) return toast(error.message, "warn");
      openRepair();
    };
    return;
  }

  const topic = a.topic ? `<p class="repair-topic">About: <b>${esc(a.topic)}</b></p>` : "";
  const nudge = `<a class="text-btn small" target="_blank" rel="noopener" href="${waShare(`I've started a repair in Between Us after our fight. When you're ready, write your side there. I want to understand you. ${APP_URL}`)}">Ask ${esc(partnerName())} on WhatsApp</a>`;
  const cancel = `<button class="text-btn small muted-btn" id="rp-cancel" type="button">Cancel this repair</button>`;

  // Ready: show the result
  if (a.status === "ready" && data.mine?.other_view) {
    const ashwini = a.suggest_ashwini ? `<div class="callout callout-gold"><b>${a.repeat_count >= 2 ? `This kind of fight (${esc(a.theme)}) has come up ${a.repeat_count + 1} times in the last 3 months.` : "This sounds like a lot to carry on your own."}</b><p>Ashwini can help you both break the pattern in a session.</p><a class="primary wa-btn" href="${bookLink()}" target="_blank" rel="noopener">Message Ashwini on WhatsApp</a></div>` : "";
    body.innerHTML = `${topic}
      <div class="panel tool-panel"><p class="eyebrow">HOW ${esc(partnerName().toUpperCase())} SEES IT</p><p class="big-read">${lines(data.mine.other_view)}</p><p class="muted small">A fair version written by Ashwini AI from what ${esc(partnerName())} wrote. Their exact words stay private.</p></div>
      <div class="panel tool-panel"><p class="eyebrow">TO REOPEN THE CONVERSATION, YOU COULD SAY</p><blockquote class="say-line">${lines(data.mine.opener)}</blockquote><button class="secondary small-btn" id="rp-copy" type="button">Copy</button></div>
      <div class="panel tool-panel"><p class="eyebrow">TOGETHER · 15 MINUTES</p><p>${lines(a.repair_step)}</p></div>
      ${ashwini}
      <div class="panel tool-panel"><p class="eyebrow">HOW DO YOU FEEL NOW?</p><div class="chips" id="rp-feel">${["Closer", "Calmer", "Understood", "Still hurt"].map((f) => `<button type="button" class="chip" data-f="${f}">${f}</button>`).join("")}</div>
        <div class="row-actions"><button class="primary" id="rp-done" type="button">We've made up</button><button class="secondary" id="rp-agree" type="button">Save something we agreed</button></div>${cancel}</div>`;
    bindCancel(a.id);
    $("rp-copy").onclick = (e) => copyText(data.mine.opener, e.target);
    let feeling = null;
    $("rp-feel").querySelectorAll(".chip").forEach((c) => (c.onclick = () => { feeling = c.dataset.f; $("rp-feel").querySelectorAll(".chip").forEach((x) => x.classList.toggle("on", x === c)); }));
    $("rp-done").onclick = async () => {
      const { error } = await sb.rpc("bu_repair_finish", { p_repair: a.id, p_status: "done", p_feeling: feeling });
      if (error) return toast(error.message, "warn");
      toast("Well done, both of you. Repairing is what strong couples do.", "good");
      renderClient();
    };
    $("rp-agree").onclick = () => openAgreeDialog("", "couple");
    return;
  }

  // Generating
  if (a.status === "generating" || (a.status === "ready" && !data.mine?.other_view)) {
    body.innerHTML = `${topic}<div class="panel tool-panel center-panel"><div class="spinner"></div><p>Ashwini AI is reading both sides…</p>${cancel}</div>`;
    bindCancel(a.id);
    T.repairPoll = setInterval(async () => { const { data: d } = await sb.rpc("bu_repair_state"); if (d?.active?.status === "ready") openRepair(); }, 4000);
    return;
  }

  // Write your side
  if (!data.mine) {
    body.innerHTML = `${topic}<div class="panel tool-panel">
      ${a.started_by_me ? "" : `<p class="callout">${esc(partnerName())} started this repair. They want to understand you.</p>`}
      <p class="eyebrow">YOUR SIDE · PRIVATE</p>
      <p class="muted small">Write it honestly, even if it's messy. ${esc(partnerName())} will never see these exact words.</p>
      <textarea id="rp-side" rows="8" maxlength="3000" placeholder="What happened, from where you stood?\nWhat did you feel (hurt, ignored, embarrassed, tired…)?\nWhat do you need from ${esc(partnerName())}?"></textarea>
      <div class="row-actions"><button class="primary" id="rp-submit" type="button">Share my side</button>${cancel}</div>
      <p class="muted small">${data.partner_submitted ? `${esc(partnerName())} has already written their side.` : nudge}</p></div>`;
    $("rp-submit").onclick = async () => {
      const side = $("rp-side").value.trim();
      if (side.length < 10) return toast("Write a little more, so the AI can understand you.", "warn");
      const btn = $("rp-submit"); busy(btn, true, "Saving…");
      const { error } = await sb.rpc("bu_repair_submit", { p_repair: a.id, p_side: side });
      busy(btn, false);
      if (error) return toast(error.message, "warn");
      openRepair();
    };
    bindCancel(a.id);
    return;
  }

  // Cooling down / waiting
  const readyAt = Math.max(Date.parse(data.mine.cool_until), data.partner_cool_until ? Date.parse(data.partner_cool_until) : 0);
  body.innerHTML = `${topic}<div class="panel tool-panel cooldown">
      <div class="breath"><div class="breath-ring"></div><span id="breath-word">Breathe in</span></div>
      <div><p class="eyebrow">2 MINUTES TO REFLECT · <span id="cool-left"></span></p>
      <h3>Good that you've put your side into words.</h3>
      <p>To be clear: in a fight, no one is right or wrong. There are just two perspectives. While I create a repair for the two of you, take 2 minutes to reflect:</p>
      <p class="reflect-q">What might have made ${esc(partnerName())} react the way they did? What could they have been feeling, or needing, in that moment?</p>
      <p class="muted small" id="cool-partner"></p></div></div>
      <div class="panel tool-panel"><p class="eyebrow">WHAT YOU WROTE · ONLY YOU SEE THIS</p><p class="muted">${lines(data.mine.side)}</p>${cancel}</div>`;
  bindCancel(a.id);
  const words = ["Breathe in", "Hold", "Breathe out"]; let wi = 0;
  const tick = async () => {
    const myLeft = Date.parse(data.mine.cool_until) - Date.now();
    const sec = Math.max(0, Math.ceil(myLeft / 1000));
    $("cool-left").textContent = myLeft > 0 ? `${Math.floor(sec / 60)}:${String(sec % 60).padStart(2, "0")} left` : data.partner_submitted ? "Your repair is almost ready" : "Done reflecting";
    $("cool-partner").innerHTML = data.partner_submitted
      ? (Date.now() < readyAt ? `${esc(partnerName())} has written their side and is reflecting too.` : `Both of you are ready. Creating your repair…`)
      : `${esc(partnerName())} hasn't written their side yet. ${nudge}`;
  };
  let n = 0;
  tick();
  T.repairTimer = setInterval(() => { tick(); if (n++ % 4 === 0) $("breath-word").textContent = words[wi++ % 3]; }, 1000);
  const check = async () => {
    const { data: d } = await sb.rpc("bu_repair_state");
    if (!d?.active) return openRepair();
    if (d.active.status !== "open") return openRepair();
    if (d.partner_submitted && Date.now() >= Math.max(Date.parse(d.mine.cool_until), Date.parse(d.partner_cool_until))) {
      clearInterval(T.repairPoll);
      const { error } = await tool({ action: "repair_generate", repair_id: a.id });
      if (error) toast(error, "warn");
      openRepair();
    } else if (d.partner_submitted !== data.partner_submitted) { data.partner_submitted = d.partner_submitted; data.partner_cool_until = d.partner_cool_until; }
  };
  T.repairPoll = setInterval(check, 5000);
  check();
}
function bindCancel(id) {
  $("rp-cancel") && ($("rp-cancel").onclick = async () => {
    if (!confirm("Cancel this repair? What you wrote will be kept only for Ashwini's review.")) return;
    stopRepairTimers();
    const { error } = await sb.rpc("bu_repair_finish", { p_repair: id, p_status: "cancelled" });
    if (error) { toast("Couldn't cancel: " + error.message, "warn"); return openRepair(); }
    toast("Repair cancelled.", "good");
    renderClient();
  });
}

/* =====================================================================
 * 2. Help me say this
 * ===================================================================== */
function openSay() {
  toolHead("HELP ME SAY THIS", "Say what you mean, without starting a fight",
    "Paste the message you're about to send. Ashwini AI rewrites it so it's kind but still says what you need. We don't save what you paste.");
  const to = [["partner", partnerName()], ["mil", "Mother-in-law"], ["fil", "Father-in-law"], ["parent", "My parent"], ["other", "Someone else"]];
  $("tool-body").innerHTML = `<div class="panel tool-panel">
      <p class="field-label">Who is it for?</p>
      <div class="chips" id="say-to">${to.map(([v, l], i) => `<button type="button" class="chip ${i ? "" : "on"}" data-v="${v}">${esc(l)}</button>`).join("")}</div>
      <textarea id="say-text" rows="6" maxlength="2000" placeholder="e.g. You never help with anything at home and then you act like you're tired. I'm done doing everything."></textarea>
      <button class="primary" id="say-go" type="button">Make it kinder</button>
    </div><div id="say-out"></div>`;
  let toV = "partner";
  $("say-to").querySelectorAll(".chip").forEach((c) => (c.onclick = () => { toV = c.dataset.v; $("say-to").querySelectorAll(".chip").forEach((x) => x.classList.toggle("on", x === c)); }));
  $("say-go").onclick = async () => {
    const text = $("say-text").value.trim();
    if (!text) return;
    const btn = $("say-go"); busy(btn, true, "Rewriting…");
    const { data, error } = await tool({ action: "rephrase", text, to: toV });
    busy(btn, false);
    if (error) return toast(error, "warn");
    window.track?.("rephrase", { to: toV });
    $("say-out").innerHTML = (data.safety ? `<div class="callout callout-gold">${esc(data.changed)}<br>If you or anyone is unsafe, call 112 or the Women's Helpline 181. For mental-health support, Tele-MANAS 14416.</div>` : "") +
      data.versions.map((v, i) => `<div class="panel tool-panel say-version"><p class="eyebrow">${esc(v.label.toUpperCase())}</p><p class="big-read" id="say-v${i}">${lines(v.text)}</p>
        <div class="row-actions"><button class="secondary small-btn" data-copy="${i}" type="button">Copy</button><a class="primary small-btn" target="_blank" rel="noopener" href="${waShare(v.text)}">Send on WhatsApp</a></div></div>`).join("") +
      (data.safety ? "" : `<p class="muted small say-note">${esc(data.changed)}</p>`);
    document.querySelectorAll("[data-copy]").forEach((b) => (b.onclick = () => copyText(data.versions[b.dataset.copy].text, b)));
  };
}

/* =====================================================================
 * 3. Family conversations: scripts, practice, visits & festivals
 * ===================================================================== */
const FAMILY_PEOPLE = ["Amma", "Appa", "Mother-in-law", "Father-in-law", "My sibling"];
const FAMILY_SITUATIONS = ["Visiting less often on weekends", "Money we send home", "Saying no to a family event", "Pressure about having children", "Standing up for my partner", "Sharing housework fairly", "Telling them we're moving out or relocating", "Our wedding or festival plans"];
const FESTIVALS = ["Diwali", "Pongal", "Sankranti", "Onam", "Ugadi", "Holi", "Navratri", "Durga Puja", "Ganesh Chaturthi", "Raksha Bandhan", "Karva Chauth", "Eid", "Christmas", "New Year", "Varalakshmi Vratham", "Wedding", "Birthday", "Anniversary"];
let famTab = "script";
const fam = { person: "Amma", situation: FAMILY_SITUATIONS[0], details: "", transcript: [] };

function openFamily(tab) {
  toolHead("FAMILY CONVERSATIONS", "Talking to family, without the fallout",
    "Get the words for hard conversations with parents and in-laws, practise them with Ashwini AI playing Amma or Appa, and keep time with both families fair.");
  famTab = tab || famTab;
  $("tool-body").innerHTML = `<div class="tool-tabs" id="fam-tabs">${[["script", "Scripts"], ["practice", "Practise"], ["visits", "Visits & festivals"]].map(([k, l]) => `<button type="button" class="ttab ${famTab === k ? "on" : ""}" data-t="${k}">${l}</button>`).join("")}</div><div id="fam-body"></div>`;
  $("fam-tabs").querySelectorAll(".ttab").forEach((b) => (b.onclick = () => openFamily(b.dataset.t)));
  ({ script: famScript, practice: famPractice, visits: famVisits })[famTab]();
}
function famPicker() {
  return `<p class="field-label">Who do you need to talk to?</p>
    <div class="chips" id="fam-person">${FAMILY_PEOPLE.map((p) => `<button type="button" class="chip ${fam.person === p ? "on" : ""}" data-v="${p}">${p}</button>`).join("")}<input class="chip-input" id="fam-person-other" placeholder="Someone else (e.g. Ma, Papa, Athai)" value="${FAMILY_PEOPLE.includes(fam.person) ? "" : esc(fam.person)}"></div>
    <p class="field-label">About what?</p>
    <div class="chips" id="fam-sit">${FAMILY_SITUATIONS.map((s) => `<button type="button" class="chip ${fam.situation === s ? "on" : ""}" data-v="${esc(s)}">${esc(s)}</button>`).join("")}</div>
    <textarea id="fam-details" rows="3" maxlength="1500" placeholder="Anything that helps: what's been happening, what you want, how they usually react">${esc(fam.details)}</textarea>`;
}
function bindPicker() {
  $("fam-person").querySelectorAll(".chip").forEach((c) => (c.onclick = () => { fam.person = c.dataset.v; $("fam-person-other").value = ""; $("fam-person").querySelectorAll(".chip").forEach((x) => x.classList.toggle("on", x === c)); }));
  $("fam-person-other").oninput = (e) => { if (e.target.value.trim()) { fam.person = e.target.value.trim(); $("fam-person").querySelectorAll(".chip").forEach((x) => x.classList.remove("on")); } };
  $("fam-sit").querySelectorAll(".chip").forEach((c) => (c.onclick = () => { fam.situation = c.dataset.v; $("fam-sit").querySelectorAll(".chip").forEach((x) => x.classList.toggle("on", x === c)); }));
  $("fam-details").oninput = (e) => (fam.details = e.target.value);
}
function famScript() {
  $("fam-body").innerHTML = `<div class="panel tool-panel">${famPicker()}<button class="primary" id="fam-go" type="button">Write my script</button></div><div id="fam-out"></div>`;
  bindPicker();
  $("fam-go").onclick = async () => {
    const btn = $("fam-go"); busy(btn, true, "Writing…");
    const { data, error } = await tool({ action: "script", person: fam.person, situation: fam.situation, details: fam.details });
    busy(btn, false);
    if (error) return toast(error, "warn");
    window.track?.("script", { situation: fam.situation });
    const s = data.script;
    $("fam-out").innerHTML = `<div class="panel tool-panel script">
      <p class="eyebrow">WHEN</p><p>${esc(s.when)}</p>
      <p class="eyebrow">START WITH</p><blockquote class="say-line">${lines(s.opening)}</blockquote>
      <p class="eyebrow">WHAT TO GET ACROSS</p><ul>${(s.points || []).map((p) => `<li>${esc(p)}</li>`).join("")}</ul>
      <p class="eyebrow">IF ${esc(fam.person.toUpperCase())} SAYS…</p>${(s.reactions || []).map((r) => `<div class="reaction"><p class="they">“${esc(r.they)}”</p><p class="you">You: “${esc(r.you)}”</p></div>`).join("")}
      <p class="eyebrow">AVOID</p><ul class="avoid">${(s.avoid || []).map((p) => `<li>${esc(p)}</li>`).join("")}</ul>
      <p class="eyebrow">END WITH</p><blockquote class="say-line">${lines(s.close)}</blockquote>
      <div class="row-actions"><button class="primary" id="fam-practise" type="button">Practise this with ${esc(fam.person)}</button></div></div>`;
    $("fam-practise").onclick = () => { fam.transcript = []; openFamily("practice"); };
  };
}
function famPractice() {
  if (!fam.transcript.length) {
    $("fam-body").innerHTML = `<div class="panel tool-panel">${famPicker()}<p class="muted small">Ashwini AI will play ${esc(fam.person)} realistically: loving, a bit stubborn, sometimes emotional. Stay calm and clear, and see how they soften.</p><button class="primary" id="pr-start" type="button">Start practising</button></div>`;
    bindPicker();
    $("pr-start").onclick = async () => { const b = $("pr-start"); busy(b, true, "Starting…"); await practiceTurn(); };
    return;
  }
  $("fam-body").innerHTML = `<div class="panel tool-panel practice">
      <div class="practice-head"><b>Practising with ${esc(fam.person)}</b><span class="muted small">${esc(fam.situation)}</span></div>
      <div class="practice-log" id="pr-log">${fam.transcript.map((t) => `<div class="pr-msg ${t.role}"><span>${t.role === "me" ? "You" : esc(fam.person)}</span>${lines(t.text)}</div>`).join("")}</div>
      <form class="pr-form" id="pr-form"><textarea id="pr-input" rows="2" placeholder="What would you say?"></textarea><button class="primary" type="submit">Say it</button></form>
      <div class="row-actions"><button class="secondary" id="pr-feedback" type="button">How did I do?</button><button class="text-btn" id="pr-restart" type="button">Start over</button></div>
      <div id="pr-fb"></div></div>`;
  const log = $("pr-log"); log.scrollTop = log.scrollHeight;
  $("pr-form").onsubmit = async (e) => {
    e.preventDefault();
    const text = $("pr-input").value.trim();
    if (!text) return;
    fam.transcript.push({ role: "me", text });
    famPractice();
    $("pr-log").insertAdjacentHTML("beforeend", `<div class="pr-msg them typing"><span>${esc(fam.person)}</span>…</div>`);
    await practiceTurn();
  };
  $("pr-restart").onclick = () => { fam.transcript = []; famPractice(); };
  $("pr-feedback").onclick = async () => {
    const b = $("pr-feedback"); busy(b, true, "Thinking…");
    window.track?.("practice_feedback");
    const { data, error } = await tool({ action: "practice_feedback", person: fam.person, situation: fam.situation, details: fam.details, transcript: fam.transcript });
    busy(b, false);
    if (error) return toast(error, "warn");
    const f = data.feedback;
    $("pr-fb").innerHTML = `<div class="feedback"><p class="eyebrow">WHAT WENT WELL</p><ul>${f.went_well.map((x) => `<li>${esc(x)}</li>`).join("")}</ul><p class="eyebrow">TRY NEXT TIME</p><ul>${f.try_next.map((x) => `<li>${esc(x)}</li>`).join("")}</ul><p class="eyebrow">A LINE TO USE</p><blockquote class="say-line">${esc(f.better_line)}</blockquote></div>`;
  };
}
async function practiceTurn() {
  const { data, error } = await tool({ action: "practice", person: fam.person, situation: fam.situation, details: fam.details, transcript: fam.transcript });
  if (error) { toast(error, "warn"); return famPractice(); }
  if (fam.transcript.length === 0) window.track?.("practice", { situation: fam.situation });
  fam.transcript.push({ role: "them", text: data.reply });
  famPractice();
  $("pr-input")?.focus();
}

async function famVisits() {
  const members = T.s.members;
  const famName = (uid) => { const m = members.find((x) => x.user_id === uid); return m ? (m.is_me ? "My family" : `${m.name}'s family`) : "Family"; };
  const { data: visits, error } = await sb.from("bu_family_visits").select("*").eq("relationship_id", T.s.relationship_id).order("start_date", { ascending: false });
  if (error) return ($("fam-body").innerHTML = `<p class="muted">${esc(error.message)}</p>`);
  const today = new Date().toISOString().slice(0, 10);
  const yearAgo = new Date(Date.now() - 365 * 864e5).toISOString().slice(0, 10);
  const days = Object.fromEntries(members.map((m) => [m.user_id, 0]));
  (visits || []).filter((v) => v.start_date >= yearAgo && v.start_date <= today).forEach((v) => (days[v.family_of] = (days[v.family_of] || 0) + v.days));
  const total = Object.values(days).reduce((a, b) => a + b, 0);
  const bar = members.length === 2 && total
    ? `<div class="balance"><div class="balance-bar">${members.map((m, i) => `<span class="seg seg${i}" style="width:${(days[m.user_id] / total) * 100}%"></span>`).join("")}</div>
       <div class="balance-legend">${members.map((m, i) => `<span><i class="dot seg${i}"></i>${esc(famName(m.user_id))}: <b>${days[m.user_id]} day${days[m.user_id] === 1 ? "" : "s"}</b></span>`).join("")}</div>
       <p class="muted small">${balanceNote(days, members, famName)}</p></div>`
    : `<p class="muted small">Add the visits and festivals you've spent with each family. You'll see how balanced the last 12 months have been.</p>`;
  // Whose turn for each festival
  const festivalsDone = {};
  (visits || []).filter((v) => v.kind === "festival" && v.start_date <= today && v.occasion).forEach((v) => { const k = v.occasion.toLowerCase(); if (!festivalsDone[k]) festivalsDone[k] = v; });
  const turns = Object.values(festivalsDone).slice(0, 4).map((v) => `<li><b>${esc(v.occasion)}</b> was last with ${esc(famName(v.family_of).replace("My family", "your family"))} (${new Date(v.start_date).getFullYear()}).</li>`).join("");
  const row = (v) => `<li class="visit"><div><b>${esc(v.occasion || { festival: "Festival", visit: "Visit", stay: "Stay", event: "Family event" }[v.kind])}</b> · ${esc(famName(v.family_of))}<small>${fmtDate(v.start_date)}${v.days > 1 ? ` · ${v.days} days` : ""}${v.notes ? ` · ${esc(v.notes)}` : ""}</small></div><button class="text-btn small" data-del="${v.id}" type="button">Remove</button></li>`;
  const upcoming = (visits || []).filter((v) => v.start_date > today).reverse();
  const past = (visits || []).filter((v) => v.start_date <= today).slice(0, 12);
  $("fam-body").innerHTML = `<div class="panel tool-panel"><p class="eyebrow">THE LAST 12 MONTHS</p>${bar}${turns ? `<ul class="turns">${turns}</ul>` : ""}</div>
    <div class="panel tool-panel"><p class="eyebrow">ADD A VISIT OR FESTIVAL</p>
      <form class="visit-form" id="visit-form">
        <div class="chips" id="v-fam">${members.map((m, i) => `<button type="button" class="chip ${i ? "" : "on"}" data-v="${m.user_id}">${esc(famName(m.user_id))}</button>`).join("")}</div>
        <div class="visit-fields">
          <label>What<select id="v-kind"><option value="festival">Festival</option><option value="visit">Visit (a day)</option><option value="stay">Stay (overnight)</option><option value="event">Family event</option></select></label>
          <label>Occasion<input id="v-occ" list="festival-list" maxlength="80" placeholder="e.g. Diwali"></label>
          <label>Date<input id="v-date" type="date" required></label>
          <label>Days<input id="v-days" type="number" min="1" max="90" value="1"></label>
        </div>
        <input id="v-notes" maxlength="300" placeholder="Notes (optional)">
        <datalist id="festival-list">${FESTIVALS.map((f) => `<option>${f}</option>`).join("")}</datalist>
        <button class="primary" type="submit">Add</button>
      </form></div>
    ${upcoming.length ? `<div class="panel tool-panel"><p class="eyebrow">COMING UP</p><ul class="visit-list">${upcoming.map(row).join("")}</ul></div>` : ""}
    ${past.length ? `<div class="panel tool-panel"><p class="eyebrow">RECENT</p><ul class="visit-list">${past.map(row).join("")}</ul></div>` : ""}`;
  let famOf = members[0].user_id;
  $("v-fam").querySelectorAll(".chip").forEach((c) => (c.onclick = () => { famOf = c.dataset.v; $("v-fam").querySelectorAll(".chip").forEach((x) => x.classList.toggle("on", x === c)); }));
  $("visit-form").onsubmit = async (e) => {
    e.preventDefault();
    const row = { relationship_id: T.s.relationship_id, family_of: famOf, kind: $("v-kind").value, occasion: $("v-occ").value.trim() || null,
      start_date: $("v-date").value, days: Math.max(1, Math.min(90, Number($("v-days").value) || 1)), notes: $("v-notes").value.trim() || null };
    const { error } = await sb.from("bu_family_visits").insert(row);
    if (error) return toast(error.message, "warn");
    famVisits();
  };
  document.querySelectorAll("[data-del]").forEach((b) => (b.onclick = async () => {
    const { error } = await sb.from("bu_family_visits").delete().eq("id", b.dataset.del);
    if (error) return toast(error.message, "warn");
    famVisits();
  }));
}
function balanceNote(days, members, famName) {
  const [a, b] = members.map((m) => days[m.user_id] || 0);
  const tot = a + b;
  if (tot < 3) return "";
  const share = a / tot;
  if (share > 0.35 && share < 0.65) return "Nicely balanced between both families.";
  const more = share >= 0.65 ? members[0] : members[1], less = share >= 0.65 ? members[1] : members[0];
  return `More time has gone to ${esc(famName(more.user_id).replace("My family", "your family"))}. Could the next festival or long weekend be with ${esc(famName(less.user_id).replace("My family", "your family"))}?`;
}

/* =====================================================================
 * 4. Decision guides
 * ===================================================================== */
async function openDecisions(openId) {
  toolHead("BIG DECISIONS", "Decide together, not around each other",
    `Each of you answers a few questions on your own. Once you've both answered, you see each other's answers and Ashwini AI lays out where you agree, where you differ and a fair way forward.`);
  if (!T.decisionTopics) {
    const { data, error } = await tool({ action: "decision_topics" });
    if (error) return ($("tool-body").innerHTML = `<p class="muted">${esc(error)}</p>`);
    T.decisionTopics = data.topics;
  }
  const { data: list } = await sb.rpc("bu_decisions_state");
  const byTopic = Object.fromEntries((list || []).map((d) => [d.topic, d]));
  if (openId) { const d = (list || []).find((x) => x.id === openId); if (d) return decisionDetail(d); }
  $("tool-body").innerHTML = `<div class="decision-grid">${Object.entries(T.decisionTopics).map(([k, t]) => {
    const d = byTopic[k];
    const st = !d ? "Not started" : d.status === "summarised" ? "Summary ready" : d.mine && d.partner ? "Both answered" : d.mine ? `Waiting for ${partnerName()}` : d.partner_submitted ? `${partnerName()} has answered` : "Started";
    return `<button class="panel decision-tile" type="button" data-topic="${k}"><b>${esc(t.title)}</b><small>${esc(t.intro)}</small><span class="status ${d ? "on" : ""}">${esc(st)}</span></button>`;
  }).join("")}</div>`;
  document.querySelectorAll("[data-topic]").forEach((b) => (b.onclick = async () => {
    if (!T.partner) return toast("Invite your partner first. Decisions need both of you.", "warn");
    const { data: id, error } = await sb.rpc("bu_decision_start", { p_topic: b.dataset.topic });
    if (error) return toast(error.message, "warn");
    openDecisions(id);
  }));
}
function decisionDetail(d, editing = false) {
  const t = T.decisionTopics[d.topic];
  toolHead("BIG DECISIONS", t.title, esc(t.intro));
  const back = `<button class="text-btn" id="dc-back" type="button">‹ All decisions</button>`;
  if (!d.mine || editing) {
    $("tool-body").innerHTML = `${back}<div class="panel tool-panel"><p class="muted small">Answer on your own. ${esc(partnerName())} sees your answers only after they've answered too.</p>
      <form id="dc-form">${t.questions.map((q, i) => `<label class="field-label">${i + 1}. ${esc(q.q)}<textarea data-q="${q.id}" rows="3" maxlength="1200">${esc(d.mine?.[q.id] || "")}</textarea></label>`).join("")}
      <button class="primary" type="submit">Share my answers</button></form></div>`;
    $("dc-form").onsubmit = async (e) => {
      e.preventDefault();
      const answers = {}; e.target.querySelectorAll("[data-q]").forEach((x) => (answers[x.dataset.q] = x.value.trim()));
      if (Object.values(answers).filter(Boolean).length < 3) return toast("Answer at least three questions.", "warn");
      const { error } = await sb.rpc("bu_decision_submit", { p_decision: d.id, p_answers: answers });
      if (error) return toast(error.message, "warn");
      openDecisions(d.id);
    };
  } else {
    const ans = (a) => t.questions.map((q) => `<div class="qa"><p class="q">${esc(q.q)}</p><p>${a?.[q.id] ? lines(a[q.id]) : '<span class="muted">Skipped</span>'}</p></div>`).join("");
    $("tool-body").innerHTML = `${back}
      <div class="decision-cols"><div class="panel tool-panel"><p class="eyebrow">YOUR ANSWERS</p>${ans(d.mine)}<button class="text-btn small" id="dc-edit" type="button">Edit my answers</button></div>
      <div class="panel tool-panel"><p class="eyebrow">${esc(partnerName().toUpperCase())}'S ANSWERS</p>${d.partner ? ans(d.partner) : `<p class="muted">${esc(partnerName())} hasn't answered yet.</p><a class="text-btn small" target="_blank" rel="noopener" href="${waShare(`I've answered "${t.title}" on Between Us. Answer it too, so we can see where we both stand: ${APP_URL}`)}">Ask on WhatsApp</a>`}</div></div>
      <div id="dc-summary"></div>`;
    $("dc-edit").onclick = () => decisionDetail(d, true);
    if (d.partner) {
      if (d.summary) renderDecisionSummary(JSON.parse(d.summary));
      else {
        $("dc-summary").innerHTML = `<div class="panel tool-panel center-panel"><p>You've both answered.</p><button class="primary" id="dc-sum" type="button">Get Ashwini AI's summary</button></div>`;
        $("dc-sum").onclick = async () => {
          const b = $("dc-sum"); busy(b, true, "Reading both sides…");
          const { data, error } = await tool({ action: "decision_summary", decision_id: d.id });
          if (!error) window.track?.("decision_summary", { topic: d.topic });
          busy(b, false);
          if (error) return toast(error, "warn");
          renderDecisionSummary(data.summary);
        };
      }
    }
  }
  $("dc-back").onclick = () => openDecisions();
}
function renderDecisionSummary(s) {
  const li = (arr) => `<ul>${(arr || []).map((x) => `<li>${esc(x)}</li>`).join("")}</ul>`;
  $("dc-summary").innerHTML = `<div class="panel tool-panel summary">
    <p class="eyebrow">WHERE YOU AGREE</p>${li(s.agree)}
    <p class="eyebrow">WHERE YOU SEE IT DIFFERENTLY</p>${li(s.differ)}
    <p class="eyebrow">WHAT MATTERS UNDERNEATH</p>${Object.entries(s.underneath || {}).map(([n, v]) => `<p><b>${esc(n)}:</b> ${esc(v)}</p>`).join("")}
    <p class="eyebrow">OPTIONS</p><div class="options">${(s.options || []).map((o) => `<div class="option"><b>${esc(o.title)}</b><p><span class="good">Good:</span> ${esc(o.good)}</p><p><span class="hard">Hard:</span> ${esc(o.hard)}</p></div>`).join("")}</div>
    ${s.family ? `<p class="eyebrow">WITH YOUR FAMILIES</p><p>${esc(s.family)}</p>` : ""}
    <p class="eyebrow">ONE STEP THIS WEEK</p><p class="big-read">${esc(s.next_step)}</p>
    <div class="row-actions"><button class="secondary" id="dc-agree" type="button">Save as an agreement</button>${s.ashwini ? `<a class="primary wa-btn" href="${bookLink()}" target="_blank" rel="noopener">Talk it through with Ashwini</a>` : ""}</div></div>`;
  $("dc-agree").onclick = () => openAgreeDialog(s.next_step || "", "ashwini_ai");
}

/* =====================================================================
 * 5. Weekly surprise date
 * ===================================================================== */
async function renderDate() {
  const body = $("date-body"), cd = $("date-countdown");
  if (!body || !T.s) return;
  const { data, error } = await tool({ action: "date_current" });
  if (error) { body.innerHTML = `<p class="muted small">${esc(error)}</p>`; return; }
  if (data.needs_settings) {
    cd.classList.add("hidden");
    body.innerHTML = `<h2>A surprise date, every week</h2><p class="muted small">Tell us your city and budget. Every Friday evening, Ashwini AI plans a date made for the two of you.</p><button class="primary" id="date-setup" type="button">Set city and budget</button>`;
    $("date-setup").onclick = openSettings;
    return;
  }
  const i = data.idea;
  cd.textContent = data.previous ? `Next surprise in ${until(data.next_unlock_at)}` : `New one in ${until(data.next_unlock_at)}`;
  cd.classList.remove("hidden");
  if (data.previous && (!i || i.done_at)) {
    body.innerHTML = `<div class="date-locked"><span>🎁</span><h2>Your next surprise date unlocks Friday, 6 PM</h2><p class="muted small">Ashwini AI is planning something for ${esc(T.s.city)}${T.s.locality ? `, near ${esc(T.s.locality)}` : ""}. ${i ? `Last time: <b>${esc(i.title)}</b>.` : ""}</p></div>`;
    return;
  }
  const steps = String(i.plan).split(/\n+/).filter(Boolean).map((l) => `<li>${esc(l.replace(/^(\s*[-•*]\s+|\s*\d+[.)]\s+)/, ""))}</li>`).join("");
  const stars = (r) => [1, 2, 3, 4, 5].map((n) => `<button type="button" class="heart ${r >= n ? "on" : ""}" data-r="${n}" aria-label="${n} of 5">♥</button>`).join("");
  body.innerHTML = `${data.previous ? `<p class="muted small">From last week, still to do:</p>` : ""}<h2>${esc(i.title)}</h2>
    ${i.why ? `<p class="date-why">${esc(i.why)}</p>` : ""}<ol class="date-plan">${steps}</ol>
    ${i.budget_note ? `<p class="muted small">Budget: ${esc(i.budget_note)}</p>` : ""}
    ${i.done_at ? `<div class="date-done"><p><b>Done!</b> How was it?</p><div class="hearts" id="date-hearts">${stars(i.rating || 0)}</div>
        <input id="date-memory" maxlength="500" placeholder="A moment you want to remember (optional)" value="${esc(i.memory || "")}"></div>`
      : `<div class="row-actions"><button class="primary" id="date-did" type="button">✓ We went on this date</button>${!i.swapped && !data.previous ? `<button class="text-btn small" id="date-swap" type="button">Not for us? Swap it once</button>` : ""}</div>`}`;
  $("date-did") && ($("date-did").onclick = async () => {
    const { error } = await sb.from("bu_date_ideas").update({ done_at: new Date().toISOString(), done_by: state.user.id }).eq("id", i.id);
    if (error) return toast(error.message, "warn");
    toast("Lovely. Rate it so next week's surprise gets even better.", "good");
    renderDate();
  });
  $("date-swap") && ($("date-swap").onclick = async (e) => {
    busy(e.target, true, "Planning another…");
    const { error } = await tool({ action: "date_swap" });
    if (!error) window.track?.("date_swap");
    if (error) { busy(e.target, false); return toast(error, "warn"); }
    renderDate();
  });
  $("date-hearts")?.querySelectorAll(".heart").forEach((h) => (h.onclick = async () => {
    await sb.from("bu_date_ideas").update({ rating: Number(h.dataset.r) }).eq("id", i.id);
    $("date-hearts").querySelectorAll(".heart").forEach((x) => x.classList.toggle("on", Number(x.dataset.r) <= Number(h.dataset.r)));
  }));
  $("date-memory") && ($("date-memory").onchange = async (e) => { await sb.from("bu_date_ideas").update({ memory: e.target.value.trim() || null }).eq("id", i.id); toast("Saved.", "good"); });
}

/* =====================================================================
 * 6. Love-language challenge
 * ===================================================================== */
async function renderLove() {
  const body = $("love-body");
  if (!body) return;
  if (!T.partner) { body.innerHTML = `<h2>Love that lands</h2><p class="muted small">Once your partner joins, you'll get a small weekly challenge to show love the way they feel it most.</p>`; return; }
  const { data, error } = await tool({ action: "love_current" });
  if (error) { body.innerHTML = `<p class="muted small">${esc(error)}</p>`; return; }
  // Your partner's challenge is built from how *you* feel loved: a 20-second nudge if that's missing.
  const askMine = window.myProfileAnswers && !window.myProfileAnswers.feel_loved
    ? `<p class="incoming">💛 Want ${esc(partnerName())} to get a challenge for you too? <button class="text-btn" type="button" id="love-mine">Answer 4 quick romance questions</button></p>` : "";
  const bindMine = () => { const b = $("love-mine"); if (b) b.onclick = () => window.openProfileSection?.("romance"); };
  if (data.needs_partner_profile) {
    body.innerHTML = `<h2>Love that lands</h2><p class="muted small">When ${esc(partnerName())} answers 4 quick romance questions, you'll get a weekly challenge built around how they feel loved.</p><button class="secondary" type="button" id="love-nudge">Nudge on WhatsApp</button>${askMine}`;
    $("love-nudge").onclick = () => window.open("https://wa.me/?text=" + encodeURIComponent(`Can you answer the 4 romance questions in Between Us? Takes 20 seconds, and I get a little weekly challenge to love you the way you like: ${location.origin + location.pathname}`), "_blank");
    bindMine();
    return;
  }
  const c = data.challenge;
  const done = c.tasks.filter((t) => t.done).length;
  const inc = data.incoming;
  body.innerHTML = `<h2>${esc(c.title)}</h2><p class="date-why">${esc(c.why || "")}</p>
    <ul class="love-tasks">${c.tasks.map((t, i) => `<li><label><input type="checkbox" data-i="${i}" ${t.done ? "checked" : ""}><span>${esc(t.text)}</span></label></li>`).join("")}</ul>
    <div class="love-foot"><span class="progress"><i style="width:${(done / c.tasks.length) * 100}%"></i></span><small>${done} of ${c.tasks.length} done · it's a surprise for ${esc(partnerName())}</small></div>
    ${inc ? `<p class="incoming">💛 ${esc(partnerName())} is doing a challenge for you this week: <b>${inc.done} of ${inc.total}</b> done.</p>` : ""}${inc ? "" : askMine}`;
  bindMine();
  body.querySelectorAll("[data-i]").forEach((cb) => (cb.onchange = async () => {
    const { error } = await sb.rpc("bu_love_toggle", { p_id: c.id, p_index: Number(cb.dataset.i), p_done: cb.checked });
    if (error) return toast(error.message, "warn");
    c.tasks[cb.dataset.i].done = cb.checked;
    const d = c.tasks.filter((t) => t.done).length;
    body.querySelector(".progress i").style.width = (d / c.tasks.length) * 100 + "%";
    body.querySelector(".love-foot small").textContent = `${d} of ${c.tasks.length} done · it's a surprise for ${partnerName()}`;
    if (d === c.tasks.length) toast(`All done. ${partnerName()} is lucky to have you.`, "good");
  }));
}

/* =====================================================================
 * Ashwini's view (therapist workspace)
 * ===================================================================== */
window.renderAdminExtras = async (rel, partners, nameOf) => {
  const box = $("admin-extras");
  if (!box) return;
  const rid = rel.relationship_id;
  const [{ data: reps }, { data: sides }, { data: decs }, { data: dates }] = await Promise.all([
    sb.from("bu_repairs").select("*").eq("relationship_id", rid).order("created_at", { ascending: false }).limit(6),
    sb.from("bu_repair_sides").select("repair_id,user_id,side,feeling_after,submitted_at"),
    sb.from("bu_decisions").select("topic,status,summary,created_at").eq("relationship_id", rid).order("created_at", { ascending: false }),
    sb.from("bu_date_ideas").select("title,week_start,done_at,rating").eq("relationship_id", rid).order("week_start", { ascending: false }).limit(6),
  ]);
  const repHtml = (reps || []).map((r) => {
    const ss = (sides || []).filter((s) => s.repair_id === r.id);
    return `<div class="admin-repair"><p><b>${esc(r.topic || "Fight")}</b> · ${esc(r.theme || "—")} · ${esc(r.status)} · ${fmtDate(r.created_at)}${r.repeat_count >= 2 ? ` · <span class="badge">repeat ×${r.repeat_count + 1}</span>` : ""}</p>
      ${ss.map((s) => `<p class="muted small"><b>${esc(nameOf(s.user_id))}:</b> ${esc(s.side)}${s.feeling_after ? ` <i>(after: ${esc(s.feeling_after)})</i>` : ""}</p>`).join("")}</div>`;
  }).join("");
  const decHtml = (decs || []).map((d) => {
    let next = ""; try { next = JSON.parse(d.summary || "{}").next_step || ""; } catch {}
    return `<li>${esc(d.topic.replace(/_/g, " "))} · ${esc(d.status)}${next ? `<small>Next step: ${esc(next)}</small>` : ""}</li>`;
  }).join("");
  const dateHtml = (dates || []).map((d) => `<li>${esc(d.title)}<small>${fmtDate(d.week_start)} · ${d.done_at ? `done${d.rating ? `, rated ${d.rating}/5` : ""}` : "not done"}</small></li>`).join("");
  box.innerHTML = `<div class="thread"><h3>Fight repairs <small>${(reps || []).length}</small></h3>${repHtml || '<p class="muted small">None yet.</p>'}</div>
    <div class="thread admin-daily"><div><h4>Big decisions</h4><ul>${decHtml || '<li class="muted">None yet.</li>'}</ul></div><div><h4>Surprise dates</h4><ul>${dateHtml || '<li class="muted">None yet.</li>'}</ul></div></div>`;
};
