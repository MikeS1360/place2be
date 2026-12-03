/* Place2BE mobile — logique sans interface (mêmes règles que core/stats.py, core/sync.py, core/timeline.py).
   Utilisable dans le navigateur (window.P2B) et dans Node (require) pour les tests. */
(function (root) {
  "use strict";
  const DEFAULT_SHARE = 0.25;
  const HOME_BATCH = "__home__";
  const MONTHS = ["janvier", "février", "mars", "avril", "mai", "juin", "juillet", "août", "septembre", "octobre",
    "novembre", "décembre"];
  const SEASONS = { 12: "❄️", 1: "❄️", 2: "❄️", 3: "🌸", 4: "🌸", 5: "🌸", 6: "☀️", 7: "☀️", 8: "☀️", 9: "🍂",
    10: "🍂", 11: "🍂" };

  function pad(n) { return String(n).padStart(2, "0"); }
  function now() {
    const d = new Date();
    return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}T${pad(d.getHours())}:${pad(d.getMinutes())}:${pad(d.getSeconds())}`;
  }
  function uid() {
    if (root.crypto && root.crypto.randomUUID) return root.crypto.randomUUID().replace(/-/g, "");
    let s = "";
    for (let i = 0; i < 32; i++) s += Math.floor(Math.random() * 16).toString(16);
    return s;
  }
  const pathKey = (names) => names.join("|");

  function durationLabel(d) {
    if (!d) return "";
    if (d % 7 === 0) { const w = d / 7; return `${w} semaine${w > 1 ? "s" : ""}`; }
    return `${d} jour${d > 1 ? "s" : ""}`;
  }
  function dateLabel(v) {
    if (!v.year) return "date inconnue";
    if (v.month && v.day) return `${v.day} ${MONTHS[v.month - 1]} ${v.year}`;
    if (v.month) return `${MONTHS[v.month - 1]} ${v.year}`;
    return String(v.year);
  }
  function emptyUser() {
    return { visits: [], zones: [], deleted: { visit: [], zone: [] }, home: { countries: [], updated_at: "" },
      last_sync: null };
  }

  // ------------------------------------------------------------------ monde = référence + zones de l'utilisateur
  class World {
    constructor(ref, user) {
      this.ref = ref;
      this.user = user || emptyUser();
      this.countries = new Map(ref.countries.map((c) => [c.id, c]));
      this.countryByName = new Map(ref.countries.map((c) => [c.name, c]));
      this.sr = new Map(ref.sr.map((s) => [s.key, s]));
      this.rebuild();
    }

    rebuild() {
      const P = new Map();
      for (const [id, parent, country, name, kind, area, geo, sr, sort] of this.ref.places) {
        P.set(id, { id, parent, country, name, kind, area, geo, sr, sort, source: "ref", share: null });
      }
      this.places = P;
      this.kids = new Map();
      for (const p of P.values()) if (p.parent) this.kidsOf(p.parent).push(p.id);
      this.index = new Map();
      for (const p of P.values()) this.index.set(pathKey(this.pathNames(p.id)), p.id);
      this.refIndex = new Map(this.index);
      // zones ajoutées à la main : identifiants négatifs, parents d'abord
      let next = -1;
      const zones = [...this.user.zones].sort((a, b) => a.path.length - b.path.length);
      for (const z of zones) {
        const parent = this.index.get(pathKey(z.path.slice(0, -1)));
        if (parent === undefined || this.index.has(pathKey(z.path))) continue;
        const pp = P.get(parent);
        const p = { id: next--, parent, country: pp.country, name: z.path[z.path.length - 1], kind: "zone",
          area: null, geo: null, sr: null, sort: 999, source: "user", share: z.share, zone: z };
        P.set(p.id, p);
        this.kidsOf(parent).push(p.id);
        this.index.set(pathKey(z.path), p.id);
      }
      for (const v of this.user.visits) v._pid = this.index.get(pathKey(v.path || []));
    }

    kidsOf(id) { let k = this.kids.get(id); if (!k) { k = []; this.kids.set(id, k); } return k; }
    children(id) { return (this.kids.get(id) || []).map((i) => this.places.get(i)); }
    lineage(id) {
      const out = [];
      let p = this.places.get(id);
      while (p) { out.push(p); p = p.parent ? this.places.get(p.parent) : null; }
      return out.reverse();
    }
    pathNames(id) { return this.lineage(id).map((p) => p.name); }
    pathLabel(id, sep = " › ") { return this.pathNames(id).join(sep); }
    resolve(names) { return names ? this.index.get(pathKey(names)) : undefined; }
    srOf(id) {
      for (const p of this.lineage(id).reverse()) if (p.sr) return p.sr;
      return null;
    }
    homeIds() {
      return (this.user.home.countries || []).map((n) => this.countryByName.get(n)).filter(Boolean).map((c) => c.id);
    }
    visits() { return this.user.visits.filter((v) => v._pid !== undefined); }
    countryOfVisit(v) { return this.places.get(v._pid).country; }

    suggestShare(parentId) {
      const kids = this.children(parentId);
      const customs = kids.filter((k) => k.source === "user" && k.share).map((k) => k.share);
      if (customs.length) return customs.reduce((a, b) => a + b, 0) / customs.length;
      if (kids.length) return 1 / (kids.length + 1);
      return DEFAULT_SHARE;
    }
  }

  // ------------------------------------------------------------------ couverture (core/stats.py)
  class Coverage {
    constructor(world) {
      this.w = world;
      this.visitsBy = new Map();
      for (const v of world.visits()) {
        const arr = this.visitsBy.get(v._pid) || [];
        arr.push([v.coverage == null ? 1 : v.coverage, v.batch || v.created_at]);
        this.visitsBy.set(v._pid, arr);
      }
      this.nVisitedPlaces = this.visitsBy.size;
      this.home = new Set(world.homeIds().filter((h) => world.places.has(h)));
      for (const h of this.home) {
        const arr = this.visitsBy.get(h) || [];
        arr.push([1.0, HOME_BATCH]);
        this.visitsBy.set(h, arr);
      }
      this.own = new Map([...this.visitsBy].map(([pid, vs]) => [pid, Math.max(...vs.map((x) => x[0]))]));
      this._area = new Map(); this._cov = new Map(); this._touched = new Map(); this._batches = new Map();
    }
    batches(pid) {
      if (this._batches.has(pid)) return this._batches.get(pid);
      const b = new Set((this.visitsBy.get(pid) || []).map((x) => x[1]));
      for (const c of this.w.kids.get(pid) || []) for (const x of this.batches(c)) b.add(x);
      this._batches.set(pid, b);
      return b;
    }
    superseded(pid, batch) { return (this.w.kids.get(pid) || []).some((c) => this.batches(c).has(batch)); }
    effectiveOwn(pid) {
      const vals = (this.visitsBy.get(pid) || []).filter(([, b]) => !this.superseded(pid, b)).map((x) => x[0]);
      return vals.length ? Math.max(...vals) : 0;
    }
    area(pid) {
      if (this._area.has(pid)) return this._area.get(pid);
      const p = this.w.places.get(pid);
      let a = p.area;
      if (!a) {
        const kids = (this.w.kids.get(pid) || []).filter((c) => this.w.places.get(c).source === "ref")
          .map((c) => this.area(c)).filter((x) => x);
        a = kids.length ? kids.reduce((s, x) => s + x, 0) : null;
      }
      this._area.set(pid, a);
      return a;
    }
    weights(pid) {
      const refs = (this.w.kids.get(pid) || []).filter((c) => this.w.places.get(c).source === "ref");
      const out = new Map();
      if (!refs.length) return out;
      const areas = new Map(refs.map((c) => [c, this.area(c)]));
      const known = [...areas.values()].filter((a) => a);
      if (known.length && known.length >= refs.length / 2) {
        const mean = known.reduce((s, x) => s + x, 0) / known.length;
        let tot = 0;
        for (const [c, a] of areas) { areas.set(c, a || mean); tot += a || mean; }
        for (const [c, a] of areas) out.set(c, a / tot);
        return out;
      }
      for (const c of refs) out.set(c, 1 / refs.length);
      return out;
    }
    covered(pid) {
      if (this._cov.has(pid)) return this._cov.get(pid);
      let s = 0;
      for (const [c, w] of this.weights(pid)) s += w * this.covered(c);
      for (const c of this.w.kids.get(pid) || []) {
        const p = this.w.places.get(c);
        if (p.source === "user") s += (p.share != null ? p.share : DEFAULT_SHARE) * this.covered(c);
      }
      const v = Math.min(1, Math.max(this.effectiveOwn(pid), s));
      this._cov.set(pid, v);
      return v;
    }
    touched(pid) {
      if (this._touched.has(pid)) return this._touched.get(pid);
      const v = this.own.has(pid) || (this.w.kids.get(pid) || []).some((c) => this.touched(c));
      this._touched.set(pid, v);
      return v;
    }
    pct(pid) { return Math.round(1000 * this.covered(pid)) / 10; }
    summary() {
      const cs = this.w.ref.countries;
      let nC = 0, nV = 0, tot = 0, cov = 0;
      for (const c of cs) {
        if (c.de_facto) continue;
        nC++;
        if (this.touched(c.id)) nV++;
        tot += c.area || 0;
        cov += (c.area || 0) * this.covered(c.id);
      }
      return { n_countries: nC, n_visited: nV, n_places: this.nVisitedPlaces, world_pct: tot ? 100 * cov / tot : 0 };
    }
  }

  function staysAndDays(visits, local) {
    const byBatch = new Map(), here = new Map();
    for (const v of visits) {
      const b = v.batch || v.created_at || v.uid;
      byBatch.set(b, Math.max(byBatch.get(b) || 0, v.duration_days || 0));
      if (v.days_here) here.set(b, (here.get(b) || 0) + v.days_here);
    }
    let days = 0;
    for (const [b, d] of byBatch) {
      if (local) days += here.has(b) && d ? Math.min(here.get(b), d) : (here.has(b) ? here.get(b) : d);
      else days += d;
    }
    return [byBatch.size, days];
  }

  // ------------------------------------------------------------------ séjours (core/timeline.py)
  function buildStays(world) {
    const groups = new Map();
    for (const v of world.visits()) {
      const k = v.batch || v.created_at || v.uid;
      if (!groups.has(k)) groups.set(k, []);
      groups.get(k).push(v);
    }
    const stays = [];
    for (const [key, vs] of groups) {
      vs.sort((a, b) => (a.created_at || "").localeCompare(b.created_at || ""));
      const first = vs[0];
      const countries = [], seen = new Set(), places = [], keys = new Map();
      for (const v of vs) {
        const c = world.countries.get(world.countryOfVisit(v));
        if (c && !seen.has(c.id)) { seen.add(c.id); countries.push(c); }
        const lin = world.lineage(v._pid);
        places.push(lin.slice(1).map((n) => n.name).join(" › ") || "Tout le pays");
        const k = world.srOf(v._pid);
        if (k) keys.set(k, (keys.get(k) || 0) + 1);
      }
      let sr = null, best = 0;
      for (const [k, n] of keys) if (n > best) { best = n; sr = k; }
      const S = sr ? world.sr.get(sr) : null;
      stays.push({ batch: key, year: first.year, month: first.month, day: first.day,
        duration: Math.max(0, ...vs.map((v) => v.duration_days || 0)) || null,
        note: (vs.find((v) => v.note) || {}).note || null, countries, places, visits: vs,
        sr, color: S ? S.color : "#164E74", emoji: S ? S.emoji : "🌐", sr_label: S ? S.label : "",
        season: SEASONS[first.month] || "" });
    }
    stays.sort((a, b) => ((a.year == null) - (b.year == null)) || (a.year || 0) - (b.year || 0) ||
      (a.month || 0) - (b.month || 0) || (a.day || 0) - (b.day || 0));
    return stays;
  }

  // ------------------------------------------------------------------ challenge des sous-régions (core/regions.py)
  function subregionStats(world) {
    const out = new Map(world.ref.sr.map((s) => [s.key, Object.assign({}, s, { visited_countries: new Set(),
      places: new Set(), years: [], n_visits: 0 })]));
    for (const v of world.visits()) {
      const k = world.srOf(v._pid);
      if (!k || !out.has(k)) continue;
      const s = out.get(k);
      s.n_visits++;
      s.visited_countries.add(world.countryOfVisit(v));
      s.places.add(v._pid);
      if (v.year) s.years.push(v.year);
    }
    for (const h of world.homeIds()) {
      const k = world.srOf(h);
      if (k && out.has(k)) { out.get(k).visited_countries.add(h); out.get(k).places.add(h); }
    }
    for (const s of out.values()) {
      s.visited = s.places.size > 0;
      s.first = s.years.length ? Math.min(...s.years) : null;
      s.last = s.years.length ? Math.max(...s.years) : null;
      s.n_visited_countries = s.visited_countries.size;
      s.pct = s.n_countries ? 100 * Math.min(s.n_visited_countries, s.n_countries) / s.n_countries
        : (s.visited ? 100 : 0);
    }
    return out;
  }
  function niveau(ref, n) {
    let t = ref.niveaux[0][1];
    for (const [seuil, nom] of ref.niveaux) if (n >= seuil) t = nom;
    return t;
  }

  // ------------------------------------------------------------------ synchronisation (core/sync.py)
  function exportData(user) {
    const visits = user.visits.map((v) => {
      const o = Object.assign({}, v);
      delete o._pid;
      return o;
    });
    return { app: "Place2BE", format: 1, device: "phone", exported_at: now(),
      zones: [...user.zones].sort((a, b) => a.path.length - b.path.length), visits,
      home: user.home, deleted: user.deleted };
  }

  /* Fusionne un fichier venu du PC dans les données du téléphone. refIndex : Map des chemins officiels connus. */
  function merge(user, data, refIndex) {
    if (!data || data.app !== "Place2BE") throw new Error("Ce fichier n'est pas un fichier de synchronisation Place2BE.");
    if ((data.format || 0) > 1) throw new Error("Ce fichier vient d'une version plus récente de Place2BE.");
    const out = { added: 0, updated: 0, deleted: 0, zones: 0, skipped: [] };
    const tomb = data.deleted || {};
    const tv = new Map((user.deleted.visit || []).map(([k, at]) => [k, at]));
    const tz = new Map((user.deleted.zone || []).map(([k, at]) => [k, at]));
    for (const [k, at] of tomb.visit || []) if (!tv.has(k)) tv.set(k, at);
    for (const [k, at] of tomb.zone || []) if (!tz.has(k)) tz.set(k, at);
    const zoneAt = new Map(tomb.zone || []);
    // 1. suppressions
    const before = user.visits.length;
    user.visits = user.visits.filter((v) => !tv.has(v.uid));
    out.deleted += before - user.visits.length;
    for (const z of [...user.zones]) {
      const key = pathKey(z.path);
      if (zoneAt.has(key) && (z.updated_at || "") <= zoneAt.get(key)) {
        const pre = key + "|";
        user.zones = user.zones.filter((x) => { const k = pathKey(x.path); return k !== key && !k.startsWith(pre); });
        const n = user.visits.length;
        user.visits = user.visits.filter((v) => { const k = pathKey(v.path || []); return k !== key && !k.startsWith(pre); });
        out.deleted += n - user.visits.length;
      }
    }
    // 2. zones
    const zkeys = () => new Map(user.zones.map((z) => [pathKey(z.path), z]));
    const known = (names) => refIndex.has(pathKey(names)) || zkeys().has(pathKey(names));
    for (const z of [...(data.zones || [])].sort((a, b) => a.path.length - b.path.length)) {
      const key = pathKey(z.path);
      if (tz.has(key) && !((z.updated_at || "") > tz.get(key))) continue;
      const mine = zkeys().get(key);
      if (mine) {
        if ((z.updated_at || "") > (mine.updated_at || "")) { mine.share = z.share; mine.updated_at = z.updated_at; }
        continue;
      }
      if (refIndex.has(key)) continue;
      if (!known(z.path.slice(0, -1))) { out.skipped.push(z.path.join(" › ")); continue; }
      user.zones.push({ path: z.path, share: z.share, updated_at: z.updated_at || now() });
      tz.delete(key);
      out.zones++;
    }
    // 3. visites
    const byUid = new Map(user.visits.map((v) => [v.uid, v]));
    for (const v of data.visits || []) {
      if (!v.uid || tv.has(v.uid)) continue;
      if (!known(v.path || [])) { out.skipped.push((v.path || ["?"]).join(" › ")); continue; }
      const mine = byUid.get(v.uid);
      const clean = Object.assign({}, v);
      delete clean._pid;
      if (mine) {
        if ((v.updated_at || "") > (mine.updated_at || "")) { Object.assign(mine, clean); out.updated++; }
        continue;
      }
      user.visits.push(clean);
      byUid.set(v.uid, clean);
      out.added++;
    }
    // 4. pays de résidence
    const home = data.home || {};
    if ((home.updated_at || "") > (user.home.updated_at || "")) {
      user.home = { countries: home.countries || [], updated_at: home.updated_at };
    }
    user.deleted = { visit: [...tv], zone: [...tz] };
    return out;
  }

  const api = { DEFAULT_SHARE, MONTHS, SEASONS, now, uid, pathKey, durationLabel, dateLabel, emptyUser, World,
    Coverage, staysAndDays, buildStays, subregionStats, niveau, exportData, merge };
  if (typeof module !== "undefined" && module.exports) module.exports = api;
  else root.P2B = api;
})(typeof globalThis !== "undefined" ? globalThis : this);
