/* Between Us — couple memory: "What Ashwini AI knows about you two", the memory page,
 * and Ashwini's approach editor + couple story in the therapist workspace.
 * Loaded after app.js and tools.js; uses their globals. */

const SOURCE_LABEL = {
  chat: "Conversation", daily_question: "Question of the day", fight_repair: "Fight repair", decision: "Big decision",
  surprise_date: "Surprise date", love_challenge: "Love challenge", note: "Note you added",
  ashwini_session: "From your sessions with Ashwini", goodnight: "GoodNight",
};
const STORY_HEADINGS = ["Who they are", "What's going well", "What they're working on", "What helps them", "Agreements and decisions", "Worth keeping in mind"];

// Turn the plain-text story into simple HTML with headings.
// A line is a heading if it was marked as one ("### …", "**…**") or matches a known heading
// (curly and straight apostrophes are treated the same).
const norm = (t) => t.toLowerCase().replace(/[’‘`]/g, "'").replace(/[:.]+$/, "").trim();
function storyHtml(story, { limit } = {}) {
  if (!story) return "";
  const lines = String(story).split(/\n+/).map((l) => l.trim()).filter(Boolean);
  let html = "", shown = 0;
  for (const raw of lines) {
    const marked = /^#{1,6}\s+/.test(raw) || /^\*\*[^*]+\*\*:?$/.test(raw);
    const text = raw.replace(/^#{1,6}\s+/, "").replace(/\*\*/g, "").replace(/:$/, "").trim();
    const isHead = marked || STORY_HEADINGS.some((h) => norm(h) === norm(text));
    if (isHead) {
      if (limit && shown >= limit) break; // never end on a heading with nothing under it
      html += `<h4>${esc(text)}</h4>`;
      continue;
    }
    if (limit && shown >= limit) break;
    html += `<p>${esc(text.replace(/^[-•]\s*/, ""))}</p>`;
    shown++;
  }
  return html;
}

// Ask the server to bring the couple's memory up to date (cheap when nothing changed).
let refreshing = null;
function refreshMemory() {
  refreshing ??= callFn("between-us-memory", {}).finally(() => setTimeout(() => (refreshing = null), 30000));
  return refreshing;
}

window.renderMemoryCard = async () => {
  const card = $("card-memory");
  if (!card) return;
  const paint = (story) => {
    card.classList.remove("hidden");
    $("memory-excerpt").innerHTML = story
      ? storyHtml(story, { limit: 2 })
      : `<p class="muted">Ashwini AI is just getting to know you. As you check in, answer questions and talk things through, it builds a picture of the two of you, so its help fits your marriage.</p>`;
  };
  const { data } = await sb.rpc("bu_memory_view");
  paint(data?.story);
  if (data?.dirty) {
    const { data: r } = await refreshMemory();
    if (r?.updated) paint(r.story);
  }
};
$("memory-open").onclick = () => openTool("memory");

window.openMemory = async () => {
  $("tool-eyebrow").textContent = "YOUR COUPLE STORY";
  $("tool-title").textContent = "What Ashwini AI knows about you two";
  $("tool-intro").innerHTML = "Everything you do in Between Us builds a memory of the two of you, so every answer, script and suggestion fits your marriage, guided by Ashwini's approach. You can see it all here and remove anything you don't want remembered.";
  const { data, error } = await sb.rpc("bu_memory_view");
  if (error) return ($("tool-body").innerHTML = `<p class="muted">${esc(error.message)}</p>`);
  const items = data?.items || [];
  const groups = {};
  items.forEach((m) => (groups[m.source] ||= []).push(m));
  const order = ["ashwini_session", "note", "fight_repair", "decision", "goodnight", "daily_question", "surprise_date", "love_challenge", "chat"];
  $("tool-body").innerHTML = `
    <div class="panel tool-panel story-panel">
      <div class="story-head"><p class="eyebrow">YOUR COUPLE STORY</p><span class="muted small" id="story-when">${data?.story_updated_at ? "Updated " + fmtDate(data.story_updated_at) : ""}</span></div>
      <div class="story" id="story-body">${data?.story ? storyHtml(data.story) : '<p class="muted">Not written yet. It appears after you\'ve used Between Us for a little while.</p>'}</div>
      ${data?.dirty ? '<p class="muted small" id="story-updating">Updating with your latest moments…</p>' : ""}
    </div>

    <div class="panel tool-panel">
      <p class="eyebrow">ADD SOMETHING ASHWINI AI SHOULD KNOW</p>
      <p class="muted small">Something about your families, your plans, or what helps you. Your partner can see notes you add here.</p>
      <form id="note-form" class="agreement-form"><input id="note-text" maxlength="600" placeholder="e.g. We're planning to move to Bengaluru next year for Meera's job"><button class="secondary" type="submit">Add</button></form>
    </div>

    <div class="panel tool-panel">
      <p class="eyebrow">WHAT IT'S BUILT FROM</p>
      <p class="muted small">Moments both of you can see, plus summaries of your own private space (only you and Ashwini see those). Your partner's private words and their side of a fight are never part of this.</p>
      ${items.length ? order.filter((k) => groups[k]).map((k) => `<h4 class="mem-group">${esc(SOURCE_LABEL[k] || k)} <span>${groups[k].length}</span></h4>
        <ul class="mem-list">${groups[k].map((m) => `<li><div><p>${esc(m.text)}</p><small>${fmtDate(m.created_at)}${m.private ? " · Private: only you and Ashwini" : ""}</small></div>
          <button class="text-btn small" type="button" data-forget="${m.id}">Forget</button></li>`).join("")}</ul>`).join("")
        : '<p class="muted">Nothing yet. Check in, answer today\'s question or talk in your shared conversation, and it will start to fill in.</p>'}
    </div>`;
  $("note-form").onsubmit = async (e) => {
    e.preventDefault();
    const text = $("note-text").value.trim();
    if (text.length < 3) return;
    const { error } = await sb.rpc("bu_memory_note", { p_text: text });
    if (error) return toast(error.message, "warn");
    toast("Added. Ashwini AI will keep this in mind.", "good");
    refreshing = null; refreshMemory().then(() => window.openMemory());
    window.openMemory();
  };
  document.querySelectorAll("[data-forget]").forEach((b) => (b.onclick = async () => {
    if (!confirm("Forget this? Ashwini AI won't use it again, and your couple story will be rewritten without it.")) return;
    const { error } = await sb.rpc("bu_memory_hide", { p_id: b.dataset.forget });
    if (error) return toast(error.message, "warn");
    b.closest("li").remove();
    toast("Forgotten.", "good");
    refreshing = null; refreshMemory().then(() => window.openMemory());
  }));
  if (data?.dirty) {
    const { data: r } = await refreshMemory();
    if (r?.updated && $("story-body")) { $("story-body").innerHTML = storyHtml(r.story); $("story-when").textContent = "Updated just now"; }
    $("story-updating")?.remove();
  }
};

/* ---------------- Therapist workspace ---------------- */
let approachDefault = "";
window.loadApproach = async () => {
  $("approach-message").textContent = "";
  const { data, error } = await sb.from("ai_settings").select("value,default_value,updated_at").eq("key", "marriage_approach").maybeSingle();
  if (error || !data) return ($("approach-message").textContent = error?.message || "Couldn't load your approach.");
  $("ai-approach").value = data.value;
  approachDefault = data.default_value;
  $("approach-updated").textContent = data.updated_at ? "Last saved " + fmtTime(data.updated_at) : "Draft, not edited yet";
};
$("approach-save").onclick = async () => {
  const value = $("ai-approach").value.trim();
  if (value.length < 20) return ($("approach-message").textContent = "That looks too short.");
  const btn = $("approach-save");
  busy(btn, true, "Saving…");
  const { error } = await sb.from("ai_settings").update({ value, updated_at: new Date().toISOString(), updated_by: state.user.id }).eq("key", "marriage_approach");
  busy(btn, false);
  if (error) return ($("approach-message").textContent = error.message);
  toast("Saved. Ashwini AI follows this from its next reply.", "good");
  window.loadApproach();
};
$("approach-reset").onclick = () => { if (approachDefault) { $("ai-approach").value = approachDefault; $("approach-message").textContent = "Original draft restored. Save to apply it."; } };

window.renderAdminMemory = async (rel) => {
  const box = $("admin-memory");
  if (!box) return;
  const { data } = await sb.from("bu_couple_memory").select("story,story_updated_at,dirty").eq("relationship_id", rel.relationship_id).maybeSingle();
  box.innerHTML = `<div class="thread story-panel"><h3>Couple story <small>${data?.story_updated_at ? "updated " + fmtDate(data.story_updated_at) : "not written yet"}</small></h3>
    <div class="story">${data?.story ? storyHtml(data.story) : '<p class="muted small">Appears once the couple has used Between Us a little.</p>'}</div>
    <button class="text-btn small" type="button" id="admin-story-rebuild">Rebuild from their latest activity</button></div>
    <div class="thread takeaways"><h3>Session takeaways <small>the couple sees these, and Ashwini AI uses them</small></h3>
      <form id="takeaway-form" class="takeaway-form"><textarea rows="3" maxlength="1500" placeholder="e.g. Agreed to a 10-minute check-in before bed. Priya needs a heads-up before family visits; Nivas will talk to his mother himself." required></textarea><button class="primary" type="submit">Add to their memory</button></form>
      <ul id="takeaway-list" class="takeaway-list"><li class="muted small">Loading…</li></ul></div>`;
  const loadTakeaways = async () => {
    const { data: list, error } = await sb.rpc("bu_admin_takeaways", { p_rid: rel.relationship_id });
    $("takeaway-list").innerHTML = error ? `<li class="notice">${esc(error.message)}</li>`
      : (list || []).map((t) => `<li><p>${esc(String(t.text).replace(/^Takeaway from a session with Ashwini \([^)]*\):\s*/, ""))}</p><small>${fmtDate(t.created_at)} · <button class="text-btn small" type="button" data-remove="${t.id}">Remove</button></small></li>`).join("")
        || '<li class="muted small">No takeaways yet. Add what you agreed in a session and Ashwini AI will build on it.</li>';
    $("takeaway-list").querySelectorAll("[data-remove]").forEach((b) => (b.onclick = async () => {
      const { error: e2 } = await sb.rpc("bu_admin_remove_takeaway", { p_id: b.dataset.remove });
      if (e2) return toast(e2.message, "warn");
      toast("Removed from their memory.", "good");
      loadTakeaways();
    }));
  };
  loadTakeaways();
  $("takeaway-form").onsubmit = async (e) => {
    e.preventDefault();
    const ta = e.target.querySelector("textarea"), btn = e.target.querySelector("button");
    const text = ta.value.trim();
    if (text.length < 3) return;
    busy(btn, true, "Adding…");
    const { error } = await sb.rpc("bu_admin_add_takeaway", { p_rid: rel.relationship_id, p_text: text });
    busy(btn, false);
    if (error) return toast(error.message, "warn");
    ta.value = "";
    toast("Added. Ashwini AI will use it from their next message.", "good");
    loadTakeaways();
    // Index it for the AI and fold it into the couple story in the background.
    callFn("between-us-memory", { relationship_id: rel.relationship_id }).then(({ data: r }) => {
      if (r?.story) { const st = box.querySelector(".story"); if (st) st.innerHTML = storyHtml(r.story); }
    });
  };
  $("admin-story-rebuild").onclick = async (e) => {
    busy(e.target, true, "Rebuilding…");
    const { data: r, error } = await callFn("between-us-memory", { relationship_id: rel.relationship_id, force: true });
    busy(e.target, false);
    if (error) return toast(error, "warn");
    if (r?.story) box.querySelector(".story").innerHTML = storyHtml(r.story);
  };
};
