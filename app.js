/* Place2BE mobile — interface. Données personnelles dans le stockage du téléphone (localStorage),
   données de référence dans data/ (servies hors ligne par le service worker). */
(function () {
  "use strict";
  const P = window.P2B;
  const KEY = "p2b.user.v1";
  const APP_VERSION = "1.0";
  const $ = (s, el = document) => el.querySelector(s);
  const esc = (s) => String(s == null ? "" : s).replace(/[&<>"']/g, (c) =>
    ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
  const fmt = (x, d = 1) => x.toFixed(d).replace(".", ",");
  const st = { tab: "home", ref: null, flags: {}, w: null, cov: null, sel: new Set(), nav: { level: "root" }, q: "",
    tripMode: "pays", open: new Set(), geo0: null, geo1: new Map(), map: null };

  // ------------------------------------------------------------------ stockage
  function loadUser() {
    try {
      const raw = localStorage.getItem(KEY);
      if (raw) {
        const u = JSON.parse(raw);
        return Object.assign(P.emptyUser(), u, { deleted: Object.assign({ visit: [], zone: [] }, u.deleted || {}) });
      }
    } catch (e) { console.warn(e); }
    return P.emptyUser();
  }
  function saveUser() {
    const u = st.w.user;
    const clean = Object.assign({}, u, { visits: u.visits.map((v) => { const o = Object.assign({}, v); delete o._pid; return o; }) });
    try { localStorage.setItem(KEY, JSON.stringify(clean)); }
    catch (e) { toast("⚠️ Enregistrement impossible sur ce téléphone : " + e.message); }
  }
  function changed(n = 1) {
    st.w.user.pending = (st.w.user.pending || 0) + n;
    saveUser();
    refreshWorld();
  }
  function refreshWorld() {
    st.w.rebuild();
    st.cov = new P.Coverage(st.w);
    badge();
  }
  function badge() {
    const n = st.w.user.pending || 0;
    $("#syncBtn").innerHTML = "🔄" + (n ? `<span class="dot">${n > 99 ? "99+" : n}</span>` : "");
  }
  let toastT;
  function toast(msg) {
    const t = $("#toast");
    t.textContent = msg;
    t.classList.add("on");
    clearTimeout(toastT);
    toastT = setTimeout(() => t.classList.remove("on"), 2600);
  }

  // ------------------------------------------------------------------ petits composants
  function flag(c, big) {
    if (!c || !c.iso2) return "🌐";
    const src = st.flags[c.iso2.toLowerCase()];
    return src ? `<img class="flag${big ? " big" : ""}" src="${src}" alt="">` : `<span class="flag" style="display:inline-grid;place-items:center">🏳️</span>`;
  }
  const countryOf = (pid) => st.w.countries.get(st.w.places.get(pid).country);
  function pctBadge(pid) {
    if (!st.cov.touched(pid)) return "";
    const v = st.cov.pct(pid);
    if (st.cov.home.has(pid)) return `<span class="pill g">🏠 100 %</span>`;
    return `<span class="pill ${v >= 99.9 ? "g" : "o"}">${fmt(v)} %</span>`;
  }
  const yearsOpts = (sel) => {
    const y0 = new Date().getFullYear();
    let o = `<option value="">—</option>`;
    for (let y = y0; y >= 1950; y--) o += `<option ${y === sel ? "selected" : ""}>${y}</option>`;
    return o;
  };
  const monthOpts = (sel) => `<option value="">mois ?</option>` + P.MONTHS.map((m, i) =>
    `<option value="${i + 1}" ${i + 1 === sel ? "selected" : ""}>${m}</option>`).join("");
  const dayOpts = (sel) => { let o = `<option value="">jour ?</option>`; for (let d = 1; d <= 31; d++) o += `<option ${d === sel ? "selected" : ""}>${d}</option>`; return o; };
  const num = (v) => (v === "" || v == null ? null : Number(v));

  // ------------------------------------------------------------------ feuille (pop-up du bas)
  function sheet(html, onReady) {
    const s = $("#sheet");
    $("#sheetCard").innerHTML = `<div class="grip"></div>` + html;
    s.hidden = false;
    if (onReady) onReady($("#sheetCard"));
  }
  function closeSheet() { $("#sheet").hidden = true; $("#sheetCard").innerHTML = ""; }
  $("#sheet .bg").addEventListener("click", closeSheet);

  // ------------------------------------------------------------------ navigation
  function go(tab) {
    st.tab = tab;
    document.querySelectorAll("#tabs button").forEach((b) => b.classList.toggle("on", b.dataset.tab === tab));
    render();
  }
  document.querySelectorAll("#tabs button").forEach((b) => b.addEventListener("click", () => go(b.dataset.tab)));
  $("#syncBtn").addEventListener("click", syncSheet);
  $("#setBtn").addEventListener("click", settingsSheet);

  function render() {
    const v = $("#view");
    v.classList.toggle("full", st.tab === "map");
    v.scrollTop = 0;
    selbar();
    if (st.tab === "home") v.innerHTML = homeView();
    else if (st.tab === "explore") { v.innerHTML = exploreView(); bindExplore(); }
    else if (st.tab === "trips") v.innerHTML = tripsView();
    else if (st.tab === "challenge") v.innerHTML = challengeView();
    else if (st.tab === "map") mapView(v);
  }

  // délégation des clics : data-act="nom" data-id="…"
  document.addEventListener("click", (e) => {
    const el = e.target.closest("[data-act]");
    if (!el) return;
    const a = el.dataset.act, id = el.dataset.id;
    const fn = ACTIONS[a];
    if (fn) { e.preventDefault(); fn(id, el); }
  });

  // ================================================================== ACCUEIL
  function homeView() {
    const s = st.cov.summary();
    const visits = st.w.visits();
    const [nStays, days] = P.staysAndDays(visits);
    const stays = P.buildStays(st.w);
    const srs = P.subregionStats(st.w);
    const conquered = [...srs.values()].filter((x) => x.visited).length;
    let h = `<div class="pad">`;
    if (!visits.length && !st.w.homeIds().length) {
      h += `<div class="card empty"><div class="big">📲</div><h2>Bienvenue dans Place2BE</h2>
        <p class="muted">Pour retrouver ton carnet, importe le fichier <b>place2be_sync.json</b> créé par le PC
        (Place2BE › Fichier › 📱 Synchroniser avec le téléphone).</p>
        <button class="btn primary block" data-act="import">📥 Importer le fichier du PC</button>
        <p class="muted small">Tu peux aussi commencer directement : onglet 🧭 Explorer.</p></div>`;
    }
    h += `<div class="tiles">
      <div class="tile t1"><b>${s.n_visited}</b><span>pays visités sur ${s.n_countries}</span></div>
      <div class="tile t2"><b>${fmt(s.world_pct, 2)} %</b><span>des terres émergées</span></div>
      <div class="tile t3"><b>${nStays}</b><span>séjours · ${s.n_places} lieux</span></div>
      <div class="tile t4"><b>${days}</b><span>jours sur la route</span></div></div>
      <button class="btn primary block" data-act="tab" data-id="explore" style="margin-top:14px">📍 Noter un lieu visité</button>
      <div class="card row" data-act="tab" data-id="challenge"><div class="grow"><b>🎖️ ${esc(P.niveau(st.ref, conquered))}</b>
        <div class="muted small">${conquered} / 21 sous-régions du monde conquises</div></div><span class="go">›</span></div>`;
    const pending = st.w.user.pending || 0;
    if (pending) {
      h += `<div class="note" data-act="sync">🔄 <b>${pending} modification${pending > 1 ? "s" : ""}</b> à envoyer au PC — touche pour synchroniser.</div>`;
    }
    if (stays.length) {
      h += `<h2>✈️ Derniers voyages</h2>`;
      h += stays.slice(-4).reverse().map((x) => stayCard(x)).join("");
      h += `<button class="btn block" data-act="tab" data-id="trips">Voir tous mes voyages ›</button>`;
    }
    return h + `</div>`;
  }

  // ================================================================== EXPLORER
  function continents() {
    const m = new Map();
    for (const c of st.ref.countries) {
      const k = c.continent || "Autres";
      if (!m.has(k)) m.set(k, []);
      m.get(k).push(c);
    }
    return [...m.entries()].sort((a, b) => a[0].localeCompare(b[0], "fr"));
  }
  function exploreView() {
    let h = `<div class="search"><input id="q" type="search" placeholder="🔎 Chercher un pays, une région, une ville…" value="${esc(st.q)}"></div>`;
    const q = st.q.trim().toLowerCase();
    if (q.length >= 2) {
      const norm = (t) => t.normalize("NFD").replace(/[̀-ͯ]/g, "").toLowerCase();
      const nq = norm(q);
      const res = [];
      for (const p of st.w.places.values()) {
        if (norm(p.name).includes(nq)) res.push(p);
        if (res.length > 80) break;
      }
      res.sort((a, b) => (a.kind !== "country") - (b.kind !== "country") || a.name.localeCompare(b.name, "fr"));
      h += `<div class="list">` + (res.length ? res.map((p) => placeRow(p, true)).join("") :
        `<div class="li muted">Aucun lieu trouvé.</div>`) + `</div>`;
      return h + `<div style="height:90px"></div>`;
    }
    const nav = st.nav;
    let crumbs = `<button data-act="nav" data-id="root">🌍 Monde</button>`;
    if (nav.level === "continent") crumbs += ` › <b>${esc(nav.continent)}</b>`;
    if (nav.level === "place") {
      const lin = st.w.lineage(nav.id);
      const cont = st.w.countries.get(lin[0].id) ? st.w.countries.get(lin[0].id).continent : null;
      if (cont) crumbs += ` › <button data-act="cont" data-id="${esc(cont)}">${esc(cont)}</button>`;
      lin.forEach((p, i) => {
        crumbs += i === lin.length - 1 ? ` › <b>${esc(p.name)}</b>` : ` › <button data-act="nav" data-id="${p.id}">${esc(p.name)}</button>`;
      });
    }
    h += `<div class="crumbs">${crumbs}</div><div class="list">`;
    if (nav.level === "root") {
      for (const [cont, cs] of continents()) {
        const nv = cs.filter((c) => st.cov.touched(c.id)).length;
        h += `<div class="li" data-act="cont" data-id="${esc(cont)}"><div class="name"><b>${esc(cont)}</b>
          <div class="sub">${cs.length} pays et territoires</div></div>${nv ? `<span class="pill g">${nv} visité${nv > 1 ? "s" : ""}</span>` : ""}<span class="go">›</span></div>`;
      }
    } else if (nav.level === "continent") {
      const cs = (continents().find(([k]) => k === nav.continent) || [null, []])[1]
        .slice().sort((a, b) => a.name.localeCompare(b.name, "fr"));
      h += cs.map((c) => placeRow(st.w.places.get(c.id))).join("");
    } else {
      const me = st.w.places.get(nav.id);
      const isSel = st.sel.has(me.id);
      h += `<div class="li all ${isSel ? "sel" : ""}" data-act="sel" data-id="${me.id}"><div class="chk">${isSel ? "✓" : ""}</div>
        <div class="name"><b>${me.kind === "country" ? "Tout le pays" : "Toute la zone"}</b><div class="sub">${esc(me.name)} en entier</div></div>${pctBadge(me.id)}</div>`;
      const kids = st.w.children(me.id).sort((a, b) => (a.source === "user") - (b.source === "user") ||
        (a.sort || 0) - (b.sort || 0) || a.name.localeCompare(b.name, "fr"));
      h += kids.map((p) => placeRow(p)).join("");
      h += `<div class="li add" data-act="addzone" data-id="${me.id}">➕ Zone non listée ici</div>`;
    }
    return h + `</div><div style="height:90px"></div>`;
  }
  function placeRow(p, withPath) {
    const sel = st.sel.has(p.id);
    const nk = (st.w.kids.get(p.id) || []).length;
    const c = p.kind === "country" ? st.w.countries.get(p.id) : null;
    const sub = withPath ? esc(st.w.pathNames(p.id).slice(0, -1).join(" › ") || (c ? c.continent : "")) :
      (p.source === "user" ? `✏️ ajoutée · ${Math.round(100 * (p.share != null ? p.share : P.DEFAULT_SHARE))} % de la zone` :
        (nk ? `${nk} sous-zone${nk > 1 ? "s" : ""}` : ""));
    return `<div class="li ${sel ? "sel" : ""}"><div class="chk" data-act="sel" data-id="${p.id}">${sel ? "✓" : ""}</div>
      ${c ? flag(c) : ""}<div class="name" data-act="${nk || p.kind === "country" ? "nav" : "sel"}" data-id="${p.id}"><b>${esc(p.name)}</b>
      ${sub ? `<div class="sub ell">${sub}</div>` : ""}</div>${pctBadge(p.id)}
      ${p.source === "user" ? `<button class="go" data-act="zone" data-id="${p.id}">⋯</button>` :
        (nk || p.kind === "country" ? `<span class="go" data-act="nav" data-id="${p.id}">›</span>` : "")}</div>`;
  }
  function bindExplore() {
    const q = $("#q");
    if (!q) return;
    q.addEventListener("input", () => {
      st.q = q.value;
      const pos = q.selectionStart;
      $("#view").innerHTML = exploreView();
      bindExplore();
      const nq = $("#q");
      nq.focus();
      try { nq.setSelectionRange(pos, pos); } catch (e) { /* type search */ }
    });
  }
  function selbar() {
    const b = $("#selbar");
    if (!st.sel.size || st.tab !== "explore") { b.hidden = true; return; }
    b.hidden = false;
    b.innerHTML = `<div class="grow"><b>${st.sel.size}</b> lieu${st.sel.size > 1 ? "x" : ""} sélectionné${st.sel.size > 1 ? "s" : ""}</div>
      <button class="btn" data-act="clearsel" style="background:rgba(255,255,255,.12);color:#fff">Vider</button>
      <button class="btn primary" data-act="inject">✈️ Enregistrer</button>`;
  }

  // ================================================================== ENREGISTRER UN SÉJOUR
  function recentStays() {
    return P.buildStays(st.w).slice().reverse().slice(0, 25);
  }
  function stayTitle(x) {
    return x.countries.map((c) => c.name.split(" (")[0]).join(" + ") + " · " + P.dateLabel(x) +
      (x.duration ? " · " + P.durationLabel(x.duration) : "");
  }
  function injectSheet() {
    let ids = [...st.sel];
    // le détail l'emporte : un lieu englobant un autre lieu coché n'est pas enregistré
    const anc = new Set();
    for (const id of ids) for (const p of st.w.lineage(id).slice(0, -1)) if (st.sel.has(p.id)) anc.add(p.id);
    const dropped = ids.filter((i) => anc.has(i));
    ids = ids.filter((i) => !anc.has(i));
    const today = new Date();
    const stays = recentStays();
    sheet(`<h1>✈️ Enregistrer</h1>
      <div class="chips">${ids.map((i) => `<span class="chip">${esc(st.w.pathLabel(i))}</span>`).join("")}</div>
      ${dropped.length ? `<div class="note">Le détail l'emporte : ${dropped.map((i) => esc(st.w.places.get(i).name)).join(", ")} n'est pas enregistré en plus de ses sous-zones.</div>` : ""}
      <div class="field"><label>🧳 Séjour</label><select id="iStay"><option value="">🆕 Nouveau séjour</option>
        ${stays.map((x) => `<option value="${esc(x.batch)}">↪ ${esc(stayTitle(x))}</option>`).join("")}</select></div>
      <div id="iNew"><div class="field"><label>📅 Date</label><div class="three">
        <select id="iDay">${dayOpts(today.getDate())}</select><select id="iMonth">${monthOpts(today.getMonth() + 1)}</select>
        <select id="iYear">${yearsOpts(today.getFullYear())}</select></div></div>
        <div class="field"><label>⏱ Durée du séjour</label><div class="two"><input id="iDur" type="number" min="0" inputmode="numeric" placeholder="ex. 5">
        <select id="iUnit"><option value="1">jours</option><option value="7">semaines</option></select></div></div></div>
      <div id="iOld" hidden><div class="note" id="iOldInfo"></div>
        <div class="field"><label>⏱ Jours passés sur ces lieux (facultatif)</label>
        <input id="iHere" type="number" min="0" inputmode="numeric" placeholder="vide = tout le séjour"></div></div>
      <div class="field"><label>🗺️ Part parcourue : <span id="iCovL">100 %</span></label><input id="iCov" type="range" min="5" max="100" step="5" value="100"></div>
      <div class="field"><label>💬 Commentaire</label><input id="iNote" type="text" placeholder="facultatif"></div>
      <div class="actions"><button class="btn" data-act="close">Annuler</button><button class="btn primary" id="iSave">✅ Enregistrer</button></div>`,
    (el) => {
      const sSel = $("#iStay", el);
      sSel.addEventListener("change", () => {
        const b = sSel.value;
        $("#iNew", el).hidden = !!b;
        $("#iOld", el).hidden = !b;
        const x = stays.find((s) => s.batch === b);
        if (x) $("#iOldInfo", el).textContent = "Date et durée reprises du séjour : " + stayTitle(x);
      });
      $("#iCov", el).addEventListener("input", (e) => { $("#iCovL", el).textContent = e.target.value + " %"; });
      $("#iSave", el).addEventListener("click", () => {
        const b = sSel.value;
        const x = stays.find((s) => s.batch === b);
        const t = P.now();
        let when;
        if (x) {
          const v0 = x.visits[0];
          when = { year: v0.year, month: v0.month, day: v0.day, duration_days: x.duration };
        } else {
          const d = num($("#iDur", el).value);
          when = { year: num($("#iYear", el).value), month: num($("#iMonth", el).value), day: num($("#iDay", el).value),
            duration_days: d ? d * Number($("#iUnit", el).value) : null };
        }
        const batch = x ? x.batch : P.uid();
        const here = x ? num($("#iHere", el).value) : null;
        for (const id of ids) {
          st.w.user.visits.push(Object.assign({ uid: P.uid(), path: st.w.pathNames(id), coverage: Number($("#iCov", el).value) / 100,
            note: $("#iNote", el).value.trim() || null, batch, days_here: here || null, created_at: t, updated_at: t }, when));
        }
        st.sel.clear();
        closeSheet();
        changed(ids.length);
        toast(`✅ ${ids.length} lieu${ids.length > 1 ? "x" : ""} enregistré${ids.length > 1 ? "s" : ""} — bon voyage !`);
        render();
      });
    });
  }

  // ------------------------------------------------------------------ zones ajoutées à la main
  function addZoneSheet(parentId) {
    const parent = st.w.places.get(parentId);
    const share = Math.round(100 * st.w.suggestShare(parentId));
    sheet(`<h1>➕ Zone non listée</h1><p class="muted">Sous <b>${esc(st.w.pathLabel(parentId))}</b></p>
      <div class="field"><label>Nom</label><input id="zName" type="text" placeholder="ex. Sud du Québec, Lido, Vieille ville…"></div>
      <div class="field"><label>Part estimée de ${esc(parent.name)} : <span id="zL">${share} %</span></label>
        <input id="zShare" type="range" min="1" max="100" value="${share}"></div>
      <div class="actions"><button class="btn" data-act="close">Annuler</button><button class="btn primary" id="zOk">Ajouter</button></div>`,
    (el) => {
      $("#zShare", el).addEventListener("input", (e) => { $("#zL", el).textContent = e.target.value + " %"; });
      $("#zOk", el).addEventListener("click", () => {
        const name = $("#zName", el).value.trim();
        if (!name) { toast("Donne un nom à la zone"); return; }
        const path = st.w.pathNames(parentId).concat([name]);
        if (st.w.resolve(path) !== undefined) { toast("Cette zone existe déjà"); return; }
        const key = P.pathKey(path);
        st.w.user.deleted.zone = st.w.user.deleted.zone.filter(([k]) => k !== key);
        st.w.user.zones.push({ path, share: Number($("#zShare", el).value) / 100, updated_at: P.now() });
        closeSheet();
        changed();
        const id = st.w.resolve(path);
        if (id !== undefined) st.sel.add(id);
        toast(`➕ « ${name} » ajoutée et cochée`);
        render();
      });
    });
  }
  function zoneSheet(id) {
    const p = st.w.places.get(Number(id));
    if (!p || p.source !== "user") return;
    const share = Math.round(100 * (p.share != null ? p.share : P.DEFAULT_SHARE));
    sheet(`<h1>✏️ ${esc(p.name)}</h1><p class="muted">${esc(st.w.pathLabel(p.id))}</p>
      <div class="field"><label>Nom</label><input id="zName" type="text" value="${esc(p.name)}"></div>
      <div class="field"><label>Part de la zone parente : <span id="zL">${share} %</span></label>
        <input id="zShare" type="range" min="1" max="100" value="${share}"></div>
      <div class="actions"><button class="btn" id="zDel" style="color:var(--coral)">🗑️ Supprimer</button>
        <button class="btn primary" id="zOk">Enregistrer</button></div>`,
    (el) => {
      $("#zShare", el).addEventListener("input", (e) => { $("#zL", el).textContent = e.target.value + " %"; });
      $("#zOk", el).addEventListener("click", () => {
        const u = st.w.user, t = P.now();
        const oldPath = st.w.pathNames(p.id), name = $("#zName", el).value.trim() || p.name;
        const z = p.zone;
        z.share = Number($("#zShare", el).value) / 100;
        z.updated_at = t;
        if (name !== p.name) {        // renommer : l'ancien chemin disparaît aussi sur le PC
          const oldKey = P.pathKey(oldPath), n = oldPath.length;
          for (const x of u.zones) {
            const k = P.pathKey(x.path);
            if (k === oldKey || k.startsWith(oldKey + "|")) {
              u.deleted.zone.push([k, t]);
              x.path = oldPath.slice(0, -1).concat([name], x.path.slice(n));
              x.updated_at = t;
            }
          }
          for (const v of u.visits) {
            const k = P.pathKey(v.path || []);
            if (k === oldKey || k.startsWith(oldKey + "|")) {
              v.path = oldPath.slice(0, -1).concat([name], v.path.slice(n));
              v.updated_at = t;
            }
          }
        }
        closeSheet();
        changed();
        render();
      });
      $("#zDel", el).addEventListener("click", () => {
        const u = st.w.user, t = P.now();
        const key = P.pathKey(st.w.pathNames(p.id));
        const nV = u.visits.filter((v) => { const k = P.pathKey(v.path || []); return k === key || k.startsWith(key + "|"); });
        if (!confirm(`Supprimer « ${p.name} »${nV.length ? ` et ses ${nV.length} visite(s)` : ""} ?`)) return;
        for (const v of nV) u.deleted.visit.push([v.uid, t]);
        u.visits = u.visits.filter((v) => !nV.includes(v));
        for (const x of u.zones) {
          const k = P.pathKey(x.path);
          if (k === key || k.startsWith(key + "|")) u.deleted.zone.push([k, t]);
        }
        u.zones = u.zones.filter((x) => { const k = P.pathKey(x.path); return k !== key && !k.startsWith(key + "|"); });
        st.sel.delete(p.id);
        closeSheet();
        changed();
        render();
      });
    });
  }

  // ================================================================== VOYAGES
  function tripsView() {
    let h = `<div class="pad"><div class="seg"><button data-act="tripmode" data-id="pays" class="${st.tripMode === "pays" ? "on" : ""}">🗂️ Par pays</button>
      <button data-act="tripmode" data-id="annee" class="${st.tripMode === "annee" ? "on" : ""}">📅 Par année</button></div>`;
    h += st.tripMode === "pays" ? byCountry() : album();
    return h + `</div>`;
  }
  function byCountry() {
    let h = "";
    for (const hid of st.w.homeIds()) {
      const c = st.w.countries.get(hid);
      h += `<div class="card home row">${flag(c, true)}<div class="grow"><b>🏠 ${esc(c.name)}</b>
        <div class="muted small">Ton pays : compté à 100 % dans les statistiques, sans être un séjour.</div></div><span class="pill g">100 %</span></div>`;
    }
    const by = new Map();
    for (const v of st.w.visits()) {
      const cid = st.w.countryOfVisit(v);
      if (!by.has(cid)) by.set(cid, []);
      by.get(cid).push(v);
    }
    if (!by.size && !h) return `<div class="empty"><div class="big">🧳</div><p class="muted">Pas encore de voyage. Note ton premier lieu dans 🧭 Explorer, ou importe le fichier du PC (🔄).</p></div>`;
    const key = (vs) => Math.max(...vs.map((v) => (v.year || 0) * 10000 + (v.month || 0) * 100 + (v.day || 0)));
    const stayCountries = new Map();
    for (const v of st.w.visits()) {
      const b = v.batch || v.created_at;
      if (!stayCountries.has(b)) stayCountries.set(b, new Set());
      stayCountries.get(b).add(st.w.countryOfVisit(v));
    }
    const allStays = new Map(P.buildStays(st.w).map((x) => [x.batch, x]));
    for (const [cid, vs] of [...by].sort((a, b) => key(b[1]) - key(a[1]))) {
      const c = st.w.countries.get(cid);
      const [n, days] = P.staysAndDays(vs, true);
      const pct = st.cov.pct(cid);
      const open = st.open.has(cid);
      h += `<div class="card country"><div class="head" data-act="open" data-id="${cid}">${flag(c, true)}<div class="grow">
        <b>${esc(c.name)}</b><div class="muted small">${n} séjour${n > 1 ? "s" : ""}${days ? ` · ≈ ${P.durationLabel(days)} sur place` : ""}</div>
        <div class="bar" style="margin-top:6px"><i style="width:${Math.max(2, pct)}%"></i></div></div>
        <div style="text-align:right"><b>${fmt(pct)} %</b><div class="muted small">${open ? "▲" : "▼"}</div></div></div>`;
      if (open) {
        const groups = new Map();
        for (const v of vs) {
          const b = v.batch || v.created_at;
          if (!groups.has(b)) groups.set(b, []);
          groups.get(b).push(v);
        }
        h += `<div class="body">`;
        const gk = (g) => (g[0].year || 0) * 10000 + (g[0].month || 0) * 100 + (g[0].day || 0);
        for (const [b, g] of [...groups].sort((x, y) => gk(y[1]) - gk(x[1]))) {
          const stay = allStays.get(b);
          const dur = Math.max(0, ...g.map((v) => v.duration_days || 0));
          const here = g.reduce((s, v) => s + (v.days_here || 0), 0);
          const multi = (stayCountries.get(b) || new Set()).size > 1;
          h += `<div class="stay"><div class="row"><span class="stamp">${esc(P.dateLabel(g[0]))}</span>
            <span class="pill b">${here && dur && here < dur ? `⏱ ${P.durationLabel(here)} ici` : (dur ? `⏱ ${P.durationLabel(dur)}` : "")}</span>
            <span class="grow"></span><button class="btn" style="padding:6px 10px" data-act="editstay" data-id="${esc(b)}">✏️ Séjour</button></div>`;
          if (multi && stay) {
            const others = stay.visits.filter((v) => st.w.countryOfVisit(v) !== cid)
              .map((v) => `${st.w.countries.get(st.w.countryOfVisit(v)).name.split(" (")[0]} (${st.w.places.get(v._pid).name})`);
            h += `<div class="multi">🧳 <b>Étape du voyage ${esc(stay.countries.map((x) => x.name.split(" (")[0]).join(" + "))}</b>
              ${stay.duration ? ` · ${P.durationLabel(stay.duration)} au total` : ""} · avec ${esc([...new Set(others)].join(", "))}</div>`;
          }
          for (const v of g) {
            const lab = st.w.lineage(v._pid).slice(1).map((p) => p.name).join(" › ") || "Tout le pays";
            h += `<div class="pl">📍 <span class="grow">${esc(lab)}${v.coverage != null && v.coverage < 1 ? ` <span class="muted small">(${Math.round(v.coverage * 100)} %)</span>` : ""}</span>
              <button class="x" data-act="editvisit" data-id="${esc(v.uid)}">✏️</button></div>`;
          }
          const note = g.find((v) => v.note);
          if (note) h += `<div class="muted small">💬 ${esc(note.note)}</div>`;
          h += `</div>`;
        }
        h += `</div>`;
      }
      h += `</div>`;
    }
    return h;
  }
  function stayCard(x, first) {
    const names = x.countries.map((c) => c.name.split(" (")[0]).join(" · ");
    const flags = x.countries.slice(0, 3).map((c) => (c.iso2 && st.flags[c.iso2.toLowerCase()]) ? `<img src="${st.flags[c.iso2.toLowerCase()]}" alt="">` : "").join("");
    const when = x.month ? `${x.season} ${x.day ? x.day + " " : ""}${P.MONTHS[x.month - 1]} ${x.year}` : (x.year ? `${x.emoji} ${x.year}` : "Date inconnue");
    const places = [...new Set(x.places.map((p) => p.split(" › ").pop()))];
    return `<div class="scard"><div class="band" style="background:linear-gradient(90deg, ${x.color}, ${x.color}bb)">${flags}<span class="ell">${esc(names)}</span></div>
      <div class="in"><div class="row"><b style="color:${x.color}">${esc(when)}</b><span class="grow"></span>${x.duration ? `<span class="pill b">⏱ ${P.durationLabel(x.duration)}</span>` : ""}</div>
      <div class="muted" style="margin-top:4px">📍 ${esc(places.slice(0, 4).join(" · "))}${places.length > 4 ? ` +${places.length - 4}` : ""}</div>
      ${x.note ? `<div class="small" style="margin-top:3px">💬 ${esc(x.note)}</div>` : ""}
      ${first && first.length ? `<div style="margin-top:6px"><span class="first">✨ 1ʳᵉ fois : ${esc(first.map((c) => c.name.split(" (")[0]).join(", "))}</span></div>` : ""}</div></div>`;
  }
  function album() {
    const stays = P.buildStays(st.w);
    if (!stays.length) return `<div class="empty"><div class="big">📅</div><p class="muted">Ton album se remplira avec tes séjours.</p></div>`;
    const seen = new Set(st.w.homeIds());
    const firsts = new Map();
    for (const x of stays) {
      const nw = x.countries.filter((c) => !seen.has(c.id));
      nw.forEach((c) => seen.add(c.id));
      firsts.set(x.batch, nw);
    }
    const years = new Map();
    for (const x of stays) {
      const k = x.year || "?";
      if (!years.has(k)) years.set(k, []);
      years.get(k).push(x);
    }
    let h = "";
    for (const [y, xs] of [...years].reverse()) {
      const days = xs.reduce((s, x) => s + (x.duration || 0), 0);
      const nNew = xs.reduce((s, x) => s + firsts.get(x.batch).length, 0);
      h += `<div class="year"><b>${y === "?" ? "Date ?" : y}</b><span class="muted small">${xs.length} séjour${xs.length > 1 ? "s" : ""}${days ? ` · ${days} jours` : ""}</span>
        ${nNew ? `<span class="pill g">🆕 +${nNew} pays</span>` : ""}</div>`;
      h += xs.slice().reverse().map((x) => stayCard(x, firsts.get(x.batch))).join("");
    }
    return h;
  }
  function visitByUid(uid) { return st.w.user.visits.find((v) => v.uid === uid); }
  function editVisitSheet(uid) {
    const v = visitByUid(uid);
    if (!v) return;
    const batch = v.batch || v.created_at;
    const mates = st.w.visits().filter((x) => (x.batch || x.created_at) === batch);
    const shared = mates.length > 1;
    const stay = P.buildStays(st.w).find((x) => x.batch === batch);
    sheet(`<h1>✏️ ${esc(st.w.places.get(v._pid).name)}</h1><p class="muted">${esc(st.w.pathLabel(v._pid))}</p>
      ${shared && stay ? `<div class="multi">🧳 Fait partie du séjour <b>${esc(stayTitle(stay))}</b> — la date et la durée se modifient avec « ✏️ Séjour ».</div>` :
        `<div class="field"><label>📅 Date</label><div class="three"><select id="eDay">${dayOpts(v.day)}</select>
        <select id="eMonth">${monthOpts(v.month)}</select><select id="eYear">${yearsOpts(v.year)}</select></div></div>
        <div class="field"><label>⏱ Durée (jours)</label><input id="eDur" type="number" min="0" inputmode="numeric" value="${v.duration_days || ""}"></div>`}
      ${shared ? `<div class="field"><label>⏱ Jours passés ici</label><input id="eHere" type="number" min="0" inputmode="numeric" placeholder="vide = tout le séjour" value="${v.days_here || ""}"></div>` : ""}
      <div class="field"><label>🗺️ Part parcourue : <span id="eCovL">${Math.round((v.coverage == null ? 1 : v.coverage) * 100)} %</span></label>
        <input id="eCov" type="range" min="5" max="100" step="5" value="${Math.round((v.coverage == null ? 1 : v.coverage) * 100)}"></div>
      <div class="field"><label>💬 Commentaire</label><input id="eNote" type="text" value="${esc(v.note || "")}"></div>
      <div class="actions"><button class="btn" id="eDel" style="color:var(--coral)">🗑️ Retirer</button><button class="btn primary" id="eOk">Enregistrer</button></div>`,
    (el) => {
      $("#eCov", el).addEventListener("input", (e) => { $("#eCovL", el).textContent = e.target.value + " %"; });
      $("#eOk", el).addEventListener("click", () => {
        v.coverage = Number($("#eCov", el).value) / 100;
        v.note = $("#eNote", el).value.trim() || null;
        if (shared) v.days_here = num($("#eHere", el).value) || null;
        else {
          v.year = num($("#eYear", el).value); v.month = num($("#eMonth", el).value); v.day = num($("#eDay", el).value);
          v.duration_days = num($("#eDur", el).value) || null;
        }
        v.updated_at = P.now();
        closeSheet(); changed(); render(); toast("✅ Corrigé");
      });
      $("#eDel", el).addEventListener("click", () => {
        if (!confirm("Retirer ce lieu du séjour ?")) return;
        st.w.user.deleted.visit.push([v.uid, P.now()]);
        st.w.user.visits = st.w.user.visits.filter((x) => x !== v);
        closeSheet(); changed(); render(); toast("🗑️ Lieu retiré");
      });
    });
  }
  function editStaySheet(batch) {
    const stay = P.buildStays(st.w).find((x) => x.batch === batch);
    if (!stay) return;
    const v0 = stay.visits[0];
    sheet(`<h1>✏️ Séjour</h1><p class="muted">${esc(stayTitle(stay))}<br>${stay.visits.length} lieu(x) : ${esc(stay.places.join(", "))}</p>
      <div class="field"><label>📅 Date</label><div class="three"><select id="sDay">${dayOpts(v0.day)}</select>
        <select id="sMonth">${monthOpts(v0.month)}</select><select id="sYear">${yearsOpts(v0.year)}</select></div></div>
      <div class="field"><label>⏱ Durée du séjour (jours)</label><input id="sDur" type="number" min="0" inputmode="numeric" value="${stay.duration || ""}"></div>
      <div class="field"><label>💬 Commentaire</label><input id="sNote" type="text" value="${esc(stay.note || "")}"></div>
      <div class="actions"><button class="btn" id="sDel" style="color:var(--coral)">🗑️ Supprimer</button><button class="btn primary" id="sOk">Enregistrer</button></div>`,
    (el) => {
      $("#sOk", el).addEventListener("click", () => {
        const t = P.now();
        for (const v of stay.visits) {
          v.year = num($("#sYear", el).value); v.month = num($("#sMonth", el).value); v.day = num($("#sDay", el).value);
          v.duration_days = num($("#sDur", el).value) || null;
          v.note = $("#sNote", el).value.trim() || null;
          v.updated_at = t;
        }
        closeSheet(); changed(stay.visits.length); render(); toast("✅ Séjour corrigé");
      });
      $("#sDel", el).addEventListener("click", () => {
        if (!confirm(`Supprimer tout ce séjour (${stay.visits.length} lieu(x)) ? Les lieux eux-mêmes sont conservés.`)) return;
        const t = P.now();
        const uids = new Set(stay.visits.map((v) => v.uid));
        for (const u of uids) st.w.user.deleted.visit.push([u, t]);
        st.w.user.visits = st.w.user.visits.filter((v) => !uids.has(v.uid));
        closeSheet(); changed(uids.size); render(); toast("🗑️ Séjour supprimé");
      });
    });
  }

  // ================================================================== DÉFIS
  function challengeView() {
    const srs = P.subregionStats(st.w);
    const n = [...srs.values()].filter((x) => x.visited).length;
    const lvl = P.niveau(st.ref, n);
    const nxt = st.ref.niveaux.find(([s]) => s > n);
    const best = [...srs.values()].filter((x) => x.visited).sort((a, b) => b.pct - a.pct)[0];
    let h = `<div class="pad"><div class="tiles"><div class="tile t1"><b>${n} / 21</b><span>sous-régions conquises</span></div>
      <div class="tile t4"><b style="font-size:20px">${esc(lvl)}</b><span>${nxt ? `encore ${nxt[0] - n} pour « ${esc(nxt[1])} »` : "tu as tout conquis !"}</span></div></div>
      ${best ? `<div class="card row" style="margin-top:10px">🥇<div class="grow"><b>La mieux explorée : ${esc(best.short)}</b>
        <div class="muted small">${best.n_visited_countries} / ${best.n_countries || 1} pays · ${Math.round(best.pct)} %</div></div></div>` : ""}`;
    for (const g of st.ref.groups) {
      const keys = g.keys.filter((k) => srs.has(k));
      const won = keys.filter((k) => srs.get(k).visited).length;
      h += `<div class="ghead"><b>${g.emoji} ${esc(g.name)}</b><span class="pill ${won ? "g" : ""}">${won} / ${keys.length} conquise${won > 1 ? "s" : ""}</span></div><div class="grid2">`;
      const ord = keys.slice().sort((a, b) => (srs.get(b).visited - srs.get(a).visited) || srs.get(b).pct - srs.get(a).pct);
      for (const k of ord) {
        const s = srs.get(k);
        const col = s.visited ? s.color : "#CFC6BB";
        const nc = s.n_countries ? `${s.n_visited_countries}/${s.n_countries} pays` : "territoire";
        h += `<div class="sr ${s.visited ? "" : "off"}" style="border-left-color:${col}"><div class="row"><span class="t grow" style="color:${s.visited ? s.color : "#9A9087"}">${s.emoji} ${esc(s.short)}</span>
          <b class="small">${s.visited ? Math.round(s.pct) + " %" : ""}</b></div>
          <div class="bar" style="margin:5px 0"><i style="width:${s.pct}%;background:${col}"></i></div>
          <div class="muted small">${s.visited ? nc + (s.first ? ` · ${s.first}${s.last !== s.first ? "→" + s.last : ""}` : "") : "à conquérir"}</div></div>`;
      }
      h += `</div>`;
    }
    return h + `</div>`;
  }

  // ================================================================== CARTE
  const LAND = "#D9D9D9", BORDER = "#9E9E9E", PARTIAL = "#DDF0D3", G_LOW = [0x6F, 0xBF, 0x5A], G_HIGH = [0x2E, 0x7D, 0x32];
  const lerp = (t) => { t = Math.max(0, Math.min(1, t)); return `rgb(${G_LOW.map((a, i) => Math.round(a + (G_HIGH[i] - a) * t)).join(",")})`; };
  function toPath(rings, f) {
    const p = new Path2D();
    const bb = [Infinity, Infinity, -Infinity, -Infinity];
    for (const poly of rings) for (const r of poly) {
      p.moveTo(r[0], r[1]);
      for (let i = 2; i < r.length; i += 2) p.lineTo(r[i], r[i + 1]);
      p.closePath();
      for (let i = 0; i < r.length; i += 2) {
        if (r[i] < bb[0]) bb[0] = r[i]; if (r[i + 1] < bb[1]) bb[1] = r[i + 1];
        if (r[i] > bb[2]) bb[2] = r[i]; if (r[i + 1] > bb[3]) bb[3] = r[i + 1];
      }
    }
    if (f) f.bb = bb;
    return p;
  }
  async function loadGeo0() {
    if (!st.geo0) {
      const r = await fetch("data/geo0.json");
      st.geo0 = (await r.json()).map((f) => Object.assign(f, { path: toPath(f.p, f), p: null }));
    }
    return st.geo0;
  }
  async function loadGeo1(code) {
    if (!st.geo1raw) {
      try { st.geo1raw = await (await fetch("data/geo1.json")).json(); } catch (e) { st.geo1raw = {}; }
    }
    if (st.geo1.has(code)) return st.geo1.get(code);
    const fs = (st.geo1raw[code] || []).map((f) => Object.assign(f, { path: toPath(f.p, f), p: null }));
    st.geo1.set(code, fs);
    return fs;
  }
  async function mapView(v) {
    v.innerHTML = `<div id="mapwrap"><canvas id="cv"></canvas><div id="mapinfo"></div>
      <div class="legend"><i style="background:${PARTIAL}"></i>pays touché<i style="background:${lerp(1)}"></i>zone visitée</div>
      <div class="mapbtns"><button data-act="zoom" data-id="1.6">＋</button><button data-act="zoom" data-id="0.625">－</button><button data-act="zoom" data-id="0" title="Mes pays">⌂</button><button data-act="zoom" data-id="-1" title="Le monde">🌍</button></div></div>`;
    const g0 = await loadGeo0();
    if (st.tab !== "map") return;
    // colorations (même règle que le PC)
    const cov = st.cov, w = st.w;
    const touchedCodes = [];
    for (const f of g0) {
      f.fill = LAND; f.tip = f.n;
      if (f.c) {
        const c = w.countries.get(f.c);
        f.tip = c ? c.name : f.n;
        if (cov.touched(f.c)) {
          f.fill = cov.covered(f.c) >= 0.999 ? lerp(1) : PARTIAL;
          f.tip += cov.home.has(f.c) ? " — 🏠 ton pays" : ` — ${fmt(cov.pct(f.c))} % visité`;
          if (c) touchedCodes.push(...c.codes);
        } else f.tip += " — non visité";
      } else if (f.t && w.places.has(f.t)) {
        f.tip = w.pathLabel(f.t);
        if (cov.touched(f.t)) { f.fill = lerp(cov.covered(f.t)); f.tip += ` — ${fmt(cov.pct(f.t))} % visité`; }
        else f.tip += " — non visité";
      }
    }
    const codeVal = new Map();
    for (const pid of cov.own.keys()) {
      let node = w.places.get(pid);
      while (node && !node.geo && node.kind !== "country") node = w.places.get(node.parent);
      if (node && node.geo) {
        const val = cov.covered(node.id);
        for (const code of node.geo.split(",")) if (!codeVal.has(code) || val >= codeVal.get(code)[0]) codeVal.set(code, [val, node.id]);
      }
    }
    const regionsF = [];
    for (const code of [...new Set(touchedCodes)]) {
      for (const f of await loadGeo1(code)) {
        const cv = codeVal.get(f.k);
        const ctry = w.countries.get([...w.countries.values()].find((c) => c.codes.includes(code)).id);
        if (cv) { f.fill = lerp(cv[0]); f.tip = `📍 ${w.pathLabel(cv[1])}${w.pathLabel(cv[1]).includes(f.n) ? "" : " · " + f.n} — ${Math.round(cv[0] * 100)} % visité`; }
        else {
          f.fill = null;
          f.tip = cov.home.has(ctry.id) ? `📍 ${f.n} (${ctry.name}) — 🏠 ton pays` :
            (cov.covered(ctry.id) >= 0.999 ? `📍 ${f.n} (${ctry.name}) — pays parcouru en entier` : `${f.n} (${ctry.name}) — pas encore visitée`);
        }
        regionsF.push(f);
      }
    }
    if (st.tab !== "map") return;
    setupCanvas(g0, regionsF);
  }
  function setupCanvas(g0, g1) {
    const cv = $("#cv"), wrap = $("#mapwrap"), info = $("#mapinfo");
    const ctx = cv.getContext("2d");
    const dpr = window.devicePixelRatio || 1;
    const m = st.map || (st.map = { s: 0, x: 0, y: 0 });
    let W = 0, H = 0, hl = null;
    function size() {
      W = wrap.clientWidth; H = wrap.clientHeight;
      cv.width = W * dpr; cv.height = H * dpr;
      if (!m.s) home();
    }
    function fitBox(b) {
      const bw = Math.max(b[2] - b[0], 60), bh = Math.max(b[3] - b[1], 60);
      m.s = Math.min(W / bw, (H - 70) / bh) * 0.9;
      m.x = W / 2 - m.s * (b[0] + b[2]) / 2; m.y = (H - 40) / 2 - m.s * (b[1] + b[3]) / 2;
    }
    // vue de départ : les pays visités (sinon le monde entier)
    function home() {
      const b = [Infinity, Infinity, -Infinity, -Infinity];
      for (const f of g0) {
        if (f.fill === LAND || !f.bb) continue;
        if (f.bb[2] - f.bb[0] > 700) continue;      // ignore les géants à cheval (Russie, Fidji…)
        b[0] = Math.min(b[0], f.bb[0]); b[1] = Math.min(b[1], f.bb[1]); b[2] = Math.max(b[2], f.bb[2]); b[3] = Math.max(b[3], f.bb[3]);
      }
      if (b[0] === Infinity) { m.s = Math.min(W / 1760, H / 900) * 0.98; m.x = W / 2; m.y = H / 2 + 10; }
      else fitBox(b);
    }
    function world() { m.s = Math.min(W / 1760, H / 900) * 0.98; m.x = W / 2; m.y = H / 2 + 10; }
    function draw() {
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
      ctx.fillStyle = "#EEF4F8"; ctx.fillRect(0, 0, W, H);
      ctx.setTransform(dpr * m.s, 0, 0, dpr * m.s, dpr * m.x, dpr * m.y);
      ctx.lineWidth = 0.6 / m.s; ctx.strokeStyle = BORDER;
      for (const f of g0) { ctx.fillStyle = f.fill; ctx.fill(f.path, "evenodd"); ctx.stroke(f.path); }
      ctx.lineWidth = 0.4 / m.s; ctx.strokeStyle = "#A9C99B";
      for (const f of g1) { if (f.fill) { ctx.fillStyle = f.fill; ctx.fill(f.path, "evenodd"); } ctx.stroke(f.path); }
      if (hl) { ctx.lineWidth = 2.2 / m.s; ctx.strokeStyle = "#FF9F43"; ctx.stroke(hl.path); }
    }
    function pick(px, py) {
      ctx.setTransform(dpr * m.s, 0, 0, dpr * m.s, dpr * m.x, dpr * m.y);
      for (const f of g1) if (ctx.isPointInPath(f.path, px * dpr, py * dpr, "evenodd")) return f;
      for (const f of g0) if (ctx.isPointInPath(f.path, px * dpr, py * dpr, "evenodd")) return f;
      return null;
    }
    function zoomAt(k, px, py) {
      const ns = Math.max(0.15, Math.min(60, m.s * k));
      k = ns / m.s;
      m.x = px - (px - m.x) * k; m.y = py - (py - m.y) * k; m.s = ns;
      draw();
    }
    st.mapZoom = (k) => { if (k === 0) { home(); draw(); } else if (k < 0) { world(); draw(); } else zoomAt(k, W / 2, H / 2); };
    const ptrs = new Map();
    let moved = false, last = null, pinch = null;
    cv.addEventListener("pointerdown", (e) => { cv.setPointerCapture(e.pointerId); ptrs.set(e.pointerId, [e.offsetX, e.offsetY]); moved = false; last = [e.offsetX, e.offsetY]; pinch = null; });
    cv.addEventListener("pointermove", (e) => {
      if (!ptrs.has(e.pointerId)) return;
      ptrs.set(e.pointerId, [e.offsetX, e.offsetY]);
      if (ptrs.size === 2) {
        const [a, b] = [...ptrs.values()];
        const d = Math.hypot(a[0] - b[0], a[1] - b[1]), c = [(a[0] + b[0]) / 2, (a[1] + b[1]) / 2];
        if (pinch) { m.x += c[0] - pinch.c[0]; m.y += c[1] - pinch.c[1]; zoomAt(d / pinch.d, c[0], c[1]); }
        pinch = { d, c }; moved = true; return;
      }
      const dx = e.offsetX - last[0], dy = e.offsetY - last[1];
      if (Math.abs(dx) + Math.abs(dy) > 3) moved = true;
      if (moved) { m.x += dx; m.y += dy; last = [e.offsetX, e.offsetY]; draw(); }
    });
    const up = (e) => {
      const wasTap = !moved && ptrs.size === 1;
      ptrs.delete(e.pointerId);
      if (ptrs.size < 2) pinch = null;
      if (ptrs.size === 1) last = [...ptrs.values()][0];
      if (wasTap) {
        const f = pick(e.offsetX, e.offsetY);
        hl = f; draw();
        if (f) { info.textContent = f.tip; info.style.display = "block"; } else info.style.display = "none";
      }
    };
    cv.addEventListener("pointerup", up);
    cv.addEventListener("pointercancel", up);
    cv.addEventListener("dblclick", (e) => zoomAt(2, e.offsetX, e.offsetY));
    cv.addEventListener("wheel", (e) => { e.preventDefault(); zoomAt(e.deltaY < 0 ? 1.2 : 1 / 1.2, e.offsetX, e.offsetY); }, { passive: false });
    window.addEventListener("resize", () => { if (st.tab === "map" && $("#cv")) { size(); draw(); } });
    size(); draw();
  }

  // ================================================================== SYNCHRO ET RÉGLAGES
  function syncSheet() {
    const u = st.w.user;
    sheet(`<h1>🔄 Synchroniser avec le PC</h1>
      <p class="muted small">Le PC et le téléphone s'échangent un fichier, par exemple via ton <b>Google Drive</b>.</p>
      <div class="card"><b>1. Recevoir le carnet du PC</b><p class="muted small">Sur le PC : Fichier › 📱 Synchroniser › <i>Synchroniser maintenant</i>. Puis ici, choisis le fichier <b>place2be_sync.json</b>.</p>
        <button class="btn green block" data-act="import">📥 Importer le fichier du PC</button></div>
      <div class="card"><b>2. Envoyer mes ajouts au PC</b><p class="muted small">${u.pending ? `<b>${u.pending} modification(s)</b> depuis le dernier envoi. ` : "Tout est déjà envoyé. "}
        Choisis « Drive » (dossier d'échange) dans le menu de partage, puis sur le PC : <i>Synchroniser maintenant</i>.</p>
        <button class="btn primary block" data-act="export">📤 Envoyer au PC</button></div>
      <p class="muted small">${u.last_sync ? `Dernier import : ${esc(u.last_sync.replace("T", " à "))}` : "Aucun import pour l'instant."}${u.last_export ? ` · Dernier envoi : ${esc(u.last_export.replace("T", " à "))}` : ""}</p>
      <button class="btn block" data-act="close">Fermer</button>`);
  }
  function importFile() {
    const inp = $("#fileIn");
    inp.value = "";
    inp.onchange = () => {
      const f = inp.files[0];
      if (!f) return;
      const rd = new FileReader();
      rd.onload = () => {
        try {
          const data = JSON.parse(rd.result);
          const out = P.merge(st.w.user, data, st.w.refIndex);
          st.w.user.last_sync = P.now();
          saveUser(); refreshWorld();
          closeSheet(); render();
          sheet(`<h1>✅ Carnet importé</h1><div class="card">
            <div>➕ ${out.added} visite(s) ajoutée(s)</div><div>✏️ ${out.updated} modifiée(s)</div>
            <div>🗑️ ${out.deleted} supprimée(s)</div><div>📍 ${out.zones} zone(s) ajoutée(s)</div>
            ${out.skipped.length ? `<div class="note">⚠️ ${out.skipped.length} lieu(x) inconnu(s) de l'appli, ignoré(s) : ${esc(out.skipped.slice(0, 4).join(", "))}. Mets l'appli à jour depuis le PC (tools/build_mobile.py).</div>` : ""}</div>
            <button class="btn primary block" data-act="close">Super !</button>`);
        } catch (e) { toast("⚠️ " + e.message); }
      };
      rd.readAsText(f);
    };
    inp.click();
  }
  async function exportFile() {
    const data = P.exportData(st.w.user);
    const text = JSON.stringify(data);
    // Android ne partage pas les .json : le fichier part en .txt (le PC sait le lire)
    const name = "place2be_sync_telephone.txt";
    const file = new File([text], name, { type: "text/plain" });
    let shared = false;
    try {
      if (navigator.canShare && navigator.canShare({ files: [file] })) {
        await navigator.share({ files: [file], title: "Place2BE — synchronisation" });
        shared = true;
      }
    } catch (e) {
      if (e.name === "AbortError") return;
    }
    if (!shared) {
      const a = document.createElement("a");
      a.href = URL.createObjectURL(file);
      a.download = name;
      document.body.appendChild(a); a.click(); a.remove();
      setTimeout(() => URL.revokeObjectURL(a.href), 4000);
    }
    st.w.user.pending = 0;
    st.w.user.last_export = P.now();
    saveUser(); badge();
    closeSheet();
    toast(shared ? "📤 Envoyé — sur le PC : Synchroniser maintenant" : "📤 Fichier téléchargé : dépose-le dans ton dossier d'échange");
    if (st.tab === "home") render();
  }
  function settingsSheet() {
    const cs = st.ref.countries.filter((c) => !c.de_facto).slice().sort((a, b) => a.name.localeCompare(b.name, "fr"));
    const home = st.w.user.home.countries[0] || "";
    const u = st.w.user;
    sheet(`<h1>⚙️ Réglages</h1>
      <div class="field"><label>🏠 Mon pays (compté visité en entier, sans séjour)</label><select id="hSel"><option value="">(aucun)</option>
        ${cs.map((c) => `<option ${c.name === home ? "selected" : ""}>${esc(c.name)}</option>`).join("")}</select></div>
      <div class="card small"><b>Sur ce téléphone</b><br>${u.visits.length} visite(s) · ${u.zones.length} zone(s) ajoutée(s)<br>
        Appli ${APP_VERSION} · données de référence du ${esc((st.ref.version || "").slice(0, 10))}</div>
      <button class="btn block" data-act="close">Fermer</button>
      <button class="btn block" id="wipe" style="color:var(--coral);background:none">Effacer les données de ce téléphone…</button>`,
    (el) => {
      $("#hSel", el).addEventListener("change", (e) => {
        u.home = { countries: e.target.value ? [e.target.value] : [], updated_at: P.now() };
        changed(); toast(e.target.value ? `🏠 ${e.target.value} compté à 100 %` : "🏠 Pays retiré");
        render();
      });
      $("#wipe", el).addEventListener("click", () => {
        if (!confirm("Effacer toutes les données Place2BE de ce téléphone ? (Le PC n'est pas touché ; tu pourras réimporter son fichier.)")) return;
        st.w.user = P.emptyUser();
        saveUser(); refreshWorld(); closeSheet(); render();
      });
    });
  }

  // ------------------------------------------------------------------ actions
  const ACTIONS = {
    tab: (id) => go(id),
    close: () => closeSheet(),
    sync: () => syncSheet(),
    import: () => importFile(),
    export: () => exportFile(),
    nav: (id) => {
      if (id === "root") st.nav = { level: "root" };
      else st.nav = { level: "place", id: Number(id) };
      st.q = ""; render();
    },
    cont: (id) => { st.nav = { level: "continent", continent: id }; st.q = ""; render(); },
    sel: (id) => {
      id = Number(id);
      if (st.sel.has(id)) st.sel.delete(id); else st.sel.add(id);
      const sc = $("#view").scrollTop;
      render();
      $("#view").scrollTop = sc;
    },
    clearsel: () => { st.sel.clear(); render(); },
    inject: () => injectSheet(),
    addzone: (id) => addZoneSheet(Number(id)),
    zone: (id) => zoneSheet(id),
    tripmode: (id) => { st.tripMode = id; render(); },
    open: (id) => {
      id = Number(id);
      if (st.open.has(id)) st.open.delete(id); else st.open.add(id);
      const sc = $("#view").scrollTop; render(); $("#view").scrollTop = sc;
    },
    editvisit: (id) => editVisitSheet(id),
    editstay: (id) => editStaySheet(id),
    zoom: (id) => st.mapZoom && st.mapZoom(Number(id)),
  };

  // ------------------------------------------------------------------ démarrage
  async function start() {
    try {
      const [r, f] = await Promise.all([fetch("data/ref.json"), fetch("data/flags.json").catch(() => null)]);
      st.ref = await r.json();
      if (f && f.ok) st.flags = await f.json();
    } catch (e) {
      $("#view").innerHTML = `<div class="pad empty"><div class="big">📡</div><p>Impossible de charger les données de l'appli.<br>Ouvre-la une première fois avec Internet.</p></div>`;
      return;
    }
    st.w = new P.World(st.ref, loadUser());
    st.cov = new P.Coverage(st.w);
    badge();
    render();
    if ("serviceWorker" in navigator && (location.protocol === "https:" || location.hostname === "localhost")) {
      navigator.serviceWorker.register("sw.js").catch((e) => console.warn("SW", e));
    }
  }
  window.P2BApp = { st, render, go };       // pour les tests
  start();
})();
