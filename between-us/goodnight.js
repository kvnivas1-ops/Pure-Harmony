/* Between Us — GoodNight: a 2-minute ritual at the end of the day.
 * Each partner shares how their day was, one thank-you, one wish for tomorrow and (optionally) an answer to
 * tonight's question, written by Ashwini AI from the couple memory. Neither sees the other's card until both
 * are done. Then the cards open together: you can react and reply, Ashwini AI leaves a short note, and each
 * wish becomes the other partner's mission for tomorrow ("I'll do it" → "Done" → "Did it happen?").
 * Opens by itself the first time someone opens the app after 8:30 pm (until 4 am).
 * Loaded after app.js; uses its globals ($, sb, esc, show, toast, busy, callFn, renderClient, state). */

const GN = { state: null, steps: [], step: 0, draft: {}, poll: null, notePoll: null, book: [], bookMore: true, question: null };
const GN_MOODS = [
  { v: "great", e: "😄", l: "Great" }, { v: "good", e: "🙂", l: "Good" }, { v: "okay", e: "😐", l: "Okay" },
  { v: "low", e: "😔", l: "Low" }, { v: "rough", e: "😣", l: "Rough" },
];
const GN_REACTIONS = ["❤️", "🤗", "😂", "🥹", "🙏"];
const gnMood = (v) => GN_MOODS.find((m) => m.v === v) || GN_MOODS[2];
const gnPartner = () => GN.state?.partner_name || "your partner";
const gnBlank = () => ({ mood: "", high: "", low: "", thanks: "", wish: "", answer: "" });
GN.draft = gnBlank();

// GoodNight time: 8:30 pm to 4 am on the person's own clock.
function gnIsTime(d = new Date()) {
  const mins = d.getHours() * 60 + d.getMinutes();
  return mins >= 20 * 60 + 30 || mins < 4 * 60;
}
const gnNightLabel = (iso) => new Date(iso + "T12:00:00").toLocaleDateString("en-IN", { weekday: "short", day: "numeric", month: "short" });
const gnKey = (k) => `bu-gn-${k}-${GN.state?.night || ""}`;
const gnGet = (k) => { try { return localStorage.getItem(gnKey(k)); } catch { return null; } };
const gnSet = (k, v = "1") => { try { localStorage.setItem(gnKey(k), v); } catch { /* private mode */ } };

async function gnLoad() {
  const { data, error } = await sb.rpc("bu_goodnight_state");
  if (error) throw error;
  GN.state = data;
  return data;
}
async function gnRpc(name, args) {
  const { data, error } = await sb.rpc(name, args);
  if (error) { toast(error.message, "warn"); return null; }
  GN.state = data;
  return data;
}

/* ---------- Missions: your partner's wish is your mission ---------- */

function gnMissionHtml(m, compact) {
  if (!m?.wish) return "";
  const p = esc(m.name);
  const status = m.wish_fulfilled ? `<span class="gn-pill done">✨ ${p} says it came true</span>`
    : m.wish_done_at ? `<span class="gn-pill done">Done ✓</span>`
    : m.wish_accepted_at ? `<button class="gn-pill-btn" type="button" data-mission="done" data-night="${m.night}">Mark it done ✓</button>`
    : `<button class="gn-pill-btn" type="button" data-mission="accept" data-night="${m.night}">I'll do it</button>`;
  return `<div class="gn-mission${compact ? " compact" : ""}"><span class="gn-mission-ico" aria-hidden="true">🎯</span>
    <div><small>${compact ? "TODAY'S MISSION" : "YOUR MISSION FOR TOMORROW"}</small><p>${p} wished for <b>“${esc(m.wish)}”</b></p></div>${status}</div>`;
}
function gnBindMissions(root, after) {
  root.querySelectorAll("[data-mission]").forEach((b) => (b.onclick = async () => {
    const action = b.dataset.mission;
    busy(b, true, "…");
    const st = await gnRpc("bu_goodnight_mission", { p_night: b.dataset.night, p_action: action });
    if (!st) return busy(b, false);
    toast(action === "done" ? `Done. ${gnPartner()} will be asked tonight if it came true.` : "Mission accepted 🎯", "good");
    after?.();
  }));
}

