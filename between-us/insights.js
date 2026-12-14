/* Between Us — product tracking (client) and Ashwini's "Insights" tab.
 * Loaded after app.js and tools.js; uses their globals (sb, $, esc, state, toast, fmtDate). */

/* ---------------- Tracking ---------------- */
// Records product events that aren't otherwise stored. The server keeps an allowlist and ignores anything else.
function track(event, props = {}) {
  if (!state.user || state.user.app_metadata?.role === "therapist") return;
  sb.rpc("bu_track", { p_event: event, p_props: props }).then(() => {}, () => {});
}
window.track = track;
// WhatsApp clicks: booking Ashwini vs nudging a partner
document.addEventListener("click", (e) => {
  const a = e.target.closest('a[href^="https://wa.me/"]');
  if (!a) return;
  if (a.href.startsWith("https://wa.me/" + ASHWINI_WHATSAPP)) track("book_click", { from: a.closest("section,article,div[id]")?.id || "" });
  else track("nudge_click");
}, true);

/* ---------------- Insights tab ---------------- */
const C_ALL = "#1f7a55", C_ACT = "#c4862f"; // validated pair (light surface)
const pct = (a, b) => (b ? Math.round((a / b) * 100) : null);
const pctTxt = (a, b) => (b ? `${pct(a, b)}%` : "–");

async function loadInsights() {
  const box = $("admin-insights");
  box.innerHTML = '<div class="spinner"></div>';
  const { data, error } = await sb.rpc("bu_analytics");
  if (error) { box.innerHTML = `<p class="muted">${esc(error.message)}</p>`; return; }
  const k = data.kpis;
  const actRate = k.activation_eligible ? pctTxt(k.activated_eligible, k.activation_eligible) : "–";
  const tile = (label, value, sub) => `<div class="kpi"><span>${esc(label)}</span><b>${value}</b>${sub ? `<small>${sub}</small>` : ""}</div>`;
  box.innerHTML = `
    <div class="ins-head"><div><p class="eyebrow">INSIGHTS</p><h2>How couples are using Between Us</h2>
      <p class="muted small">Counts only, never conversation content. Includes every couple, whether or not they've consented to your review. Updated ${new Date(data.generated_at).toLocaleString("en-IN", { dateStyle: "medium", timeStyle: "short" })}.</p></div>
      <button class="secondary" id="ins-refresh" type="button">Refresh</button></div>

    <div class="kpis">
      ${tile("Users", k.users, `${k.new_users_7d} new this week`)}
      ${tile("Couples linked", k.linked_couples, `of ${k.couples} spaces`)}
      ${tile("Activated users", k.activated, k.activation_eligible ? `${actRate} of users past their first 7 days` : "No one is past day 7 yet")}
      ${tile("Active today", k.dau, `${k.wau} this week · ${k.mau} this month`)}
      ${tile("Stickiness", k.mau ? pctTxt(k.dau, k.mau) : "–", "Active today ÷ active this month")}
    </div>

    <details class="panel ins-def" open><summary><b>What "activated" means</b></summary>
      <p>A user is <b>activated</b> when, within <b>7 days of signing up</b>, they've:</p>
      <ol><li>finished their profile,</li><li>linked with their partner, and</li>
      <li>done at least <b>3 things together on 2 different days</b>: a shared-conversation message, a daily check-in, a daily-question answer, a fight repair, a decision answer, a surprise date done or a love-challenge task done.</li></ol>
      <p class="muted small">Why: this is the moment Between Us becomes a habit for the two of them, not a one-off chat. The activation rate above only counts users whose first 7 days are over, so new users don't drag it down.</p>
    </details>

    <div class="ins-grid">
      <section class="panel"><p class="eyebrow">ONBOARDING FUNNEL</p><div id="ins-funnel"></div></section>
      <section class="panel"><p class="eyebrow">DAILY ACTIVE USERS · LAST 30 DAYS</p><div id="ins-dau" class="chart"></div></section>
    </div>

    <section class="panel"><div class="ins-sec-head"><div><p class="eyebrow">14-DAY RETENTION</p>
      <p class="muted small">Of users who signed up at least N days ago, the share who used Between Us exactly N days after signing up (India time). Day 0 is the sign-up day. Days with fewer than 3 users aren't plotted; see the table.</p></div>
      <div class="legend"><span><i style="background:${C_ALL}"></i>All users</span><span><i style="background:${C_ACT}"></i>Activated users</span></div></div>
      <div id="ins-ret" class="chart"></div>
      <details class="ins-table"><summary>Show as a table</summary><div id="ins-ret-table"></div></details>
    </section>

    <section class="panel"><p class="eyebrow">FEATURE ADOPTION</p>
      <p class="muted small">Adoption: share of all users who've used the feature at least once. Time to adopt: median days from sign-up to first use.</p>
      <div class="table-wrap"><table class="ins-adopt"><thead><tr><th>Feature</th><th>Adoption</th><th>Users</th><th>Time to adopt</th><th>Users · 7 days</th><th>Uses · 7 days</th><th>Uses · 30 days</th></tr></thead>
      <tbody>${(data.adoption || []).map((f, i, arr) => {
        const p = pct(f.adopters, k.users) ?? 0;
        const groupRow = i === 0 || arr[i - 1].group !== f.group ? `<tr class="grp"><td colspan="7">${esc(f.group)}</td></tr>` : "";
        return `${groupRow}<tr><td>${esc(f.label)}</td><td><div class="bar-cell"><span class="bar"><i style="width:${p}%;background:${C_ALL}"></i></span><b>${k.users ? p + "%" : "–"}</b></div></td>
          <td>${f.adopters}</td><td>${f.median_days == null ? "–" : f.median_days < 1 ? "Same day" : `${f.median_days} day${f.median_days == 1 ? "" : "s"}`}</td><td>${f.users_7d}</td><td>${f.uses_7d}</td><td>${f.uses_30d}</td></tr>`;
      }).join("")}</tbody></table></div>
      <p class="muted small">Help me say this, family scripts and practice, and WhatsApp booking clicks are counted from today; earlier use wasn't recorded.</p>
    </section>`;
  $("ins-refresh").onclick = loadInsights;
  renderFunnel(data.funnel);
  renderDau(data.dau);
  renderRetention(data.retention, data.retention_activated);
}
window.loadInsights = loadInsights;

