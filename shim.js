/* Sign-in, approval and storage for the tracker outside Claude.
   Gives the page the same window.claude interface it already uses, backed by Supabase.
   Access is enforced by the database rules in setup/schema.sql, not by this file. */
(() => {
  const C = window.DV_CONFIG || {};
  const h = s => String(s ?? "").replace(/[&<>"']/g, c => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
  const configured = C.url && !/YOUR-/.test(C.url + C.key);
  const sb = configured && window.supabase ? window.supabase.createClient(C.url, C.key) : null;
  let me = null, open;
  const ready = new Promise(r => (open = r));
  const fail = e => { const x = new Error(e.message || String(e)); x.code = /row-level|permission|42501/i.test(e.message + " " + e.code) ? "forbidden" : e.code; throw x; };
  const ok = r => (r.error ? fail(r.error) : r.data);
  const canWrite = () => me && (me.role === "editor" || me.role === "admin");

  /* ---------- data files: private storage instead of files beside the page ---------- */
  const plainFetch = window.fetch.bind(window);
  window.fetch = async (input, init) => {
    if (typeof input !== "string" || !/^(dir|geo|databank)\//.test(input)) return plainFetch(input, init);
    await ready;
    const r = await sb.storage.from("data").download(input);
    return r.error ? new Response("", { status: 404 }) : new Response(r.data, { status: 200, headers: { "content-type": "application/json" } });
  };

  /* ---------- records ---------- */
  const watchers = new Set();
  async function readAll(name) {
    const out = [];
    for (let from = 0; ; from += 1000) {
      const rows = ok(await sb.from("docs").select("id,data").eq("collection", name).order("id").range(from, from + 999));
      out.push(...rows);
      if (rows.length < 1000) return out;
    }
  }
  const pending = new Map();
  const shared = name => { if (!pending.has(name)) pending.set(name, readAll(name).finally(() => setTimeout(() => pending.delete(name), 50))); return pending.get(name); };
  async function run(w) {
    try {
      let rows = await shared(w.name);
      for (const [f, v] of w.where) rows = rows.filter(r => v.includes(r.data[f]));
      if (w.order) { const [f, d] = w.order; rows = [...rows].sort((a, b) => String(a.data[f]).localeCompare(String(b.data[f])) * (d === "desc" ? -1 : 1)); }
      if (w.max) rows = rows.slice(0, w.max);
      const sig = JSON.stringify(rows);
      if (sig !== w.sig) { w.sig = sig; w.next({ docs: rows.map(r => ({ id: r.id, data: () => structuredClone(r.data) })) }); }
    } catch (e) { w.error && w.error(e); }
  }
  const refresh = name => { pending.delete(name); watchers.forEach(w => w.name === name && run(w)); };
  const refreshAll = () => { if (!document.hidden && me) watchers.forEach(run); };
  setInterval(refreshAll, 30000);
  document.addEventListener("visibilitychange", refreshAll);

  function collection(name) {
    const query = (where, order, max) => ({
      where: (f, op, v) => query([...where, [f, v]], order, max),
      orderBy: (f, d) => query(where, [f, d], max),
      limit: n => query(where, order, n),
      onSnapshot: (next, error) => { const w = { name, where, order, max, next, error }; watchers.add(w); run(w); return () => watchers.delete(w); },
    });
    return Object.assign(query([], null, 0), {
      doc: id => ({
        set: async d => { ok(await sb.from("docs").upsert({ collection: name, id, data: d })); refresh(name); },
        update: async d => { const n = ok(await sb.rpc("doc_merge", { p_collection: name, p_id: id, p_patch: d })); if (!n) fail({ message: canWrite() ? "That record no longer exists" : "permission denied" }); refresh(name); },
        delete: async () => { const gone = ok(await sb.from("docs").delete().eq("collection", name).eq("id", id).select("id")); if (!gone.length && !canWrite()) fail({ message: "permission denied" }); refresh(name); },
      }),
    });
  }

  const api = {
    db: { collection },
    user: {
      id: async () => me.user_id,
      can: async () => canWrite(),
      profiles: async ids => Object.fromEntries(ok(await sb.rpc("member_names", { p_ids: ids })).map(r => [r.user_id, { name: r.name }])),
    },
    downloads: {
      save: async ({ filename, data }) => {
        const a = document.createElement("a");
        a.href = URL.createObjectURL(data instanceof Blob ? data : new Blob([data], { type: "text/csv;charset=utf-8" }));
        a.download = filename; document.body.append(a); a.click(); a.remove();
        setTimeout(() => URL.revokeObjectURL(a.href), 5000);
      },
    },
  };
  window.claude = { use: async name => { await ready; return api[name] || null; } };

  /* ---------- sign-in, waiting screen, admin ---------- */
  const css = `#dvgate,#dvadmin{position:fixed;inset:0;z-index:99999;background:#0b1a44;display:flex;align-items:center;justify-content:center;padding:16px;font:15px/1.5 system-ui,sans-serif;color:#0b1a44}
#dvadmin{background:rgba(11,26,68,.6)} .dvbox{background:#fff;border-radius:14px;padding:22px;width:100%;max-width:560px;max-height:90vh;overflow:auto;border-top:4px solid #ff8a00}
.dvbox h2{margin:0 0 8px;font-size:20px}.dvbox button,.dvbox input,.dvbox select{font:inherit;padding:9px 14px;border-radius:9px;border:1px solid #c9d2e6;background:#fff;color:inherit}
.dvbox button.go{background:#163a8c;border-color:#163a8c;color:#fff}.dvbox .dvline{display:flex;gap:8px;flex-wrap:wrap;align-items:center;margin-top:10px}
.dvm{border-top:1px solid #e3e8f3;padding:10px 0}.dvm small{display:block;color:#56618a;overflow-wrap:anywhere}
#dvme{position:fixed;right:10px;bottom:76px;z-index:9000;display:flex;gap:6px}#dvme button{font:13px system-ui,sans-serif;padding:7px 11px;border-radius:99px;border:1px solid #c9d2e6;background:#fff;color:#0b1a44;box-shadow:0 2px 8px rgba(0,0,0,.18)}
@media(min-width:761px){#dvme{bottom:12px}}`;
  const el = (tag, id, html) => { const e = document.createElement(tag); e.id = id; e.innerHTML = html; document.body.append(e); return e; };
  let gate;
  const screen = html => { gate = gate || el("div", "dvgate", ""); gate.innerHTML = `<div class="dvbox"><h2>DataVerse Africa school tracker</h2>${html}</div>`; return gate; };
  const signOut = async () => { await sb.auth.signOut(); location.reload(); };

  async function start() {
    document.head.insertAdjacentHTML("beforeend", `<style>${css}</style>`);
    if (!sb) return screen(configured ? "<p>Could not load the sign-in service. Check your connection and reload.</p>" : "<p>Setup is not finished: add your Supabase address and key to <code>config.js</code>. See SETUP.md.</p>");
    screen("<p>Checking your sign-in…</p>");
    const { data } = await sb.auth.getSession();
    if (!data.session) return signIn();
    await check(data.session.user);
  }
  function signIn() {
    const g = screen(`<p>Tracks school outreach for DataVerse Africa's Digital Literacy, AI, Programming &amp; Robotics program.</p><p>Sign in to ask for access. Someone on the team approves each person.</p>
<div class="dvline"><button class="go" id="dvg">Sign in with Google</button></div>
${C.emailLinks ? '<div class="dvline"><input id="dve" type="email" placeholder="you@example.com" aria-label="Email"><button id="dvl">Email me a link</button></div>' : ""}<p id="dvmsg" role="status"></p><p><a href="privacy.html">Privacy</a></p>`);
    const back = location.origin + location.pathname;
    const msg = t => (g.querySelector("#dvmsg").textContent = t);
    g.querySelector("#dvg").onclick = async () => { const r = await sb.auth.signInWithOAuth({ provider: "google", options: { redirectTo: back } }); if (r.error) msg(r.error.message); };
    const l = g.querySelector("#dvl");
    if (l) l.onclick = async () => { const r = await sb.auth.signInWithOtp({ email: g.querySelector("#dve").value.trim(), options: { emailRedirectTo: back } }); msg(r.error ? r.error.message : "Check your email for the link."); };
  }
  async function check(user) {
    const r = await sb.from("members").select("user_id,email,name,status,role").eq("user_id", user.id).maybeSingle();
    if (r.error || !r.data) { screen(`<p>Could not check your access. ${h(r.error?.message || "No membership record.")}</p><div class="dvline"><button id="dvo">Sign out</button></div>`).querySelector("#dvo").onclick = signOut; return; }
    if (r.data.status !== "approved") {
      const g = screen(`<p>${r.data.status === "removed" ? "Your access has been removed." : "Your request is waiting for approval."}</p><p><small>Signed in as ${h(r.data.email)}</small></p><div class="dvline"><button class="go" id="dvr">Check again</button><button id="dvo">Sign out</button></div>`);
      g.querySelector("#dvr").onclick = () => check(user); g.querySelector("#dvo").onclick = signOut; return;
    }
    me = r.data; gate.remove();
    const bar = el("div", "dvme", `${me.role === "admin" ? '<button id="dva">Team access</button>' : ""}<button id="dvo" title="${h(me.email)}">Sign out</button>`);
    bar.querySelector("#dvo").onclick = signOut;
    if (me.role === "admin") bar.querySelector("#dva").onclick = admin;
    open();
  }
  async function admin() {
    const d = el("div", "dvadmin", '<div class="dvbox"><h2>Team access</h2><p>Loading…</p></div>');
    const box = d.firstElementChild;
    const draw = async note => {
      const r = await sb.from("members").select("user_id,email,name,status,role").order("requested_at", { ascending: false });
      if (r.error) { box.innerHTML = `<h2>Team access</h2><p>${h(r.error.message)}</p>`; return; }
      const list = [...r.data].sort((a, b) => (b.status === "pending") - (a.status === "pending"));
      box.innerHTML = `<h2>Team access</h2><p role="status">${h(note || `${list.filter(m => m.status === "pending").length} waiting for approval`)}</p>` +
        list.map(m => `<div class="dvm" data-id="${h(m.user_id)}"><b>${h(m.name || m.email)}</b><small>${h(m.email)} · ${h(m.status)}${m.status === "approved" ? " as " + h(m.role) : ""}</small>${m.user_id === me.user_id ? "<small>This is you.</small>" :
          `<div class="dvline"><select aria-label="Role for ${h(m.email)}">${["viewer", "editor", "admin"].map(x => `<option ${x === m.role ? "selected" : ""}>${x}</option>`).join("")}</select><button class="go" data-do="approved">${m.status === "approved" ? "Change role" : "Approve"}</button>${m.status !== "removed" ? '<button data-do="removed">Remove</button>' : ""}</div>`}</div>`).join("") +
        `<div class="dvm"><b>Load school data</b><small>Choose the data bundle file. Records your team has already changed are kept.</small><div class="dvline"><input type="file" id="dvf" accept=".json"></div></div><div class="dvline"><button id="dvx">Close</button><button id="dvb">Download a backup</button></div>`;
      box.querySelector("#dvx").onclick = () => d.remove();
      box.querySelectorAll("[data-do]").forEach(b => (b.onclick = async () => {
        const row = b.closest(".dvm");
        const u = await sb.from("members").update({ status: b.dataset.do, role: row.querySelector("select").value }).eq("user_id", row.dataset.id).select("user_id");
        draw(u.error ? u.error.message : u.data.length ? "Saved." : "Nothing changed.");
      }));
      box.querySelector("#dvb").onclick = async () => {
        const docs = [];
        for (const c of ["schools", "activity", "reports", "settings"]) docs.push(...(await readAll(c)).map(x => ({ collection: c, id: x.id, data: x.data })));
        api.downloads.save({ filename: `tracker-backup-${new Date().toISOString().slice(0, 10)}.json`, data: new Blob([JSON.stringify({ files: {}, docs })], { type: "application/json" }) });
      };
      box.querySelector("#dvf").onchange = e => load(e.target.files[0], t => (box.querySelector("[role=status]").textContent = t)).then(draw, x => draw("Loading stopped: " + x.message));
    };
    draw();
  }
  async function load(file, say) {
    const bundle = JSON.parse(await file.text());
    const files = Object.entries(bundle.files || {});
    let n = 0;
    for (const [path, text] of files) {
      if (!/^(dir|geo|databank)\/[a-z0-9_-]+\.json$/.test(path)) throw new Error("Unexpected file in bundle: " + path);
      say(`Uploading ${++n} of ${files.length}…`);
      ok(await sb.storage.from("data").upload(path, new Blob([text], { type: "application/json" }), { upsert: true }));
    }
    const docs = (bundle.docs || []).map(d => ({ collection: d.collection, id: d.id, data: d.data }));
    for (let i = 0; i < docs.length; i += 200) ok(await sb.from("docs").upsert(docs.slice(i, i + 200), { onConflict: "collection,id", ignoreDuplicates: true }));
    say("Loaded. Reloading…");
    setTimeout(() => location.reload(), 1200);
    return "Loaded.";
  }
  document.readyState === "loading" ? addEventListener("DOMContentLoaded", start) : start();
})();