/* ---------- Home card: tonight's status and today's mission ---------- */

window.renderGoodnight = async (s, partner) => {
  const card = $("card-goodnight");
  if (!card) return;
  if (!partner) { card.classList.add("hidden"); return; }
  let st;
  try { st = await gnLoad(); } catch { card.classList.add("hidden"); return; }
  if (!st) { card.classList.add("hidden"); return; }
  card.classList.remove("hidden");
  const time = gnIsTime();
  const p = esc(gnPartner());
  const wishes = st.wishes_came_true_week ? ` · ✨ ${st.wishes_came_true_week} wish${st.wishes_came_true_week === 1 ? "" : "es"} came true this week` : "";
  const count = st.nights_together ? `<span class="gn-count">🌙 ${st.nights_together} night${st.nights_together === 1 ? "" : "s"} together${wishes}</span>` : "";
  let line, btn;
  if (st.mine && st.partner) { line = `You've both said goodnight. Tonight's cards are open.`; btn = "See tonight"; }
  else if (st.mine) { line = `Your goodnight is sealed. It opens when ${p} writes theirs.`; btn = "Open"; }
  else if (time) { line = st.partner_done ? `${p} has written their goodnight. Your turn.` : `Two minutes, just the two of you, before you sleep.`; btn = "Say goodnight"; }
  else {
    const prev = st.last_night?.entries?.find((e) => e.user_id !== state.user?.id);
    line = prev ? `Last night ${p} thanked you for <em>“${esc(prev.thanks)}”</em>${prev.goodnight_sent_at ? " and said goodnight 🌙" : ""}` : `Tonight's GoodNight opens at 8:30 pm.`;
    btn = st.nights_together ? "Our book" : "";
  }
  // Today's mission (your partner's wish from last night) shows until you write tonight's goodnight.
  const mission = !st.mine && st.mission ? gnMissionHtml(st.mission, true) : "";
  card.innerHTML = `<div class="gn-card-row"><div class="gn-card-moon" aria-hidden="true">🌙</div>
      <div class="gn-card-main"><p class="eyebrow">GOODNIGHT${time ? "" : " · OPENS AT 8:30 PM"}</p><p class="gn-card-line">${line}</p>${count}</div>
      ${btn ? `<button class="primary small-btn" type="button" id="gn-card-btn">${btn}</button>` : ""}</div>${mission}`;
  const b = $("gn-card-btn");
  if (b) b.onclick = () => (btn === "Our book" ? openGoodnightBook() : openGoodnight());
  gnBindMissions(card, () => window.renderGoodnight(s, partner));

  // Open by itself: tonight's ritual after 8:30 pm, or the reveal once both have written.
  let autoDone = false;
  try { autoDone = sessionStorage.getItem(gnKey("auto")) === "1"; } catch { /* ignore */ }
  if (autoDone || $("client-view").classList.contains("hidden")) return;
  const wantsRitual = time && !st.mine && !gnGet("later");
  const wantsReveal = st.mine && st.partner && !gnGet("seen");
  if (wantsRitual || wantsReveal) {
    try { sessionStorage.setItem(gnKey("auto"), "1"); } catch { /* ignore */ }
    openGoodnight();
  }
};

/* ---------- The ritual ---------- */

async function openGoodnight() {
  gnStopPolls();
  show("goodnight-view");
  window.scrollTo(0, 0);
  const body = $("gn-body");
  body.innerHTML = '<div class="spinner"></div>';
  try { await gnLoad(); } catch (e) { body.innerHTML = `<p class="gn-note">${esc(e.message)}</p>`; return; }
  window.track?.("goodnight_open");
  const st = GN.state;
  $("gn-date").textContent = gnNightLabel(st.night);
  $("gn-close").textContent = st.mine || !gnIsTime() ? "Close" : "Later";
  if (st.mine && st.partner) return gnReveal(true);
  if (st.mine) return gnWaiting();
  if (!gnIsTime()) return gnTooEarly();
  // Steps: (did last night's wish come true?) → day → thank-you → wish → tonight's question
  GN.steps = [];
  if (st.my_last_wish && st.my_last_wish.wish_fulfilled == null) GN.steps.push("confirm");
  GN.steps.push("day", "thanks", "wish", "question");
  GN.step = 0;
  GN.question = st.question;
  if (!GN.question) gnFetchQuestion();
  gnStep();
}
window.openGoodnight = openGoodnight;

