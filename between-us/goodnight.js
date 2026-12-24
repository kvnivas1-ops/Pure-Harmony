/* Between Us — GoodNight: a 2-minute ritual at the end of the day.
 * Each partner writes how their day was, one thank-you and one wish for tomorrow.
 * Neither sees the other's until both are done; then both are revealed together.
 * Opens by itself the first time someone opens the app after 8:30 pm (until 4 am).
 * Loaded after app.js; uses its globals ($, sb, esc, show, toast, busy, renderClient). */

const GN = { state: null, step: 0, draft: { mood: "", high: "", low: "", thanks: "", wish: "" }, poll: null, book: [], bookMore: true };
const GN_MOODS = [
  { v: "great", e: "😄", l: "Great" }, { v: "good", e: "🙂", l: "Good" }, { v: "okay", e: "😐", l: "Okay" },
  { v: "low", e: "😔", l: "Low" }, { v: "rough", e: "😣", l: "Rough" },
];
const gnMood = (v) => GN_MOODS.find((m) => m.v === v) || GN_MOODS[2];
const gnPartner = () => GN.state?.partner_name || "your partner";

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

/* ---------- Home card + automatic opening ---------- */

// Called from renderClient after the dashboard is drawn.
window.renderGoodnight = async (s, partner) => {
  const card = $("card-goodnight");
  if (!card) return;
  if (!partner) { card.classList.add("hidden"); return; }
  let st;
  try { st = await gnLoad(); } catch { card.classList.add("hidden"); return; }
  if (!st) { card.classList.add("hidden"); return; }
  card.classList.remove("hidden");
  const time = gnIsTime();
  const count = st.nights_together ? `<span class="gn-count">🌙 ${st.nights_together} night${st.nights_together === 1 ? "" : "s"} together</span>` : "";
  let line, btn;
  if (st.mine && st.partner) { line = `You've both said goodnight. Tonight's cards are open.`; btn = "See tonight"; }
  else if (st.mine) { line = `Your goodnight is sealed. It opens when ${esc(gnPartner())} writes theirs.`; btn = "Open"; }
  else if (time) { line = st.partner_done ? `${esc(gnPartner())} has written their goodnight. Your turn.` : `Two minutes, just the two of you, before you sleep.`; btn = "Say goodnight"; }
  else {
    const prev = st.last_night?.entries?.find((e) => e.name === gnPartner());
    line = prev ? `Last night ${esc(gnPartner())} thanked you for: <em>“${esc(prev.thanks)}”</em>` : `Tonight's GoodNight opens at 8:30 pm.`;
    btn = st.nights_together ? "Our book" : "";
  }
  card.innerHTML = `<div class="gn-card-moon" aria-hidden="true">🌙</div>
    <div class="gn-card-main"><p class="eyebrow">GOODNIGHT${time ? "" : " · OPENS AT 8:30 PM"}</p><p class="gn-card-line">${line}</p>${count}</div>
    ${btn ? `<button class="primary small-btn" type="button" id="gn-card-btn">${btn}</button>` : ""}`;
  const b = $("gn-card-btn");
  if (b) b.onclick = () => (btn === "Our book" ? openGoodnightBook() : openGoodnight());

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
  clearInterval(GN.poll);
  show("goodnight-view");
  window.scrollTo(0, 0);
  const body = $("gn-body");
  body.innerHTML = '<div class="spinner"></div>';
  try { await gnLoad(); } catch (e) { body.innerHTML = `<p class="gn-note">${esc(e.message)}</p>`; return; }
  window.track?.("goodnight_open");
  $("gn-date").textContent = gnNightLabel(GN.state.night);
  $("gn-close").textContent = GN.state.mine || !gnIsTime() ? "Close" : "Later";
  if (GN.state.mine && GN.state.partner) return gnReveal();
  if (GN.state.mine) return gnWaiting();
  if (!gnIsTime()) return gnTooEarly();
  GN.step = 0;
  gnStep();
}
window.openGoodnight = openGoodnight;

function gnClose(later) {
  clearInterval(GN.poll);
  if (later) gnSet("later");
  renderClient();
}
$("gn-close").onclick = () => gnClose($("gn-close").textContent === "Later");

function gnDots() {
  return `<div class="gn-dots" aria-hidden="true">${[0, 1, 2].map((i) => `<i class="${i === GN.step ? "on" : i < GN.step ? "done" : ""}"></i>`).join("")}</div>`;
}