function renderFunnel(steps) {
  const top = steps[0]?.n || 0;
  $("ins-funnel").innerHTML = steps.map((s, i) => {
    const w = top ? (s.n / top) * 100 : 0;
    const conv = i ? pctTxt(s.n, steps[i - 1].n) : "";
    return `<div class="funnel-row"><span class="f-label">${esc(s.label)}</span><span class="f-bar"><i style="width:${Math.max(w, s.n ? 2 : 0)}%;background:${C_ALL}"></i></span>
      <span class="f-n"><b>${s.n}</b>${i ? `<small>${conv} of previous</small>` : ""}</span></div>`;
  }).join("");
}

// Shared tooltip
function tip(html, x, y) {
  let t = $("ins-tip");
  if (!t) { t = document.createElement("div"); t.id = "ins-tip"; t.className = "ins-tip"; document.body.appendChild(t); }
  if (html == null) { t.style.display = "none"; return; }
  t.innerHTML = html; t.style.display = "block";
  const r = t.getBoundingClientRect();
  t.style.left = Math.min(innerWidth - r.width - 8, x + 12) + "px";
  t.style.top = Math.max(8, y - r.height - 12) + "px";
}

function renderDau(rows) {
  const el = $("ins-dau");
  const W = Math.max(320, el.clientWidth || 560), H = 200, P = { l: 30, r: 8, t: 10, b: 24 };
  const max = Math.max(4, ...rows.map((r) => r.users));
  const step = (W - P.l - P.r) / rows.length, bw = Math.max(4, step - 4);
  const y = (v) => H - P.b - (v / max) * (H - P.t - P.b);
  const ticks = [0, Math.round(max / 2), max];
  let svg = `<svg viewBox="0 0 ${W} ${H}" role="img" aria-label="Daily active users, last 30 days">`;
  ticks.forEach((t) => (svg += `<line x1="${P.l}" x2="${W - P.r}" y1="${y(t)}" y2="${y(t)}" class="grid"/><text x="${P.l - 6}" y="${y(t) + 4}" class="tick" text-anchor="end">${t}</text>`));
  rows.forEach((r, i) => {
    const x = P.l + i * step + (step - bw) / 2, h = H - P.b - y(r.users);
    if (r.users) svg += `<path d="M${x},${H - P.b} v${-(h - 4)} q0,-4 4,-4 h${bw - 8} q4,0 4,4 v${h - 4} z" fill="${C_ALL}"/>`;
    svg += `<rect x="${P.l + i * step}" y="${P.t}" width="${step}" height="${H - P.t - P.b}" fill="transparent" data-i="${i}"/>`;
  });
  [0, 14, 29].forEach((i) => rows[i] && (svg += `<text x="${P.l + i * step + step / 2}" y="${H - 6}" class="tick" text-anchor="middle">${fmtDate(rows[i].day)}</text>`));
  el.innerHTML = svg + "</svg>";
  el.querySelectorAll("rect[data-i]").forEach((r) => {
    r.onmousemove = (e) => { const d = rows[r.dataset.i]; tip(`<b>${fmtDate(d.day)}</b><br>${d.users} active · ${d.signups} sign-up${d.signups === 1 ? "" : "s"}`, e.clientX, e.clientY); };
    r.onmouseleave = () => tip(null);
  });
}