async function gnFetchQuestion() {
  const { data } = await callFn("between-us-goodnight", { action: "question" });
  GN.question = data?.question || null;
  GN.questionTried = true;
  if (GN.steps[GN.step] === "question" && !$("goodnight-view").classList.contains("hidden")) gnStep();
}

function gnStopPolls() { clearInterval(GN.poll); clearTimeout(GN.notePoll); GN.poll = null; }
function gnClose(later) {
  gnStopPolls();
  if (later) gnSet("later");
  renderClient();
}
$("gn-close").onclick = () => gnClose($("gn-close").textContent === "Later");

function gnDots() {
  return `<div class="gn-dots" aria-hidden="true">${GN.steps.map((_, i) => `<i class="${i === GN.step ? "on" : i < GN.step ? "done" : ""}"></i>`).join("")}</div>`;
}
const gnNext = () => { GN.step++; gnStep(); window.scrollTo(0, 0); };
const gnBack = () => { GN.step--; gnStep(); window.scrollTo(0, 0); };
const gnNav = (back) =>
  `<p class="gn-msg" id="gn-msg"></p><div class="gn-actions">${back ? `<button class="gn-text" type="button" id="gn-back">Back</button>` : "<span></span>"}<button class="gn-primary" type="button" id="gn-next">Next</button></div>`;