function gnStep() {
  const d = GN.draft, body = $("gn-body"), p = esc(gnPartner());
  if (GN.step === 0) {
    body.innerHTML = `${gnDots()}<h2 class="gn-title">How was your day?</h2>
      <div class="gn-moods" role="radiogroup" aria-label="How was your day">${GN_MOODS.map((m) =>
        `<button type="button" class="gn-mood ${d.mood === m.v ? "on" : ""}" data-v="${m.v}" role="radio" aria-checked="${d.mood === m.v}"><span>${m.e}</span>${m.l}</button>`).join("")}</div>
      <label class="gn-field"><span>The best part of today <small>optional</small></span><input id="gn-high" maxlength="280" value="${esc(d.high)}" placeholder="e.g. Lunch with the team, finally finished the report"></label>
      <label class="gn-field"><span>The hardest part <small>optional</small></span><input id="gn-low" maxlength="280" value="${esc(d.low)}" placeholder="e.g. A long meeting, traffic on the way back"></label>
      <p class="gn-msg" id="gn-msg"></p>
      <div class="gn-actions"><span></span><button class="gn-primary" type="button" id="gn-next">Next</button></div>`;
    body.querySelectorAll(".gn-mood").forEach((b) => (b.onclick = () => {
      d.mood = b.dataset.v;
      body.querySelectorAll(".gn-mood").forEach((x) => { x.classList.toggle("on", x === b); x.setAttribute("aria-checked", x === b); });
    }));
    $("gn-next").onclick = () => {
      d.high = $("gn-high").value; d.low = $("gn-low").value;
      if (!d.mood) return ($("gn-msg").textContent = "Pick how your day was.");
      GN.step = 1; gnStep();
    };
  } else if (GN.step === 1) {
    body.innerHTML = `${gnDots()}<h2 class="gn-title">One thank-you for ${p}</h2>
      <p class="gn-sub">Big or small. Something they did today, or something you noticed.</p>
      <label class="gn-field gn-thanks"><span class="gn-prefix">Thank you for…</span><textarea id="gn-thanks" rows="3" maxlength="280" placeholder="the chai this morning, picking up Amma from the station, listening when I was tired">${esc(d.thanks)}</textarea></label>
      <p class="gn-msg" id="gn-msg"></p>
      <div class="gn-actions"><button class="gn-text" type="button" id="gn-back">Back</button><button class="gn-primary" type="button" id="gn-next">Next</button></div>`;
    $("gn-thanks").focus();
    $("gn-back").onclick = () => { d.thanks = $("gn-thanks").value; GN.step = 0; gnStep(); };
    $("gn-next").onclick = () => {
      d.thanks = $("gn-thanks").value.trim();
      if (d.thanks.length < 2) return ($("gn-msg").textContent = "Write one small thing. It's the heart of GoodNight.");
      GN.step = 2; gnStep();
    };
  } else {
    body.innerHTML = `${gnDots()}<h2 class="gn-title">One wish for tomorrow</h2>
      <p class="gn-sub">Something small ${p} could do, or you could do together.</p>
      <label class="gn-field gn-thanks"><span class="gn-prefix">Tomorrow I'd love…</span><textarea id="gn-wish" rows="3" maxlength="280" placeholder="a call at lunch, ten minutes without phones after dinner, to leave work on time">${esc(d.wish)}</textarea></label>
      <p class="gn-note">${p} will see your goodnight only after writing theirs, and you'll see theirs.</p>
      <p class="gn-msg" id="gn-msg"></p>
      <div class="gn-actions"><button class="gn-text" type="button" id="gn-back">Back</button><button class="gn-primary" type="button" id="gn-send">Say goodnight 🌙</button></div>`;
    $("gn-back").onclick = () => { d.wish = $("gn-wish").value; GN.step = 1; gnStep(); };
    $("gn-send").onclick = async (e) => {
      d.wish = $("gn-wish").value;
      busy(e.target, true, "Sealing…");
      const { data, error } = await sb.rpc("bu_goodnight_submit", { p_mood: d.mood, p_high: d.high, p_low: d.low, p_thanks: d.thanks, p_wish: d.wish });
      busy(e.target, false);
      if (error) return ($("gn-msg").textContent = /suspended/.test(error.message) ? "Your space is paused." : error.message);
      GN.state = data;
      GN.draft = { mood: "", high: "", low: "", thanks: "", wish: "" };
      window.track?.("goodnight_done", { first: !data.partner_done });
      $("gn-close").textContent = "Close";
      data.partner ? gnReveal() : gnWaiting();
    };
  }
}