function renderRetention(all, act) {
  const el = $("ins-ret");
  const W = Math.max(320, el.clientWidth || 720), H = 260, P = { l: 40, r: 120, t: 12, b: 28 };
  const MIN = 3; // days with fewer users than this are too noisy to plot
  const x = (d) => P.l + (d / 14) * (W - P.l - P.r);
  const y = (v) => H - P.b - (v / 100) * (H - P.t - P.b);
  const series = [{ name: "All users", c: C_ALL, d: all }, { name: "Activated", c: C_ACT, d: act }];
  let svg = `<svg viewBox="0 0 ${W} ${H}" role="img" aria-label="14-day retention curve">`;
  [0, 25, 50, 75, 100].forEach((t) => (svg += `<line x1="${P.l}" x2="${W - P.r}" y1="${y(t)}" y2="${y(t)}" class="grid"/><text x="${P.l - 8}" y="${y(t) + 4}" class="tick" text-anchor="end">${t}%</text>`));
  for (let d = 0; d <= 14; d += W < 500 ? 7 : 2) svg += `<text x="${x(d)}" y="${H - 8}" class="tick" text-anchor="middle">Day ${d}</text>`;
  const ends = [];
  series.forEach((s) => {
    const pts = s.d.filter((r) => r.eligible >= MIN).map((r) => [x(r.day), y((r.retained / r.eligible) * 100), r]);
    if (!pts.length) return;
    svg += `<polyline points="${pts.map((p) => p[0] + "," + p[1]).join(" ")}" fill="none" stroke="${s.c}" stroke-width="2" stroke-linejoin="round"/>`;
    pts.forEach((p) => (svg += `<circle cx="${p[0]}" cy="${p[1]}" r="4" fill="${s.c}" stroke="#fffefa" stroke-width="2"/>`));
    const last = pts[pts.length - 1];
    ends.push({ x: last[0], y: last[1], name: s.name, v: Math.round((last[2].retained / last[2].eligible) * 100) });
  });
  // direct labels at line ends, nudged apart if they collide
  ends.sort((a, b) => a.y - b.y);
  for (let i = 1; i < ends.length; i++) if (ends[i].y - ends[i - 1].y < 14) ends[i].y = ends[i - 1].y + 14;
  ends.forEach((e) => (svg += `<text x="${e.x + 8}" y="${e.y + 4}" class="end-label">${e.name} ${e.v}%</text>`));
  for (let d = 0; d <= 14; d++) svg += `<rect x="${x(d) - (W - P.l - P.r) / 28}" y="${P.t}" width="${(W - P.l - P.r) / 14}" height="${H - P.t - P.b}" fill="transparent" data-d="${d}"/>`;
  el.innerHTML = svg + "</svg>";
  if (!all.some((r) => r.day > 0 && r.eligible >= MIN)) el.insertAdjacentHTML("beforeend", `<p class="muted small">The curve fills in as users pass day 1, day 2 and so on.</p>`);
  el.querySelectorAll("rect[data-d]").forEach((r) => {
    r.onmousemove = (e) => {
      const d = Number(r.dataset.d), a = all[d], b = act[d];
      tip(`<b>Day ${d}</b><br><i class="sw" style="background:${C_ALL}"></i>All users: ${a.eligible ? `${pctTxt(a.retained, a.eligible)} (${a.retained}/${a.eligible})` : "no one yet"}<br><i class="sw" style="background:${C_ACT}"></i>Activated: ${b.eligible ? `${pctTxt(b.retained, b.eligible)} (${b.retained}/${b.eligible})` : "no one yet"}`, e.clientX, e.clientY);
    };
    r.onmouseleave = () => tip(null);
  });
  $("ins-ret-table").innerHTML = `<table class="ins-adopt"><thead><tr><th>Day</th><th>All users</th><th>Activated users</th></tr></thead><tbody>${all.map((a, i) => {
    const b = act[i];
    return `<tr><td>Day ${a.day}</td><td>${a.eligible ? `${pctTxt(a.retained, a.eligible)} <small class="muted">(${a.retained}/${a.eligible})</small>` : "–"}</td><td>${b.eligible ? `${pctTxt(b.retained, b.eligible)} <small class="muted">(${b.retained}/${b.eligible})</small>` : "–"}</td></tr>`;
  }).join("")}</tbody></table>`;
}