function gnStep() {
  const d = GN.draft, body = $("gn-body"), p = esc(gnPartner()), st = GN.state;
  const kind = GN.steps[GN.step];
  const first = GN.step === 0;

  if (kind === "confirm") {
    const w = st.my_last_wish;
    body.innerHTML = `${gnDots()}<h2 class="gn-title">Did your wish come true?</h2>
      <p class="gn-sub">Last night you wished for <b>“${esc(w.wish)}”</b>. It was ${p}'s mission today${w.wish_done_at ? `, and ${p} marked it done` : w.wish_accepted_at ? `, and ${p} said they'd do it` : ""}.</p>
      <div class="gn-choice"><button class="gn-primary" type="button" data-v="yes">Yes, it did ✨</button><button class="gn-ghost" type="button" data-v="no">Not yet</button></div>`;
    body.querySelectorAll(".gn-choice button").forEach((b) => (b.onclick = async () => {
      busy(b, true, "…");
      const res = await gnRpc("bu_goodnight_fulfilled", { p_night: w.night, p_value: b.dataset.v === "yes" });
      if (!res) return busy(b, false);
      if (b.dataset.v === "yes") toast(`✨ Lovely. ${gnPartner()} will see it made you happy.`, "good");
      gnNext();
    }));
    return;
  }

  if (kind === "day") {
    body.innerHTML = `${gnDots()}<h2 class="gn-title">How was your day?</h2>
      <div class="gn-moods" role="radiogroup" aria-label="How was your day">${GN_MOODS.map((m) =>
        `<button type="button" class="gn-mood ${d.mood === m.v ? "on" : ""}" data-v="${m.v}" role="radio" aria-checked="${d.mood === m.v}"><span>${m.e}</span>${m.l}</button>`).join("")}</div>
      <label class="gn-field"><span>The best part of today <small>optional</small></span><input id="gn-high" maxlength="280" value="${esc(d.high)}" placeholder="e.g. Lunch with the team, finally finished the report"></label>
      <label class="gn-field"><span>The hardest part <small>optional</small></span><input id="gn-low" maxlength="280" value="${esc(d.low)}" placeholder="e.g. A long meeting, traffic on the way back"></label>
      ${gnNav(!first)}`;
    body.querySelectorAll(".gn-mood").forEach((b) => (b.onclick = () => {
      d.mood = b.dataset.v;
      body.querySelectorAll(".gn-mood").forEach((x) => { x.classList.toggle("on", x === b); x.setAttribute("aria-checked", x === b); });
    }));
    const save = () => { d.high = $("gn-high").value; d.low = $("gn-low").value; };
    if ($("gn-back")) $("gn-back").onclick = () => { save(); gnBack(); };
    $("gn-next").onclick = () => { save(); if (!d.mood) return ($("gn-msg").textContent = "Pick how your day was."); gnNext(); };
    return;
  }

  if (kind === "thanks") {
    body.innerHTML = `${gnDots()}<h2 class="gn-title">One thank-you for ${p}</h2>
      <p class="gn-sub">Big or small. Something they did today, or something you noticed.</p>
      <label class="gn-field gn-thanks"><span class="gn-prefix">Thank you for…</span><textarea id="gn-thanks" rows="3" maxlength="280" placeholder="the chai this morning, picking up Amma from the station, listening when I was tired">${esc(d.thanks)}</textarea></label>
      ${gnNav(true)}`;
    $("gn-thanks").focus();
    $("gn-back").onclick = () => { d.thanks = $("gn-thanks").value; gnBack(); };
    $("gn-next").onclick = () => {
      d.thanks = $("gn-thanks").value.trim();
      if (d.thanks.length < 2) return ($("gn-msg").textContent = "Write one small thing. It's the heart of GoodNight.");
      gnNext();
    };
    return;
  }

  if (kind === "wish") {
    body.innerHTML = `${gnDots()}<h2 class="gn-title">One wish for tomorrow</h2>
      <p class="gn-sub">Something small ${p} could do for you, or the two of you could do together.</p>
      <label class="gn-field gn-thanks"><span class="gn-prefix">Tomorrow I'd love…</span><textarea id="gn-wish" rows="3" maxlength="280" placeholder="a call at lunch, ten minutes without phones after dinner, to leave work on time">${esc(d.wish)}</textarea></label>
      <div class="gn-explain"><span aria-hidden="true">🎯</span><p>When your cards open, <b>your wish becomes ${p}'s mission for tomorrow</b>, and ${p}'s wish becomes yours. Tomorrow night you'll each say whether it came true.</p></div>
      ${gnNav(true)}`;
    $("gn-back").onclick = () => { d.wish = $("gn-wish").value; gnBack(); };
    $("gn-next").onclick = () => { d.wish = $("gn-wish").value; gnNext(); };
    return;
  }

  // Tonight's question (optional), then send.
  const q = GN.question;
  const waiting = !q && !GN.questionTried;
  body.innerHTML = `${gnDots()}<p class="gn-q-label">TONIGHT'S QUESTION · OPTIONAL</p>
    ${q ? `<h2 class="gn-title">${esc(q)}</h2>
      <p class="gn-sub">Picked for the two of you by Ashwini AI, from your couple story. You'll see each other's answers.</p>
      <label class="gn-field"><textarea id="gn-answer" rows="2" maxlength="280" placeholder="One line is plenty">${esc(d.answer)}</textarea></label>`
      : waiting ? `<div class="gn-thinking" aria-label="Loading"><span></span><span></span><span></span></div><p class="gn-sub">Ashwini AI is picking tonight's question for you two…</p>`
      : `<h2 class="gn-title">All set</h2>`}
    <p class="gn-note">${p} will see your goodnight only after writing theirs, and you'll see theirs at the same moment.</p>
    <p class="gn-msg" id="gn-msg"></p>
    <div class="gn-actions"><button class="gn-text" type="button" id="gn-back">Back</button><button class="gn-primary" type="button" id="gn-send">Say goodnight 🌙</button></div>`;
  $("gn-back").onclick = () => { if ($("gn-answer")) d.answer = $("gn-answer").value; gnBack(); };
  $("gn-send").onclick = async (e) => {
    if ($("gn-answer")) d.answer = $("gn-answer").value;
    busy(e.target, true, "Sealing…");
    const { data, error } = await sb.rpc("bu_goodnight_submit", { p_mood: d.mood, p_high: d.high, p_low: d.low, p_thanks: d.thanks, p_wish: d.wish, p_answer: q ? d.answer : "" });
    busy(e.target, false);
    if (error) return ($("gn-msg").textContent = /suspended/.test(error.message) ? "Your space is paused." : error.message);
    window.track?.("goodnight_done", { first: !data.partner_done, answered: !!(q && d.answer.trim()) });
    GN.state = data;
    GN.draft = gnBlank();
    $("gn-close").textContent = "Close";
    data.partner ? gnReveal(true) : gnWaiting();
  };
}

function gnTooEarly() {
  const st = GN.state;
  $("gn-body").innerHTML = `<div class="gn-center"><div class="gn-moon-big" aria-hidden="true">🌙</div>
    <h2 class="gn-title">GoodNight opens at 8:30 pm</h2>
    <p class="gn-sub">Come back tonight, before you sleep. It takes two minutes.</p>
    ${st.mission ? `<div class="gn-left">${gnMissionHtml(st.mission, true)}</div>` : ""}
    ${st.nights_together ? `<button class="gn-primary" type="button" id="gn-book">Read our book</button>` : ""}</div>`;
  if ($("gn-book")) $("gn-book").onclick = openGoodnightBook;
  gnBindMissions($("gn-body"), gnTooEarly);
}

function gnWaiting() {
  const p = esc(gnPartner());
  $("gn-body").innerHTML = `<div class="gn-center">
      <div class="gn-sealed" aria-hidden="true"><span class="gn-light me"></span><span class="gn-light them dim"></span></div>
      <h2 class="gn-title">Your goodnight is sealed</h2>
      <p class="gn-sub">When ${p} writes theirs, both cards open at the same moment. Your wishes then become each other's missions for tomorrow, and Ashwini AI leaves you both a note.</p>
      <div class="gn-actions center"><button class="gn-primary" type="button" id="gn-nudge">Remind ${p} on WhatsApp</button></div>
      <button class="gn-text" type="button" id="gn-done">Close</button></div>`;
  $("gn-nudge").onclick = () => {
    window.track?.("nudge_click", { kind: "goodnight" });
    window.open("https://wa.me/?text=" + encodeURIComponent(`I've written my GoodNight in Between Us 🌙 Your turn, then our cards open together: ${location.origin + location.pathname}`), "_blank");
  };
  $("gn-done").onclick = () => gnClose(false);
  // Check every 15 seconds while this screen is open; reveal as soon as the partner has written.
  gnStopPolls();
  GN.poll = setInterval(async () => {
    if ($("goodnight-view").classList.contains("hidden")) return gnStopPolls();
    if (document.hidden) return;
    try { const st = await gnLoad(); if (st.partner) { gnStopPolls(); gnReveal(true); } } catch { /* try again next time */ }
  }, 15000);
}