function gnTooEarly() {
  const st = GN.state;
  $("gn-body").innerHTML = `<div class="gn-center"><div class="gn-moon-big" aria-hidden="true">🌙</div>
    <h2 class="gn-title">GoodNight opens at 8:30 pm</h2>
    <p class="gn-sub">Come back tonight, before you sleep. It takes two minutes.</p>
    ${st.nights_together ? `<button class="gn-primary" type="button" id="gn-book">Read our book</button>` : ""}</div>`;
  if ($("gn-book")) $("gn-book").onclick = openGoodnightBook;
}

function gnWaiting() {
  const p = esc(gnPartner());
  $("gn-body").innerHTML = `<div class="gn-center">
      <div class="gn-sealed" aria-hidden="true"><span class="gn-light me"></span><span class="gn-light them dim"></span></div>
      <h2 class="gn-title">Your goodnight is sealed</h2>
      <p class="gn-sub">It opens when ${p} writes theirs. You'll see each other's at the same moment.</p>
      <div class="gn-actions center"><button class="gn-primary" type="button" id="gn-nudge">Remind ${p} on WhatsApp</button></div>
      <button class="gn-text" type="button" id="gn-done">Close</button></div>`;
  $("gn-nudge").onclick = () => {
    window.track?.("nudge_click", { kind: "goodnight" });
    window.open("https://wa.me/?text=" + encodeURIComponent(`I've written my GoodNight in Between Us 🌙 Your turn, then we can read each other's: ${location.origin + location.pathname}`), "_blank");
  };
  $("gn-done").onclick = () => gnClose(false);
  // Check every 15 seconds while this screen is open; reveal as soon as the partner has written.
  clearInterval(GN.poll);
  GN.poll = setInterval(async () => {
    if ($("goodnight-view").classList.contains("hidden")) return clearInterval(GN.poll);
    if (document.hidden) return;
    try { const st = await gnLoad(); if (st.partner) { clearInterval(GN.poll); gnReveal(); } } catch { /* try again next time */ }
  }, 15000);
}

function gnCardHtml(e, mine) {
  const m = gnMood(e.mood);
  return `<article class="gn-entry ${mine ? "mine" : "theirs"}">
    <header><b>${mine ? "You" : esc(e.name)}</b><span class="gn-entry-mood">${m.e} ${m.l} day</span></header>
    ${e.high ? `<p><small>Best part</small>${esc(e.high)}</p>` : ""}
    ${e.low ? `<p><small>Hardest part</small>${esc(e.low)}</p>` : ""}
    <p class="gn-entry-thanks"><small>Thank you for…</small>${esc(e.thanks)}</p>
    ${e.wish ? `<p><small>Tomorrow I'd love…</small>${esc(e.wish)}</p>` : ""}
  </article>`;
}

function gnReveal() {
  clearInterval(GN.poll);
  const st = GN.state;
  gnSet("seen");
  const n = st.nights_together;
  $("gn-body").innerHTML = `<div class="gn-reveal">
      <div class="gn-merge" aria-hidden="true"><span class="gn-light me"></span><span class="gn-light them"></span></div>
      <div class="gn-pair">${gnCardHtml(st.mine, true)}${gnCardHtml(st.partner, false)}</div>
      <p class="gn-closing">${n === 1 ? "Your first night together in GoodNight." : `That's ${n} nights together.`} Sleep well, you two.</p>
      <div class="gn-actions center"><button class="gn-primary" type="button" id="gn-done">Goodnight 🌙</button></div>
      <button class="gn-text" type="button" id="gn-book">Read our book</button></div>`;
  $("gn-done").onclick = () => gnClose(false);
  $("gn-book").onclick = openGoodnightBook;
}

/* ---------- Our book ---------- */

async function openGoodnightBook() {
  clearInterval(GN.poll);
  show("goodnight-view");
  window.scrollTo(0, 0);
  window.track?.("goodnight_book");
  if (!GN.state) { try { await gnLoad(); } catch { /* the book still loads */ } }
  $("gn-date").textContent = "Our book";
  $("gn-close").textContent = "Close";
  GN.book = []; GN.bookMore = true;
  $("gn-body").innerHTML = `<h2 class="gn-title">Our book</h2><p class="gn-sub">Every night you've both said goodnight, newest first.</p><div id="gn-book-list"><div class="spinner"></div></div>`;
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
      <div class="gn-pair">${(night.entries || []).map((e) => gnCardHtml(e, e.user_id === myId)).join("")}</div></section>`).join("")
      + (GN.bookMore ? `<div class="gn-actions center"><button class="gn-text" type="button" id="gn-more">Show earlier nights</button></div>` : "")
    : `<div class="gn-center"><p class="gn-sub">Your book is empty for now. It fills up, one night at a time, once you've both said goodnight.</p></div>`;
  if ($("gn-more")) $("gn-more").onclick = gnBookMore;
}
