/* Between Us — app navigation: the menu (☰), pages inside "Our space", and the home summary.
 * Pages: home (summary), today (check-in + question), closer (surprise date + love challenge),
 * agreements, us (partner, profile, private space, booking). Tools, conversations and GoodNight
 * open their own screens. The address bar follows along (#/today, …) so the phone's back button works.
 * Loaded last; uses globals from app.js, tools.js, memory.js and goodnight.js. */

const PAGES = ["home", "today", "closer", "agreements", "us"];
const OVERLAYS = { "tool-view": "tool", "conversation-view": "talk", "goodnight-view": "goodnight", "match-view": "match", "profile-view": "profile" };
const MEMBER_VIEWS = ["client-view", ...Object.keys(OVERLAYS)];
let lastPage = "home";

const pageFromHash = () => {
  const m = location.hash.match(/^#\/([a-z]+)$/);
  return m && PAGES.includes(m[1]) ? m[1] : null;
};
const overlayHash = () => /^#\/x-/.test(location.hash);
const visibleView = () => MEMBER_VIEWS.find((id) => !$(id).classList.contains("hidden")) || null;

/* ---------- Menu ---------- */
const menu = $("app-menu"), scrim = $("menu-scrim"), menuBtn = $("menu-btn");
function openMenu() {
  menu.classList.add("open"); menu.setAttribute("aria-hidden", "false");
  scrim.classList.remove("hidden"); menuBtn.setAttribute("aria-expanded", "true");
  document.body.classList.add("menu-open");
  menu.querySelector(".menu-item.active, .menu-item")?.focus();
}
function closeMenu() {
  if (!menu.classList.contains("open")) return;
  menu.classList.remove("open"); menu.setAttribute("aria-hidden", "true");
  scrim.classList.add("hidden"); menuBtn.setAttribute("aria-expanded", "false");
  document.body.classList.remove("menu-open");
}
menuBtn.onclick = () => (menu.classList.contains("open") ? closeMenu() : openMenu());
$("menu-close").onclick = closeMenu;
scrim.onclick = closeMenu;
document.addEventListener("keydown", (e) => { if (e.key === "Escape") closeMenu(); });

function markActive(page) {
  menu.querySelectorAll(".menu-item").forEach((b) => b.classList.toggle("active", b.dataset.go === page));
}

// Menu items that open a tool are bound by tools.js ([data-tool]); close the menu as they do.
menu.querySelectorAll("[data-tool], a.menu-item").forEach((b) => b.addEventListener("click", closeMenu));
menu.querySelectorAll("[data-act]").forEach((b) => (b.onclick = () => {
  closeMenu();
  const act = b.dataset.act;
  if (act === "shared") return openConversation("shared");
  if (act === "private") return openConversation("individual");
  if (act === "goodnight") return window.openGoodnight?.();
  if (act === "book") return window.openGoodnightBook?.();
  if (act === "photo") { goPage("home"); return $("couple-photo").click(); }
  if (act === "install") return $("nav-install").click();
  if (act === "signout") return $("logout").click();
}));
// Anything with data-go (menu items, home tiles, "‹ Home" buttons) switches page.
document.addEventListener("click", (e) => {
  const el = e.target.closest("[data-go]");
  if (!el) return;
  e.preventDefault();
  goPage(el.dataset.go);
});

/* ---------- Pages and the back button ---------- */
function applyPage(page) {
  lastPage = page;
  document.querySelectorAll("#client-view .bu-page").forEach((el) => el.classList.toggle("hidden", el.dataset.page !== page));
  markActive(page);
}

window.goPage = (page) => {
  closeMenu();
  if (!PAGES.includes(page)) page = "home";
  if (location.hash === "#/" + page) return route();
  location.hash = "#/" + page; // triggers route()
};

// Leave a tool / conversation / GoodNight screen the same way its own back button does.
function leaveOverlay() {
  const v = visibleView();
  if (v === "conversation-view") return $("back-home").click();
  if (v === "tool-view") return $("tool-back").click();
  if (v === "goodnight-view") { clearInterval(GN.poll); return renderClient(); }
  return renderClient();
}

function route() {
  closeMenu();
  const page = pageFromHash() || (location.hash === "" || location.hash === "#" ? "home" : null);
  if (!page) return;
  const v = visibleView();
  if (!v) return; // not signed in as a member (landing, sign-in, Ashwini's workspace)
  if (v === "client-view") { applyPage(page); window.scrollTo(0, 0); return; }
  leaveOverlay(); // renderClient() then calls afterClientRender(), which shows the page
}
window.addEventListener("hashchange", route);

// Called at the end of every renderClient().
window.afterClientRender = () => {
  if (overlayHash()) history.replaceState(null, "", "#/" + lastPage);
  const page = pageFromHash() || lastPage || "home";
  applyPage(page);
};

// Keep the address bar in step when a full screen opens, so "back" returns to the page underneath.
const baseShow = show;
show = function (id) {
  baseShow(id);
  const member = MEMBER_VIEWS.includes(id);
  menuBtn.classList.toggle("hidden", !member || id === "goodnight-view");
  if (!member) return closeMenu();
  const tag = OVERLAYS[id];
  if (!tag) return;
  const want = "#/x-" + tag;
  if (location.hash === want) return;
  if (overlayHash()) history.replaceState(null, "", want);
  else history.pushState(null, "", want);
};

/* ---------- Home summary ---------- */
const HOME_MOODS = { great: ["😄", "great"], good: ["🙂", "good"], okay: ["😐", "okay"], low: ["😔", "low"], stressed: ["😩", "stressed"], upset: ["😠", "upset"] };

window.renderHomeToday = (data, partner) => {
  const box = $("home-today");
  if (!box) return;
  if (!data) { box.classList.add("hidden"); return; }
  box.classList.remove("hidden");
  const mine = data.my_checkin, theirs = data.partner_checkin;
  const pName = partner?.name;
  const face = (c) => (c ? HOME_MOODS[c.mood]?.[0] || "🙂" : "·");
  const me = mine ? `<b>You</b> feel ${esc(HOME_MOODS[mine.mood]?.[1] || mine.mood)}` : `<b>You</b> haven't checked in yet`;
  const them = !partner ? `Your partner will show here once they join`
    : theirs && theirs.day === data.day ? `<b>${esc(pName)}</b> feels ${esc(HOME_MOODS[theirs.mood]?.[1] || theirs.mood)}`
    : `<b>${esc(pName)}</b> hasn't checked in yet`;
  const q = data.question;
  const qLine = !q ? "" : data.my_answer
    ? (data.partner_answer ? `You've both answered today's question. See what ${esc(pName)} said.` : `You've answered today's question.`)
    : `<b>Today's question:</b> ${esc(q.text)}`;
  box.innerHTML = `<button class="home-today-btn" type="button" data-go="today">
      <div class="ht-row"><span class="ht-face">${face(mine)}</span><span>${me}</span></div>
      <div class="ht-row"><span class="ht-face">${partner ? face(theirs && theirs.day === data.day ? theirs : null) : "·"}</span><span>${them}</span></div>
      ${qLine ? `<p class="ht-q">${qLine}</p>` : ""}
      <span class="ht-go">${mine ? "Open today" : "Check in · 10 seconds"} →</span>
    </button>`;
};

// Opening the menu's page links from the onboarding checklist and invite banner.
window.showPartnerCard = () => {
  goPage("us");
  setTimeout(() => $("card-partner")?.scrollIntoView({ behavior: "smooth", block: "center" }), 60);
};

// First load: if the address already names a page (e.g. after a refresh), it's applied after renderClient().
if (pageFromHash()) lastPage = pageFromHash();