/* ---------- Cards ---------- */

// mode: "mine" (your card, with your partner's reaction to it), "theirs" (react and reply), "book"/"book-mine" (read-only)
function gnCardHtml(e, mode, question) {
  const m = gnMood(e.mood);
  const isMine = mode === "mine" || mode === "book-mine";
  const who = isMine ? "You" : esc(e.name);
  let foot = "";
  if (mode === "theirs") {
    foot = `<div class="gn-react" role="group" aria-label="React to ${esc(e.name)}'s goodnight">${GN_REACTIONS.map((r) =>
        `<button type="button" class="gn-react-btn ${e.reaction === r ? "on" : ""}" data-react="${r}" aria-pressed="${e.reaction === r}">${r}</button>`).join("")}</div>
      ${e.reply ? `<p class="gn-reply"><small>You replied</small>“${esc(e.reply)}”</p>`
        : `<form class="gn-reply-form" id="gn-reply-form"><input maxlength="200" placeholder="Say something back to ${esc(e.name)}…" aria-label="Reply to ${esc(e.name)}"><button class="gn-ghost" type="submit">Send</button></form>`}`;
  } else if (e.reaction || e.reply) {
    const from = isMine ? esc(gnPartner()) : "You";
    foot = `<p class="gn-reply"><small>${from} replied</small>${e.reaction ? `<span class="gn-reaction">${e.reaction}</span> ` : ""}${e.reply ? `“${esc(e.reply)}”` : ""}</p>`;
  }
  const wishMark = e.wish_fulfilled ? ` <span class="gn-came-true">✨ came true</span>` : "";
  return `<article class="gn-entry ${isMine ? "mine" : "theirs"}">
    <header><b>${who}</b><span class="gn-entry-mood">${m.e} ${m.l} day</span></header>
    ${e.high ? `<p><small>Best part</small>${esc(e.high)}</p>` : ""}
    ${e.low ? `<p><small>Hardest part</small>${esc(e.low)}</p>` : ""}
    <p class="gn-entry-thanks"><small>Thank you for…</small>${esc(e.thanks)}</p>
    ${e.wish ? `<p><small>Tomorrow I'd love…</small>${esc(e.wish)}${wishMark}</p>` : ""}
    ${question && e.answer ? `<p><small>Tonight's question</small>${esc(e.answer)}</p>` : ""}
    ${foot}
  </article>`;
}

/* ---------- Reveal ---------- */

function gnNoteHtml(note) {
  return `<img src="img/ashwini-avatar.webp" alt="" width="36" height="36"><div><small>A NOTE FROM ASHWINI AI</small><p>${esc(note)}</p></div>`;
}

function gnReveal(animate) {
  gnStopPolls();
  const st = GN.state, p = esc(gnPartner());
  gnSet("seen");
  const n = st.nights_together;
  const missions = (st.partner.wish || st.mine.wish) ? `<section class="gn-missions"><h3>Tomorrow's missions</h3>
      ${st.partner.wish ? gnMissionHtml({ ...st.partner, night: st.night }, false) : ""}
      ${st.mine.wish ? `<div class="gn-mission theirs"><span class="gn-mission-ico" aria-hidden="true">🎯</span>
        <div><small>${p.toUpperCase()}'S MISSION</small><p>You wished for <b>“${esc(st.mine.wish)}”</b></p></div>
        <span class="gn-pill">${st.mine.wish_done_at ? "Done ✓" : st.mine.wish_accepted_at ? `${p} is on it` : "Tomorrow"}</span></div>` : ""}
      <p class="gn-note">Tomorrow night, each of you says whether your wish came true.</p></section>` : "";
  const said = st.partner.goodnight_sent_at ? `<p class="gn-said">${p} said goodnight 🌙</p>` : "";
  $("gn-body").innerHTML = `<div class="gn-reveal ${animate ? "" : "no-anim"}">
      <div class="gn-merge" aria-hidden="true"><span class="gn-light me"></span><span class="gn-light them"></span></div>
      ${st.question && (st.mine.answer || st.partner.answer) ? `<p class="gn-q-label">TONIGHT'S QUESTION</p><p class="gn-q-text">${esc(st.question)}</p>` : ""}
      <div class="gn-pair">${gnCardHtml(st.mine, "mine", st.question)}${gnCardHtml(st.partner, "theirs", st.question)}</div>
      <section class="gn-ai-note" id="gn-ai-note">${st.note ? gnNoteHtml(st.note)
        : `<img src="img/ashwini-avatar.webp" alt="" width="36" height="36"><div><small>ASHWINI AI IS WRITING YOU A NOTE</small><div class="gn-thinking"><span></span><span></span><span></span></div></div>`}</section>
      ${missions}
      <p class="gn-closing">${n === 1 ? "Your first night together in GoodNight." : `That's ${n} nights together.`}${st.wishes_came_true_week ? ` ✨ ${st.wishes_came_true_week} wish${st.wishes_came_true_week === 1 ? "" : "es"} came true this week.` : ""} Sleep well, you two.</p>
      ${said}
      <div class="gn-actions center">${st.mine.goodnight_sent_at
        ? `<button class="gn-primary" type="button" id="gn-done">Close</button>`
        : `<button class="gn-primary" type="button" id="gn-say">Say goodnight to ${p} 🌙</button>`}</div>
      <button class="gn-text" type="button" id="gn-book">Read our book</button></div>`;

  const root = $("gn-body");
  root.querySelectorAll("[data-react]").forEach((b) => (b.onclick = async () => {
    if (await gnRpc("bu_goodnight_react", { p_night: st.night, p_reaction: b.dataset.react, p_reply: null })) gnReveal(false);
  }));
  const form = $("gn-reply-form");
  if (form) form.onsubmit = async (e) => {
    e.preventDefault();
    const text = form.querySelector("input").value.trim();
    if (!text) return;
    const btn = form.querySelector("button");
    busy(btn, true, "…");
    if (await gnRpc("bu_goodnight_react", { p_night: st.night, p_reaction: null, p_reply: text })) gnReveal(false); else busy(btn, false);
  };
  gnBindMissions(root, () => gnReveal(false));
  if ($("gn-say")) $("gn-say").onclick = async (e) => {
    busy(e.target, true, "…");
    if (!(await gnRpc("bu_goodnight_say", {}))) return busy(e.target, false);
    e.target.textContent = "Goodnight sent 🌙";
    setTimeout(() => gnClose(false), 1300);
  };
  if ($("gn-done")) $("gn-done").onclick = () => gnClose(false);
  $("gn-book").onclick = openGoodnightBook;
  if (!st.note) gnLoadNote(0);

  // While the cards are open, pick up your partner's reaction, reply or goodnight.
  GN.poll = setInterval(async () => {
    if ($("goodnight-view").classList.contains("hidden")) return gnStopPolls();
    if (document.hidden || document.activeElement?.closest?.("#gn-reply-form")) return;
    const sig = () => JSON.stringify([GN.state?.mine?.reaction, GN.state?.mine?.reply, GN.state?.partner?.goodnight_sent_at, GN.state?.mine?.wish_accepted_at, GN.state?.note]);
    const before = sig();
    try { await gnLoad(); } catch { return; }
    if (GN.state?.mine && GN.state?.partner && before !== sig()) gnReveal(false);
  }, 20000);
}

async function gnLoadNote(tries) {
  const { data } = await callFn("between-us-goodnight", { action: "note" });
  const box = $("gn-ai-note");
  if (!box) return;
  if (data?.note) { if (GN.state) GN.state.note = data.note; box.innerHTML = gnNoteHtml(data.note); return; }
  if (data?.pending && tries < 6) { GN.notePoll = setTimeout(() => gnLoadNote(tries + 1), 5000); return; }
  box.classList.add("hidden");
}

/* ---------- Our book ---------- */

async function openGoodnightBook() {
  gnStopPolls();
  show("goodnight-view");
  window.scrollTo(0, 0);
  window.track?.("goodnight_book");
  if (!GN.state) { try { await gnLoad(); } catch { /* the book still loads */ } }
  $("gn-date").textContent = "Our book";
  $("gn-close").textContent = "Close";
  GN.book = []; GN.bookMore = true;
  $("gn-body").innerHTML = `<h2 class="gn-title">Our book</h2><p class="gn-sub">Every night you've both said goodnight, newest first. ✨ marks the wishes that came true.</p><div id="gn-book-list"><div class="spinner"></div></div>`;
  await gnBookMore();
}
window.openGoodnightBook = openGoodnightBook;

