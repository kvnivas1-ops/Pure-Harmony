/* Between Us — release history for Ashwini's workspace. Data lives in changelog.json
 * (add an entry with every release: version, date with time zone, title, type, changes, pr). */
const CL_TYPES = { feature: "New feature", improvement: "Improvement", fix: "Fix", landing: "Website" };
let changelog = null;

async function getChangelog() {
  if (changelog) return changelog;
  const r = await fetch("changelog.json?t=" + Date.now(), { cache: "no-store" });
  if (!r.ok) throw new Error("Couldn't load the changelog.");
  changelog = await r.json();
  return changelog;
}

window.loadChangelog = async () => {
  const box = $("admin-changelog");
  box.innerHTML = '<div class="spinner"></div>';
  let data;
  try { data = await getChangelog(); } catch (e) { box.innerHTML = `<p class="muted">${esc(e.message)}</p>`; return; }
  const when = (iso) => new Date(iso).toLocaleString("en-IN", { day: "numeric", month: "short", year: "numeric", hour: "numeric", minute: "2-digit", timeZone: "Asia/Kolkata" });
  const day = (iso) => new Date(iso).toLocaleDateString("en-IN", { weekday: "long", day: "numeric", month: "long", year: "numeric", timeZone: "Asia/Kolkata" });
  let lastDay = "";
  const items = data.releases.map((r) => {
    const d = day(r.date);
    const head = d !== lastDay ? `<h3 class="cl-day">${esc(d)}</h3>` : "";
    lastDay = d;
    return `${head}<article class="cl-entry cl-${esc(r.type)}">
      <div class="cl-meta"><span class="cl-ver">v${esc(r.version)}</span><span class="cl-type">${esc(CL_TYPES[r.type] || r.type)}</span><time datetime="${esc(r.date)}">${esc(when(r.date))} IST</time></div>
      <h4>${esc(r.title)}</h4>
      <ul>${r.changes.map((c) => `<li>${esc(c)}</li>`).join("")}</ul>
      <p class="cl-src">${r.pr ? `<a href="https://github.com/kvnivas1-ops/Pure-Harmony/pull/${r.pr}" target="_blank" rel="noopener">PR #${r.pr}</a>` : ""}${r.by ? ` · by ${esc(r.by)}` : ""}</p>
    </article>`;
  }).join("");
  box.innerHTML = `<div class="panel cl-panel">
    <div class="section-head"><div><p class="eyebrow">WHAT'S CHANGED</p><h2>Changelog</h2></div><span class="cl-current">Current version <b>v${esc(data.current)}</b></span></div>
    <p class="muted small">Every release of Between Us, newest first. Times are India time. Major version = a big new part of the app, minor = new features or improvements, patch = fixes and small changes.</p>
    ${items}</div>`;
};

// Show the current version in the workspace header.
getChangelog().then((d) => { const el = $("app-version"); if (el) el.textContent = ` · v${d.current}`; }).catch(() => {});