async function gnBookMore() {
  const before = GN.book.length ? GN.book[GN.book.length - 1].night : null;
  const { data, error } = await sb.rpc("bu_goodnight_book", { p_before: before, p_limit: 14 });
  const list = $("gn-book-list");
  if (!list) return;
  if (error) { list.innerHTML = `<p class="gn-note">${esc(error.message)}</p>`; return; }
  GN.book.push(...(data || []));
  GN.bookMore = (data || []).length === 14;
  const myId = state.user?.id;
  list.innerHTML = GN.book.length ? GN.book.map((night) => `<section class="gn-book-night"><h3>${gnNightLabel(night.night)}</h3>
      ${night.question && (night.entries || []).some((e) => e.answer) ? `<p class="gn-q-text small">${esc(night.question)}</p>` : ""}
      <div class="gn-pair">${(night.entries || []).map((e) => gnCardHtml(e, e.user_id === myId ? "book-mine" : "book", night.question)).join("")}</div>
      ${night.note ? `<p class="gn-book-note"><small>Ashwini AI</small>${esc(night.note)}</p>` : ""}</section>`).join("")
      + (GN.bookMore ? `<div class="gn-actions center"><button class="gn-text" type="button" id="gn-more">Show earlier nights</button></div>` : "")
    : `<div class="gn-center"><p class="gn-sub">Your book is empty for now. It fills up, one night at a time, once you've both said goodnight.</p></div>`;
  if ($("gn-more")) $("gn-more").onclick = gnBookMore;
}
