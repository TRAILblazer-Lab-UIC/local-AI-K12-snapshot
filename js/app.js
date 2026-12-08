/* K-12 Local AI Explorer — static, CSV-driven, no server-side code.
 * All display is deterministic aggregation of the pipeline's CSV outputs. */
(function () {
  "use strict";
  const $ = (s) => document.querySelector(s);
  const SEP = /;\s*/;
  const split = (v) => (v ? String(v).split(SEP).map((x) => x.trim()).filter(Boolean) : []);
  const esc = (s) => String(s ?? "").replace(/[&<>"]/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" }[c]));
  const css = (v) => getComputedStyle(document.body).getPropertyValue(v).trim();
  const SERIES = () => [1, 2, 3, 4, 5, 6, 7, 8].map((i) => css(`--s${i}`));
  const SEQ = () => [0, 1, 2, 3, 4, 5, 6, 7].map((i) => css(`--seq-${i}`));
  const LS_COLOR = () => ({ local: css("--local"), hybrid: css("--hybrid"), third_party_api: css("--thirdparty"), unclear: css("--unclear") });
  const LS_LABEL = { local: "Local", hybrid: "Hybrid", third_party_api: "Third-party API", unclear: "Unclear" };
  const FIPS = { "01": "AL", "02": "AK", "04": "AZ", "05": "AR", "06": "CA", "08": "CO", "09": "CT", "10": "DE", "11": "DC", "12": "FL", "13": "GA", "15": "HI", "16": "ID", "17": "IL", "18": "IN", "19": "IA", "20": "KS", "21": "KY", "22": "LA", "23": "ME", "24": "MD", "25": "MA", "26": "MI", "27": "MN", "28": "MS", "29": "MO", "30": "MT", "31": "NE", "32": "NV", "33": "NH", "34": "NJ", "35": "NM", "36": "NY", "37": "NC", "38": "ND", "39": "OH", "40": "OK", "41": "OR", "42": "PA", "44": "RI", "45": "SC", "46": "SD", "47": "TN", "48": "TX", "49": "UT", "50": "VT", "51": "VA", "53": "WA", "54": "WV", "55": "WI", "56": "WY" };

  const S = { manifest: null, wave: null, data: {}, filtered: [], search: null, view: "overview",
    f: { q: "", local: "", state: "", func: "", use: "", user: "", level: "", mot: "", cata: "", act: "", etype: "", ev: "" }, opts: {} };

  // ------------------------------------------------------------------ data loading
  // fetch (not Papa's XHR download) so the optional passphrase gate (js/gate.js, public build) can decrypt
  const csv = (url) => fetch(url).then((r) => (r.ok ? r.text() : ""))
    .then((t) => (t ? Papa.parse(t, { header: true, skipEmptyLines: true }).data : [])).catch(() => []);
  const json = (url) => fetch(url).then((r) => (r.ok ? r.json() : null)).catch(() => null);

  async function loadWave(key) {
    const base = `data/${key}/`;
    const [sources, cases, cats, sups, edges, sat, hier, meta, events] = await Promise.all([
      csv(base + "sources.csv"), csv(base + "cases.csv"), csv(base + "categories.csv"), csv(base + "supercategories.csv"),
      csv(base + "edge_memos.csv"), csv(base + "saturation.csv"), json(base + "hierarchy.json"), json(base + "wave.json"), csv(base + "events.csv")]);
    sources.forEach((d) => {
      d._states = split(d.states); d._tech = split(d.technologies); d._purposes = split(d.purposes);
      d._func = split(d.function_categories); d._use = split(d.usecase_categories); d._user = split(d.user_categories);
      d._funcS = split(d.function_supercategories); d._useS = split(d.usecase_supercategories); d._userS = split(d.user_supercategories);
      d._levels = split(d.entity_levels); d._ttypes = split(d.technology_types).map((x) => x.split("=").pop());
      d._locales = split(d.locales); d._month = (d.pub_date || "").slice(0, 7);
      d._orgs = split(d.organizations);
      d._mot = split(d.motivation_categories); d._cata = split(d.catalyst_categories); d._act = split(d.actor_categories);
      d._motS = split(d.motivation_supercategories); d._cataS = split(d.catalyst_supercategories); d._actS = split(d.actor_supercategories);
      d._etypes = split(d.catalyst_event_types).map((x) => x.replace(/_/g, " ")); d._ev = d.cluster_id || "";
    });
    S.data = { sources, cases, cats, sups, edges, sat, hier, meta, base, events: events || [] };
    S.search = new MiniSearch({ fields: ["title", "organizations", "technologies", "use_summary", "states", "codes"],
      storeFields: ["source_id"], idField: "source_id", searchOptions: { prefix: true, fuzzy: 0.15,
        boost: { title: 2, organizations: 2, technologies: 2 } } });
    S.search.addAll(sources.map((d) => ({ ...d, codes: [d.function_codes, d.usecase_codes, d.user_codes, d.motivation_codes, d.catalyst_codes, d.actor_codes, d.catalyst_event_descriptions].join(" ") })));
    fillFilters();
    $("#footMeta").textContent = meta ? `Wave ${meta.wave} · window ${meta.window[0]} → ${meta.window[1]} · built ${meta.built}` : "";
    apply();
  }

  const FSEL = { local: "#fLocal", state: "#fState", func: "#fFunc", use: "#fUse", user: "#fUser", level: "#fLevel", mot: "#fMot", etype: "#fCata" };
  function fillFilters() {
    const src = S.data.sources;
    const opt = (sel, vals, label = (x) => x) => {
      const el = $(sel); const first = el.options[0].outerHTML;
      el.innerHTML = first + vals.map((v) => `<option value="${esc(v)}">${esc(label(v))}</option>`).join("");
    };
    const uniq = (fn) => [...new Set(src.flatMap(fn))].filter(Boolean).sort();
    opt("#fLocal", uniq((d) => [d.local_status]), (v) => LS_LABEL[v] || v);
    opt("#fState", uniq((d) => d._states));
    opt("#fFunc", uniq((d) => d._func)); opt("#fUse", uniq((d) => d._use)); opt("#fUser", uniq((d) => d._user));
    opt("#fLevel", uniq((d) => d._levels)); opt("#fMot", uniq((d) => d._mot)); opt("#fCata", uniq((d) => d._etypes));
    for (const [k, sel] of Object.entries(FSEL)) $(sel).value = S.f[k] || "";
    $("#q").value = S.f.q;
  }

  // ------------------------------------------------------------------ filtering + URL state
  function apply() {
    const f = S.f; let ids = null;
    if (f.q.trim().length > 1) ids = new Set(S.search.search(f.q.trim()).map((r) => r.id));
    S.filtered = S.data.sources.filter((d) => (!ids || ids.has(d.source_id)) && (!f.local || d.local_status === f.local) &&
      (!f.state || d._states.includes(f.state)) && (!f.func || d._func.includes(f.func)) && (!f.use || d._use.includes(f.use)) &&
      (!f.user || d._user.includes(f.user)) && (!f.level || d._levels.includes(f.level)) &&
      (!f.mot || d._mot.includes(f.mot)) && (!f.cata || d._cata.includes(f.cata)) && (!f.act || d._act.includes(f.act)) &&
      (!f.etype || d._etypes.includes(f.etype)) && (!f.ev || d._ev === f.ev));
    $("#countBadge").textContent = `${S.filtered.length} of ${S.data.sources.length} sources`;
    writeHash(); render();
  }
  function writeHash() {
    const p = new URLSearchParams();
    Object.entries(S.f).forEach(([k, v]) => v && p.set(k, v));
    Object.entries(S.opts).forEach(([k, v]) => v && p.set("o_" + k, v));
    if (S.wave) p.set("wave", S.wave);
    const h = `#${S.view}${p.toString() ? "?" + p.toString() : ""}`;
    if (location.hash !== h) history.replaceState(null, "", h);
  }
  function readHash() {
    const [v, qs] = location.hash.slice(1).split("?");
    S.view = v || "overview";
    const p = new URLSearchParams(qs || "");
    Object.keys(S.f).forEach((k) => (S.f[k] = p.get(k) || ""));
    S.opts = {}; p.forEach((val, k) => k.startsWith("o_") && (S.opts[k.slice(2)] = val));
    return p.get("wave");
  }
  const setFilter = (k, v) => { S.f[k] = S.f[k] === v ? "" : v; fillFilters(); apply(); };

  // ------------------------------------------------------------------ helpers
  const tip = $("#tip");
  function showTip(ev, html) { tip.innerHTML = html; tip.hidden = false; const x = Math.min(ev.clientX + 14, innerWidth - 360); tip.style.left = x + "px"; tip.style.top = ev.clientY + 14 + "px"; }
  const hideTip = () => (tip.hidden = true);
  function count(rows, fn, top = 0) {
    const m = new Map(); rows.forEach((d) => new Set(fn(d)).forEach((k) => k && m.set(k, (m.get(k) || 0) + 1)));
    const arr = [...m.entries()].sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0]));
    return top ? arr.slice(0, top) : arr;
  }
  function card(title, hint, id, extra = "") { return `<div class="card">${extra}<h2>${esc(title)}</h2><p class="hint">${hint}</p><div id="${id}"></div></div>`; }
  function seg(name, options, current) {
    return `<span class="seg" data-opt="${name}">${options.map(([v, l]) => `<button data-v="${v}" class="${v === current ? "on" : ""}">${esc(l)}</button>`).join("")}</span>`;
  }
  function bindSegs(root, rerender) {
    root.querySelectorAll(".seg").forEach((s) => s.querySelectorAll("button").forEach((b) => b.addEventListener("click", () => {
      S.opts[s.dataset.opt] = b.dataset.v; writeHash(); rerender(); })));
  }
  const DIMS = {
    func: { label: "Tech function category", get: (d) => d._func }, funcS: { label: "Tech function supercategory", get: (d) => d._funcS },
    ttype: { label: "Technology type", get: (d) => d._ttypes }, tech: { label: "Technology (named)", get: (d) => d._tech },
    use: { label: "Use-case category", get: (d) => d._use }, useS: { label: "Use-case supercategory", get: (d) => d._useS },
    purpose: { label: "Purpose (extraction)", get: (d) => d._purposes }, user: { label: "User category", get: (d) => d._user },
    userS: { label: "User supercategory", get: (d) => d._userS }, level: { label: "Entity level", get: (d) => d._levels },
    local: { label: "Local status", get: (d) => [LS_LABEL[d.local_status] || d.local_status] }, locale: { label: "Locale (NCES)", get: (d) => d._locales.length ? d._locales : ["Unmatched/NA"] },
    stage: { label: "Project stage", get: (d) => [d.project_stage] }, stype: { label: "Source type", get: (d) => [d.source_type] },
    evidence: { label: "Evidence strength", get: (d) => [d.evidence_strength] }, deploy: { label: "Deployment location", get: (d) => split(d.deployment_location) },
    motive: { label: "Motive", get: (d) => split(d.motives) }, grade: { label: "Grade band", get: (d) => split(d.grade_bands) },
    state: { label: "State", get: (d) => d._states }, month: { label: "Month", get: (d) => [d._month] },
    mot: { label: "Motivation category", get: (d) => d._mot }, motS: { label: "Motivation supercategory", get: (d) => d._motS },
    cata: { label: "Catalyst category", get: (d) => d._cata }, cataS: { label: "Catalyst supercategory", get: (d) => d._cataS },
    act: { label: "Involved-actor category", get: (d) => d._act }, actS: { label: "Involved-actor supercategory", get: (d) => d._actS },
    etype: { label: "Triggering event type", get: (d) => d._etypes.length ? d._etypes : ["none stated"] },
    ev: { label: "Coverage cluster", get: (d) => [d._ev] },
  };
  const dimSelect = (name, cur, keys) => `<label>${name.replace(/^./, (c) => c.toUpperCase())} <select data-dim="${name}">${keys.map((k) => `<option value="${k}" ${k === cur ? "selected" : ""}>${DIMS[k].label}</option>`).join("")}</select></label>`;
  function bindDimSelects(root, rerender) { root.querySelectorAll("select[data-dim]").forEach((s) => s.addEventListener("change", () => { S.opts[s.dataset.dim] = s.value; writeHash(); rerender(); })); }

  // horizontal bar chart (thin bars, rounded data end, direct value labels on top N)
  function hbar(el, data, { color = css("--s1"), onClick, max = 15, fmt = (v) => v } = {}) {
    data = data.slice(0, max); el.innerHTML = "";
    if (!data.length) { el.innerHTML = `<div class="empty">No data for current filters</div>`; return; }
    const W = el.clientWidth || 500, lw = Math.min(220, W * 0.42), rh = 24, H = data.length * rh + 8;
    const x = d3.scaleLinear().domain([0, d3.max(data, (d) => d[1])]).range([0, W - lw - 46]);
    const svg = d3.select(el).append("svg").attr("width", W).attr("height", H).attr("role", "img");
    const g = svg.selectAll("g").data(data).join("g").attr("transform", (d, i) => `translate(0,${i * rh + 4})`)
      .style("cursor", onClick ? "pointer" : "default")
      .on("mousemove", (ev, d) => showTip(ev, `${esc(d[0])}<br><b>${fmt(d[1])}</b> sources`)).on("mouseleave", hideTip)
      .on("click", (ev, d) => onClick && onClick(d[0]));
    g.append("rect").attr("class", "bar-bg").attr("x", lw).attr("y", 0).attr("height", rh - 6).attr("width", W - lw - 46).attr("rx", 4).attr("opacity", 0.5);
    g.append("text").attr("class", "lbl").attr("x", lw - 8).attr("y", rh / 2).attr("text-anchor", "end").text((d) => d[0])
      .each(function (d) { // shorten by measured width so labels never run past the left edge (full text in tooltip)
        let s = d[0]; while (s.length > 4 && this.getComputedTextLength() > lw - 12) { s = s.slice(0, -1); this.textContent = s.trimEnd() + "…"; }
      });
    g.append("rect").attr("x", lw).attr("y", 3).attr("height", rh - 12).attr("rx", 4).attr("width", (d) => Math.max(2, x(d[1]))).attr("fill", typeof color === "function" ? (d) => color(d[0]) : color);
    g.append("text").attr("x", (d) => lw + x(d[1]) + 6).attr("y", rh / 2).text((d) => fmt(d[1]));
  }

  // ------------------------------------------------------------------ views
  const VIEWS = {};

  VIEWS.overview = (el) => {
    const r = S.filtered, n = r.length;
    const local = r.filter((d) => d.local_status === "local").length;
    const states = new Set(r.flatMap((d) => d._states.filter((s) => s.length === 2))).size;
    const tech = new Set(r.flatMap((d) => d._tech.map((t) => t.toLowerCase()))).size;
    const orgs = new Set(r.flatMap((d) => d._orgs.map((t) => t.toLowerCase()))).size;
    el.innerHTML = `<div class="grid g4">
      ${[["Sources", n], ["Verified local", n ? `${local} (${Math.round((100 * local) / n)}%)` : 0], ["States represented", states],
        ["Distinct technologies", tech], ["Organizations named", orgs]].map(([l, v]) => `<div class="card kpi"><div class="v">${v}</div><div class="l">${l}</div></div>`).join("")}
      </div><div class="grid g2" style="margin-top:16px">
      ${card("Local status (independently verified)", "Click a bar to filter. Local = runs entirely on user-controlled computing.", "ovLocal")}
      ${card("Most-named technologies", "Exact names as written in sources; click to search.", "ovTech")}
      ${card("Tech function categories (Phase 3)", "What the local AI did. Click to filter.", "ovFunc")}
      ${card("Use-case categories (Phase 3)", "For what purpose. Click to filter.", "ovUse")}
      ${card("Who used it", "User categories (Phase 3). Click to filter.", "ovUser")}
      ${card("Entity level", "Level of the organization using the AI.", "ovLevel")}
      </div>`;
    const lsC = LS_COLOR();
    hbar($("#ovLocal"), count(r, (d) => [d.local_status]).map(([k, v]) => [LS_LABEL[k] || k, v]),
      { color: (k) => lsC[Object.keys(LS_LABEL).find((x) => LS_LABEL[x] === k)] || css("--unclear"),
        onClick: (k) => setFilter("local", Object.keys(LS_LABEL).find((x) => LS_LABEL[x] === k) || k) });
    hbar($("#ovTech"), count(r, (d) => d._tech), { color: css("--s1"), onClick: (k) => { S.f.q = k; fillFilters(); apply(); } });
    hbar($("#ovFunc"), count(r, (d) => d._func), { color: css("--s1"), onClick: (k) => setFilter("func", k) });
    hbar($("#ovUse"), count(r, (d) => d._use), { color: css("--s2"), onClick: (k) => setFilter("use", k) });
    hbar($("#ovUser"), count(r, (d) => d._user), { color: css("--s3"), onClick: (k) => setFilter("user", k) });
    hbar($("#ovLevel"), count(r, (d) => d._levels), { color: css("--s7"), onClick: (k) => setFilter("level", k) });
  };

  VIEWS.matrix = (el) => {
    const rows = S.opts.rows || "func", cols = S.opts.cols || "use", norm = S.opts.norm || "count";
    el.innerHTML = `<div class="card"><h2>Technology × Use case</h2>
      <p class="hint">Primary view: which kinds of local AI are used for which purposes. Cell = number of sources coded with both. Click a cell to filter the data table.</p>
      <div class="controls">${dimSelect("rows", rows, ["func", "funcS", "ttype", "tech", "local", "deploy"])}
      ${dimSelect("cols", cols, ["use", "useS", "purpose", "user", "userS", "level", "locale"])}
      ${seg("norm", [["count", "Counts"], ["row", "Row %"]], norm)}</div><div id="mx"></div><div id="mxLegend" class="legend"></div></div>`;
    bindSegs(el, () => VIEWS.matrix(el)); bindDimSelects(el, () => VIEWS.matrix(el));
    const R = DIMS[rows].get, C = DIMS[cols].get, r = S.filtered;
    const rk = count(r, R, 25).map((d) => d[0]), ck = count(r, C, 18).map((d) => d[0]);
    const m = new Map(); r.forEach((d) => { const cs = new Set(C(d)); new Set(R(d)).forEach((a) => cs.forEach((b) => m.set(a + "|" + b, (m.get(a + "|" + b) || 0) + 1))); });
    const rowTot = new Map(rk.map((a) => [a, r.filter((d) => R(d).includes(a)).length]));
    const val = (a, b) => { const v = m.get(a + "|" + b) || 0; return norm === "row" ? (rowTot.get(a) ? v / rowTot.get(a) : 0) : v; };
    const box = $("#mx"); if (!rk.length || !ck.length) { box.innerHTML = `<div class="empty">No coded data for current filters</div>`; return; }
    const lw = 210, top = 130, cw = Math.max(30, Math.min(56, ((box.clientWidth || 900) - lw) / ck.length)), ch = 26;
    const W = lw + ck.length * cw + 10, H = top + rk.length * ch + 10;
    const vmax = d3.max(rk.flatMap((a) => ck.map((b) => val(a, b)))) || 1;
    const seq = SEQ(); const col = d3.scaleQuantize().domain([0, vmax]).range(seq.slice(1));
    const svg = d3.select(box).append("svg").attr("width", W).attr("height", H);
    svg.selectAll("text.c").data(ck).join("text").attr("class", "lbl").attr("transform", (d, i) => `translate(${lw + i * cw + cw / 2},${top - 8}) rotate(-45)`).text((d) => (d.length > 26 ? d.slice(0, 25) + "…" : d));
    svg.selectAll("text.r").data(rk).join("text").attr("class", "lbl").attr("x", lw - 8).attr("y", (d, i) => top + i * ch + ch / 2 + 4).attr("text-anchor", "end").text((d) => (d.length > 30 ? d.slice(0, 29) + "…" : d));
    const cells = rk.flatMap((a, i) => ck.map((b, j) => ({ a, b, i, j, v: val(a, b), n: m.get(a + "|" + b) || 0 })));
    svg.selectAll("rect.cell").data(cells).join("rect").attr("x", (d) => lw + d.j * cw + 1).attr("y", (d) => top + d.i * ch + 1)
      .attr("width", cw - 2).attr("height", ch - 2).attr("rx", 3).attr("fill", (d) => (d.n ? col(d.v) : seq[0]))
      .style("cursor", (d) => (d.n ? "pointer" : "default"))
      .on("mousemove", (ev, d) => showTip(ev, `<b>${esc(d.a)}</b> × <b>${esc(d.b)}</b><br>${d.n} sources${norm === "row" ? ` (${Math.round(d.v * 100)}% of row)` : ""}`))
      .on("mouseleave", hideTip)
      .on("click", (ev, d) => { if (!d.n) return; const ids = new Set(r.filter((x) => R(x).includes(d.a) && C(x).includes(d.b)).map((x) => x.source_id)); S.tableIds = { ids, label: `${d.a} × ${d.b}` }; location.hash = "#table"; });
    svg.selectAll("text.v").data(cells.filter((d) => d.n)).join("text").attr("x", (d) => lw + d.j * cw + cw / 2).attr("y", (d) => top + d.i * ch + ch / 2 + 4)
      .attr("text-anchor", "middle").style("pointer-events", "none").style("fill", (d) => (col(d.v) === seq[seq.length - 1] || col(d.v) === seq[seq.length - 2] || col(d.v) === seq[seq.length - 3] ? "#fff" : css("--text-primary")))
      .text((d) => (norm === "row" ? Math.round(d.v * 100) : d.n));
    $("#mxLegend").innerHTML = `Shading: ${norm === "row" ? "share of row" : "source count"} (light → dark). Rows: top ${rk.length}; columns: top ${ck.length}.`;
  };

  VIEWS.flow = (el) => {
    const a = S.opts.fa || "funcS", b = S.opts.fb || "useS", c = S.opts.fc || "userS";
    el.innerHTML = `<div class="card"><h2>Flow: what the technology did → why → who</h2><p class="hint">Sankey of co-coded sources (a source with several codes contributes to several links). Hover links for counts.</p>
      <div class="controls">${dimSelect("fa", a, ["funcS", "func", "ttype", "local", "etype", "cataS", "motS"])}${dimSelect("fb", b, ["useS", "use", "purpose", "motS", "mot"])}${dimSelect("fc", c, ["userS", "user", "level", "locale", "actS", "act"])}</div><div id="sk"></div></div>`;
    bindDimSelects(el, () => VIEWS.flow(el));
    const r = S.filtered, A = DIMS[a].get, B = DIMS[b].get, C = DIMS[c].get;
    const topA = new Set(count(r, A, 10).map((d) => d[0])), topB = new Set(count(r, B, 10).map((d) => d[0])), topC = new Set(count(r, C, 8).map((d) => d[0]));
    const links = new Map(), add = (s, t) => links.set(s + "\u0000" + t, (links.get(s + "\u0000" + t) || 0) + 1);
    r.forEach((d) => { const as = A(d).filter((x) => topA.has(x)), bs = B(d).filter((x) => topB.has(x)), cs = C(d).filter((x) => topC.has(x));
      as.forEach((x) => bs.forEach((y) => add("A:" + x, "B:" + y))); bs.forEach((y) => cs.forEach((z) => add("B:" + y, "C:" + z))); });
    const box = $("#sk"); if (!links.size) { box.innerHTML = `<div class="empty">Not enough coded data for a flow diagram</div>`; return; }
    const names = [...new Set([...links.keys()].flatMap((k) => k.split("\u0000")))];
    const W = box.clientWidth || 1000, H = Math.max(420, names.length * 22);
    const sk = d3.sankey().nodeId((d) => d.name).nodeWidth(12).nodePadding(10).extent([[150, 10], [W - 150, H - 10]]);
    const graph = sk({ nodes: names.map((name) => ({ name })), links: [...links.entries()].map(([k, v]) => { const [s, t] = k.split("\u0000"); return { source: s, target: t, value: v }; }) });
    const ser = SERIES(), colOf = (n) => (n.startsWith("A:") ? ser[0] : n.startsWith("B:") ? ser[1] : ser[2]);
    const svg = d3.select(box).append("svg").attr("width", W).attr("height", H);
    svg.append("g").attr("fill", "none").selectAll("path").data(graph.links).join("path").attr("d", d3.sankeyLinkHorizontal())
      .attr("stroke", (d) => colOf(d.source.name)).attr("stroke-opacity", 0.28).attr("stroke-width", (d) => Math.max(1, d.width))
      .on("mousemove", (ev, d) => showTip(ev, `${esc(d.source.name.slice(2))} → ${esc(d.target.name.slice(2))}<br><b>${d.value}</b>`)).on("mouseleave", hideTip);
    const nd = svg.append("g").selectAll("g").data(graph.nodes).join("g");
    nd.append("rect").attr("x", (d) => d.x0).attr("y", (d) => d.y0).attr("height", (d) => Math.max(1, d.y1 - d.y0)).attr("width", (d) => d.x1 - d.x0).attr("rx", 3).attr("fill", (d) => colOf(d.name));
    nd.append("text").attr("class", "lbl").attr("x", (d) => (d.x0 < W / 2 ? d.x0 - 6 : d.x1 + 6)).attr("y", (d) => (d.y0 + d.y1) / 2 + 4)
      .attr("text-anchor", (d) => (d.x0 < W / 2 ? "end" : "start")).text((d) => d.name.slice(2));
    box.insertAdjacentHTML("beforeend", `<div class="legend"><span><i style="background:${ser[0]}"></i>${DIMS[a].label}</span><span><i style="background:${ser[1]}"></i>${DIMS[b].label}</span><span><i style="background:${ser[2]}"></i>${DIMS[c].label}</span></div>`);
  };

  VIEWS.compare = (el) => {
    const p = S.opts.p || "func", v = S.opts.v || "locale", mode = S.opts.mode || "share";
    el.innerHTML = `<div class="card"><h2>Compare a primary dimension against any variable</h2><p class="hint">Stacked bars: each bar is a value of the comparison variable; segments are the top primary categories (others folded). Hover for counts.</p>
      <div class="controls">${dimSelect("p", p, ["func", "funcS", "use", "useS", "ttype", "purpose", "user", "motS", "mot", "cataS", "cata", "etype", "actS", "act"])}${dimSelect("v", v, ["locale", "level", "stage", "local", "stype", "evidence", "deploy", "motive", "etype", "grade", "state", "month"])}
      ${seg("mode", [["share", "Share %"], ["count", "Counts"]], mode)}</div><div id="cmpLegend" class="legend"></div><div id="cmp"></div></div>`;
    bindSegs(el, () => VIEWS.compare(el)); bindDimSelects(el, () => VIEWS.compare(el));
    const r = S.filtered, P = DIMS[p].get, V = DIMS[v].get, ser = SERIES();
    const topP = count(r, P, 7).map((d) => d[0]); const keys = [...topP, "Other"];
    let vals = count(r, V, 20).map((d) => d[0]); if (v === "month") vals = vals.sort();
    const rows = vals.map((val) => { const sub = r.filter((d) => V(d).includes(val)); const o = { key: val, total: sub.length };
      keys.forEach((k) => (o[k] = 0)); sub.forEach((d) => { const ps = P(d); let hit = false; ps.forEach((x) => { if (topP.includes(x)) { o[x]++; hit = true; } }); if (!hit && ps.length) o.Other++; }); return o; });
    const box = $("#cmp"); if (!rows.length) { box.innerHTML = `<div class="empty">No data</div>`; return; }
    const color = (k) => (k === "Other" ? css("--unclear") : ser[keys.indexOf(k) % 8]);
    $("#cmpLegend").innerHTML = keys.map((k) => `<span><i style="background:${color(k)}"></i>${esc(k)}</span>`).join("");
    const W = box.clientWidth || 900, lw = 200, rh = 26, H = rows.length * rh + 30;
    const x = d3.scaleLinear().range([lw, W - 50]);
    const svg = d3.select(box).append("svg").attr("width", W).attr("height", H);
    rows.forEach((o, i) => { const tot = keys.reduce((s, k) => s + o[k], 0) || 1; x.domain([0, mode === "share" ? 1 : d3.max(rows, (q) => keys.reduce((s, k) => s + q[k], 0))]);
      let acc = 0; const g = svg.append("g").attr("transform", `translate(0,${i * rh + 4})`);
      g.append("text").attr("class", "lbl").attr("x", lw - 8).attr("y", rh / 2 + 2).attr("text-anchor", "end").text((o.key.length > 28 ? o.key.slice(0, 27) + "…" : o.key) + ` (${o.total})`);
      keys.forEach((k) => { const val = mode === "share" ? o[k] / tot : o[k]; if (!o[k]) return; const x0 = x(acc); acc += val;
        g.append("rect").attr("x", x0).attr("y", 3).attr("height", rh - 10).attr("width", Math.max(1, x(acc) - x0 - 2)).attr("rx", 3).attr("fill", color(k))
          .on("mousemove", (ev) => showTip(ev, `<b>${esc(o.key)}</b><br>${esc(k)}: <b>${o[k]}</b> (${Math.round((100 * o[k]) / tot)}%)`)).on("mouseleave", hideTip); }); });
    svg.append("g").attr("class", "axis").attr("transform", `translate(0,${rows.length * rh + 6})`).call(d3.axisBottom(x).ticks(5).tickFormat(mode === "share" ? d3.format(".0%") : d3.format("d")));
  };

  VIEWS.map = async (el) => {
    const metric = S.opts.metric || "all";
    el.innerHTML = `<div class="card"><h2>Where: sources by state</h2><p class="hint">Every state received its own exhaustive query set in Phase 1. Shading = number of sources tagged to the state. Click a state to filter.</p>
      <div class="controls">${seg("metric", [["all", "All sources"], ["local", "Verified local only"]], metric)}</div><div id="usmap"></div><div id="mapLegend" class="legend"></div></div>
      <div class="grid g2" style="margin-top:16px">${card("States ranked", "Sources tagged per state (current filters).", "stRank")}${card("National / unknown-state sources", "Sources without a single identifiable state.", "stNat")}</div>`;
    bindSegs(el, () => VIEWS.map(el));
    const r = S.filtered.filter((d) => metric === "all" || d.local_status === "local");
    const cnt = new Map(count(r, (d) => d._states.filter((s) => s.length === 2)));
    if (!S.topo) S.topo = await json("vendor/states-albers-10m.json");
    const box = $("#usmap"); const W = Math.min(box.clientWidth || 960, 975), H = W * 0.62;
    const svg = d3.select(box).append("svg").attr("viewBox", "0 0 975 610").attr("width", W).attr("height", H);
    const vmax = d3.max([...cnt.values()]) || 1, seq = SEQ(), col = d3.scaleQuantize().domain([1, Math.max(2, vmax)]).range(seq.slice(2));
    const states = topojson.feature(S.topo, S.topo.objects.states).features;
    svg.append("g").selectAll("path").data(states).join("path").attr("d", d3.geoPath())
      .attr("fill", (d) => { const c = cnt.get(FIPS[d.id]) || 0; return c ? col(c) : seq[0]; })
      .attr("stroke", css("--surface-1")).attr("stroke-width", 1).style("cursor", "pointer")
      .on("mousemove", (ev, d) => showTip(ev, `<b>${esc(d.properties.name)}</b><br>${cnt.get(FIPS[d.id]) || 0} sources`)).on("mouseleave", hideTip)
      .on("click", (ev, d) => setFilter("state", FIPS[d.id]));
    $("#mapLegend").innerHTML = `<span><i style="background:${seq[0]}"></i>0</span>` + col.range().map((c, i) => { const [a, b] = col.invertExtent(c); return `<span><i style="background:${c}"></i>${Math.ceil(a)}–${Math.floor(b)}</span>`; }).join("");
    hbar($("#stRank"), [...cnt.entries()].sort((a, b) => b[1] - a[1]), { max: 51, onClick: (k) => setFilter("state", k) });
    const nat = r.filter((d) => !d._states.some((s) => s.length === 2));
    $("#stNat").innerHTML = nat.length ? `<table class="data"><tbody>${nat.slice(0, 40).map((d) => `<tr data-id="${d.source_id}"><td>${esc(d.title)}</td></tr>`).join("")}</tbody></table>` : `<div class="empty">None</div>`;
    $("#stNat").querySelectorAll("tr").forEach((tr) => tr.addEventListener("click", () => openCase(tr.dataset.id)));
  };

  VIEWS.categories = (el) => {
    const h = S.data.hier || {}, cats = S.data.cats, edges = S.data.edges;
    const names = { function: "Technology functions — what the local AI did", usecase: "Use cases — for what purpose", user: "Users — who used it",
      motivation: "Motivations — why local / open AI", catalyst: "Catalysts — events or circumstances that triggered the activity", actor: "Involved actors — who initiated, funded or enabled it" };
    if (!Object.keys(h).length) { el.innerHTML = `<div class="card empty">Phase 3 categories not built yet.</div>`; return; }
    const inFilter = new Set(S.filtered.map((d) => d.source_id));
    const freqF = (cid) => { const c = cats.find((x) => x.category_id === cid); return c ? split(c.cases).filter((s) => inFilter.has(s)).length : 0; };
    el.innerHTML = `<div class="card"><h2>Category browser (constant comparison, rounds 1–3)</h2><p class="hint">Supercategory → category → open codes. Memos are analytic descriptions written during categorization (model-generated, revised as categories grew). Counts in parentheses respect current filters; click a category to filter.</p>
      <div class="tree">${Object.entries(h).map(([dim, sups]) => `<h3>${esc(names[dim] || dim)}</h3>` + sups.sort((a, b) => b.freq - a.freq).map((s) => `
        <details open><summary>${esc(s.name)} <span class="pill">${s.freq} sources</span></summary><div class="memo">${esc(s.memo)}</div>
        ${s.categories.sort((a, b) => b.freq - a.freq).map((c) => `<details><summary><a href="javascript:void 0" data-cat="${esc(c.name)}" data-dim="${dim}">${esc(c.name)}</a> <span class="pill">${c.freq} (${freqF(c.id)})</span></summary>
          <div class="memo">${esc(c.memo)}</div><div>${c.codes.map((x) => `<span class="pill">${esc(x)}</span>`).join("")}</div>
          ${edges.filter((e) => e.new_category === c.id || e.nearest_category === c.id).slice(0, 5).map((e) => `<div class="memo">↔ edge: <b>${esc(e.new_code)}</b> vs <b>${esc(e.nearest_name)}</b> (cos ${e.sim}): ${esc(e.memo)}</div>`).join("")}
          </details>`).join("")}</details>`).join("")).join("")}</div></div>`;
    el.querySelectorAll("a[data-cat]").forEach((a) => a.addEventListener("click", (ev) => { ev.preventDefault();
      setFilter({ function: "func", usecase: "use", user: "user", motivation: "mot", catalyst: "cata", actor: "act" }[a.dataset.dim], a.dataset.cat); }));
  };

  VIEWS.network = (el) => {
    el.innerHTML = `<div class="card"><h2>Technology co-occurrence</h2><p class="hint">Named technologies (top 40) linked when mentioned in the same source; node size = sources, link width = co-mentions (≥ 2 when many). Drag nodes; click to search.</p><div id="net"></div></div>`;
    const r = S.filtered, top = count(r, (d) => d._tech.map((t) => t.trim()), 40), keep = new Set(top.map((d) => d[0]));
    const L = new Map(); r.forEach((d) => { const ts = [...new Set(d._tech.filter((t) => keep.has(t)))].sort(); for (let i = 0; i < ts.length; i++) for (let j = i + 1; j < ts.length; j++) { const k = ts[i] + "\u0000" + ts[j]; L.set(k, (L.get(k) || 0) + 1); } });
    const minw = L.size > 120 ? 2 : 1;
    const links = [...L.entries()].filter(([, v]) => v >= minw).map(([k, v]) => { const [s, t] = k.split("\u0000"); return { source: s, target: t, value: v }; });
    const nodes = top.map(([id, n]) => ({ id, n }));
    const box = $("#net"); if (!nodes.length) { box.innerHTML = `<div class="empty">No technologies</div>`; return; }
    const W = box.clientWidth || 900, H = 620, rs = d3.scaleSqrt().domain([1, d3.max(nodes, (d) => d.n)]).range([5, 26]);
    const svg = d3.select(box).append("svg").attr("width", W).attr("height", H);
    const sim = d3.forceSimulation(nodes).force("link", d3.forceLink(links).id((d) => d.id).distance(90).strength(0.4))
      .force("charge", d3.forceManyBody().strength(-180)).force("center", d3.forceCenter(W / 2, H / 2)).force("collide", d3.forceCollide((d) => rs(d.n) + 4));
    const lk = svg.append("g").selectAll("line").data(links).join("line").attr("stroke", css("--text-secondary")).attr("stroke-opacity", 0.35).attr("stroke-width", (d) => Math.min(8, d.value));
    const nd = svg.append("g").selectAll("g").data(nodes).join("g").style("cursor", "pointer")
      .call(d3.drag().on("start", (ev, d) => { if (!ev.active) sim.alphaTarget(0.3).restart(); d.fx = d.x; d.fy = d.y; }).on("drag", (ev, d) => { d.fx = ev.x; d.fy = ev.y; }).on("end", (ev, d) => { if (!ev.active) sim.alphaTarget(0); d.fx = null; d.fy = null; }))
      .on("mousemove", (ev, d) => showTip(ev, `<b>${esc(d.id)}</b><br>${d.n} sources`)).on("mouseleave", hideTip)
      .on("click", (ev, d) => { S.f.q = d.id; fillFilters(); apply(); });
    nd.append("circle").attr("r", (d) => rs(d.n)).attr("fill", css("--s1")).attr("stroke", css("--surface-1")).attr("stroke-width", 2);
    nd.filter((d) => d.n >= 2 || nodes.length < 25).append("text").attr("class", "lbl").attr("x", (d) => rs(d.n) + 3).attr("y", 4).text((d) => d.id);
    sim.on("tick", () => { lk.attr("x1", (d) => d.source.x).attr("y1", (d) => d.source.y).attr("x2", (d) => d.target.x).attr("y2", (d) => d.target.y);
      nd.attr("transform", (d) => `translate(${Math.max(10, Math.min(W - 10, d.x))},${Math.max(10, Math.min(H - 10, d.y))})`); });
  };

  VIEWS.events = (el) => {
    const r = S.filtered, ids = new Set(r.map((d) => d.source_id)), evs = S.data.events;
    const inF = (e) => split(e.source_ids).filter((x) => ids.has(x)).length;
    const clusterCount = (fn) => { const m = new Map(); r.forEach((d) => fn(d).forEach((k) => { if (!k) return; if (!m.has(k)) m.set(k, new Set()); m.get(k).add(d._ev || d.source_id); }));
      return [...m.entries()].map(([k, v]) => [k, v.size]).sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0])); };
    const pick = (S1, C1) => (d) => (d[S1].length ? d[S1] : d[C1]);
    el.innerHTML = `<div class="grid g2">
      <div class="card"><h2>Triggering event types</h2><p class="hint">Events the sources describe as triggering or enabling the activity (typed during round-1 coding). Bars count <b>coverage clusters</b> (each real-world event once); click to filter.</p><div id="evTypes"></div></div>
      <div class="card"><h2>Catalysts</h2><p class="hint">Inductive catalyst codes after constant comparison (supercategories when available), per coverage cluster.</p><div id="evCata"></div></div>
      <div class="card"><h2>Motivations</h2><p class="hint">Stated reasons for local / open AI, per coverage cluster.</p><div id="evMot"></div></div>
      <div class="card"><h2>Involved actors</h2><p class="hint">Who initiated, funded, enabled or led the activity, per coverage cluster.</p><div id="evAct"></div></div></div>
      <div class="card" style="margin-top:16px"><h2>Coverage clusters and media events</h2><p class="hint">Sources reporting the same real-world activity are grouped deterministically (see Methods → p3_events_and_catalysts). <b>Media events</b> have ≥ 3 sources from ≥ 2 outlets. Click a row to filter to its sources.</p>
      <div style="overflow-x:auto"><table class="data"><thead><tr><th>Cluster</th><th>Label</th><th>Sources (in filter)</th><th>Outlets</th><th>Dates</th><th>Event types</th><th>Involved</th></tr></thead><tbody>
      ${evs.filter((e) => inF(e) > 0 && (+e.n_sources > 1 || S.f.ev === e.cluster_id)).sort((a, b) => +b.n_sources - +a.n_sources).map((e) => `<tr data-ev="${esc(e.cluster_id)}"><td>${esc(e.cluster_id)} ${e.media_event === "True" ? '<span class="pill">media event</span>' : ""}</td><td>${esc(e.label)}</td><td>${e.n_sources} (${inF(e)})</td><td>${e.n_outlets}</td><td>${esc(e.first_pub)} → ${esc(e.last_pub)}</td><td>${esc((e.event_types || "").replace(/_/g, " "))}</td><td>${esc(e.involved)}</td></tr>`).join("") || `<tr><td colspan="7" class="empty">No multi-source clusters in the current filter.</td></tr>`}
      </tbody></table></div><p class="hint">${evs.filter((e) => +e.n_sources === 1).length} single-source clusters not listed.</p></div>`;
    const fk = (fine, k) => (r.some((d) => d[fine].includes(k)) ? { _mot: "mot", _cata: "cata", _act: "act" }[fine] : "q");
    hbar($("#evTypes"), clusterCount((d) => d._etypes), { color: css("--s4"), onClick: (k) => setFilter("etype", k) });
    hbar($("#evCata"), clusterCount(pick("_cataS", "_cata")), { color: css("--s2"), onClick: (k) => setFilter(fk("_cata", k), k) });
    hbar($("#evMot"), clusterCount(pick("_motS", "_mot")), { color: css("--s3"), onClick: (k) => setFilter(fk("_mot", k), k) });
    hbar($("#evAct"), clusterCount(pick("_actS", "_act")), { color: css("--s5"), onClick: (k) => setFilter(fk("_act", k), k) });
    el.querySelectorAll("tr[data-ev]").forEach((tr) => tr.addEventListener("click", () => setFilter("ev", tr.dataset.ev)));
  };

  VIEWS.timeline = (el) => {
    const by = S.opts.tby || "funcS";
    el.innerHTML = `<div class="card"><h2>Timeline</h2><p class="hint">Sources per publication month, stacked by the top categories of the chosen dimension (others folded). Also shows the Phase 1 accumulation curve.</p>
      <div class="controls">${dimSelect("tby", by, ["funcS", "func", "useS", "use", "local", "ttype", "etype", "cataS", "ev"])}</div><div id="tlLegend" class="legend"></div><div id="tl"></div></div>
      <div class="card" style="margin-top:16px"><h2>Search saturation (Phase 1)</h2><p class="hint">Cumulative relevant sources against cumulative queries — flattening indicates diminishing returns.</p><div id="satc"></div></div>`;
    bindDimSelects(el, () => VIEWS.timeline(el));
    const r = S.filtered.filter((d) => /^\d{4}-\d{2}$/.test(d._month)), G = DIMS[by].get, ser = SERIES();
    const top = count(r, G, 6).map((d) => d[0]), keys = [...top, "Other"], months = [...new Set(r.map((d) => d._month))].sort();
    const color = (k) => (k === "Other" ? css("--unclear") : ser[keys.indexOf(k)]);
    $("#tlLegend").innerHTML = keys.map((k) => `<span><i style="background:${color(k)}"></i>${esc(k)}</span>`).join("");
    const data = months.map((m) => { const o = { m }; keys.forEach((k) => (o[k] = 0)); r.filter((d) => d._month === m).forEach((d) => { const g = G(d).find((x) => top.includes(x)); o[g || "Other"]++; }); return o; });
    const box = $("#tl"), W = box.clientWidth || 900, H = 300, m = { l: 40, r: 10, t: 10, b: 30 };
    if (data.length) {
      const x = d3.scaleBand().domain(months).range([m.l, W - m.r]).padding(0.25), stack = d3.stack().keys(keys)(data);
      const y = d3.scaleLinear().domain([0, d3.max(data, (o) => keys.reduce((s, k) => s + o[k], 0))]).nice().range([H - m.b, m.t]);
      const svg = d3.select(box).append("svg").attr("width", W).attr("height", H);
      svg.append("g").attr("class", "gridline").attr("transform", `translate(${m.l},0)`).call(d3.axisLeft(y).ticks(5).tickSize(-(W - m.l - m.r)).tickFormat("")).select(".domain").remove();
      svg.append("g").selectAll("g").data(stack).join("g").attr("fill", (s) => color(s.key)).selectAll("rect").data((s) => s.map((v) => ({ ...v, key: s.key }))).join("rect")
        .attr("x", (d) => x(d.data.m)).attr("width", x.bandwidth()).attr("y", (d) => y(d[1])).attr("height", (d) => Math.max(0, y(d[0]) - y(d[1]) - (d[1] > d[0] ? 2 : 0))).attr("rx", 2)
        .on("mousemove", (ev, d) => showTip(ev, `${d.data.m}<br>${esc(d.key)}: <b>${d.data[d.key]}</b>`)).on("mouseleave", hideTip);
      svg.append("g").attr("class", "axis").attr("transform", `translate(0,${H - m.b})`).call(d3.axisBottom(x));
      svg.append("g").attr("class", "axis").attr("transform", `translate(${m.l},0)`).call(d3.axisLeft(y).ticks(5));
    } else box.innerHTML = `<div class="empty">No dated sources</div>`;
    const sat = S.data.sat; const sb = $("#satc");
    if (sat.length) { let cq = 0; const pts = sat.map((d) => ({ q: (cq += +d.n_queries), c: +d.cum_relevant, tier: d.tier }));
      const W2 = sb.clientWidth || 900, H2 = 260, x = d3.scaleLinear().domain([0, cq]).range([50, W2 - 10]), y = d3.scaleLinear().domain([0, d3.max(pts, (p) => p.c) || 1]).nice().range([H2 - 30, 10]);
      const svg = d3.select(sb).append("svg").attr("width", W2).attr("height", H2);
      svg.append("path").datum(pts).attr("fill", "none").attr("stroke", css("--s1")).attr("stroke-width", 2).attr("d", d3.line().x((p) => x(p.q)).y((p) => y(p.c)));
      svg.append("g").attr("class", "axis").attr("transform", `translate(0,${H2 - 30})`).call(d3.axisBottom(x).ticks(6));
      svg.append("g").attr("class", "axis").attr("transform", "translate(50,0)").call(d3.axisLeft(y).ticks(5));
      const ov = svg.append("rect").attr("x", 50).attr("y", 0).attr("width", W2 - 60).attr("height", H2 - 30).attr("fill", "transparent");
      ov.on("mousemove", (ev) => { const qx = x.invert(d3.pointer(ev)[0]); const p = pts.find((p) => p.q >= qx) || pts[pts.length - 1]; showTip(ev, `${p.q} queries<br><b>${p.c}</b> relevant · ${p.tier}`); }).on("mouseleave", hideTip);
    } else sb.innerHTML = `<div class="empty">No saturation data</div>`;
  };

  VIEWS.table = (el) => {
    let rows = S.filtered; const sub = S.tableIds;
    if (sub) rows = rows.filter((d) => sub.ids.has(d.source_id));
    const cols = [["pub_date", "Date"], ["title", "Title"], ["states", "State"], ["organizations", "Organizations"], ["technologies", "Technologies"], ["local_status", "Local"], ["usecase_categories", "Use cases"], ["entity_levels", "Level"]];
    const sk = S.opts.sort || "pub_date", dir = S.opts.dir || "desc";
    rows = [...rows].sort((a, b) => (dir === "asc" ? 1 : -1) * String(a[sk] || "").localeCompare(String(b[sk] || "")));
    el.innerHTML = `<div class="card"><div class="controls"><h2 style="margin:0">Data table</h2>${sub ? `<span class="pill">cell: ${esc(sub.label)} <a href="javascript:void 0" id="clrSub">✕</a></span>` : ""}
      <span class="badge">${rows.length} rows</span><button id="dl">Download filtered CSV</button><a href="${S.data.base}sources.csv" download>Full sources.csv</a> · <a href="${S.data.base}cases.csv" download>cases.csv</a> · <a href="${S.data.base}categories.csv" download>categories.csv</a></div>
      <div style="overflow-x:auto"><table class="data"><thead><tr>${cols.map(([k, l]) => `<th data-k="${k}">${l}${k === sk ? (dir === "asc" ? " ▲" : " ▼") : ""}</th>`).join("")}</tr></thead>
      <tbody>${rows.slice(0, 1000).map((d) => `<tr data-id="${d.source_id}">${cols.map(([k]) => `<td>${k === "local_status" ? `<span class="pill ${d.local_status}">${esc(LS_LABEL[d.local_status] || d.local_status)}</span>` : k === "title" ? `<b>${esc(d.title)}</b><br><span class="hint">${esc(d.domain)}</span>` : esc(String(d[k] || "").slice(0, 160))}</td>`).join("")}</tr>`).join("")}</tbody></table></div></div>`;
    el.querySelectorAll("th").forEach((th) => th.addEventListener("click", () => { S.opts.dir = S.opts.sort === th.dataset.k && dir === "desc" ? "asc" : "desc"; S.opts.sort = th.dataset.k; writeHash(); VIEWS.table(el); }));
    el.querySelectorAll("tbody tr").forEach((tr) => tr.addEventListener("click", () => openCase(tr.dataset.id)));
    const c = $("#clrSub"); if (c) c.addEventListener("click", () => { S.tableIds = null; VIEWS.table(el); });
    $("#dl").addEventListener("click", () => { const blob = new Blob([Papa.unparse(rows.map(({ _states, _tech, _purposes, _func, _use, _user, _funcS, _useS, _userS, _levels, _ttypes, _locales, _month, _orgs, ...rest }) => rest))], { type: "text/csv" });
      const a = document.createElement("a"); a.href = URL.createObjectURL(blob); a.download = "k12_local_ai_filtered.csv"; a.click(); });
  };

  VIEWS.methods = async (el) => {
    const docs = (S.data.meta && S.data.meta.methods_docs) || []; const cur = S.opts.doc || docs[0];
    el.innerHTML = `<div class="card"><div class="controls">${docs.map((d) => `<button class="${d === cur ? "on" : ""}" data-doc="${d}">${d.replace(/\.md$/, "").replace(/_/g, " ")}</button>`).join("")}</div><div class="md" id="mdBody">Loading…</div></div>`;
    el.querySelectorAll("button[data-doc]").forEach((b) => b.addEventListener("click", () => { S.opts.doc = b.dataset.doc; writeHash(); VIEWS.methods(el); }));
    if (!cur) { $("#mdBody").innerHTML = `<div class="empty">No method documents</div>`; return; }
    const txt = await fetch(`${S.data.base}methods/${cur}`).then((r) => r.text()).catch(() => "Not found");
    $("#mdBody").innerHTML = marked.parse(txt.replace(/\]\(figures\//g, `](${S.data.base}methods/figures/`));
  };

  // ------------------------------------------------------------------ case detail
  function openCase(id) {
    const d = S.data.sources.find((x) => x.source_id === id); if (!d) return;
    const cs = S.data.cases.filter((c) => c.source_id === id);
    const pills = (arr, cls = "") => arr.map((x) => `<span class="pill ${cls}">${esc(x)}</span>`).join("");
    $("#modalBody").innerHTML = `<h3 id="mTitle">${esc(d.title)}</h3>
      <div class="hint">${esc(d.outlet || d.domain)} · ${esc(d.pub_date)} · ${esc(d.source_type)} · <a href="${esc(d.url)}" target="_blank" rel="noopener">original source ↗</a></div>
      <p><span class="pill ${d.local_status}">${esc(LS_LABEL[d.local_status] || d.local_status)}</span> open-source: ${esc(d.open_source)} · data to third parties: ${esc(d.data_to_third_party)} · verifier confidence: ${esc(d.verifier_confidence)}</p>
      <p>${esc(d.use_summary)}</p>
      <dl class="kv">
        <dt>States</dt><dd>${pills(d._states)}</dd>
        <dt>Organizations</dt><dd>${pills(d._orgs)}</dd>
        <dt>Entity level · roles</dt><dd>${pills(d._levels)} ${pills(split(d.actor_roles))}</dd>
        <dt>Technologies</dt><dd>${pills(d._tech)}</dd>
        <dt>Verified local tech</dt><dd>${pills(split(d.local_technologies_verified), "local")}</dd>
        <dt>Models</dt><dd>${pills(split(d.model_names))}</dd>
        <dt>Hardware / deployment</dt><dd>${esc(d.hardware_summary)} ${esc(d.deployment_summary)} ${pills(split(d.deployment_location))}</dd>
        <dt>Function categories</dt><dd>${pills(d._func)} <span class="hint">${esc(d.function_codes)}</span></dd>
        <dt>Use-case categories</dt><dd>${pills(d._use)} <span class="hint">${esc(d.usecase_codes)}</span></dd>
        <dt>User categories</dt><dd>${pills(d._user)} <span class="hint">${esc(d.user_codes)}</span></dd>
        <dt>Purposes · stage</dt><dd>${pills(d._purposes)} · ${esc(d.project_stage)}</dd>
        <dt>Motives</dt><dd>${pills(split(d.motives))}</dd>
        <dt>Motivation categories</dt><dd>${pills(d._mot)} <span class="hint">${esc(d.motivation_codes)}</span></dd>
        <dt>Triggering events</dt><dd>${pills(d._etypes)} ${esc(d.catalyst_event_descriptions)} ${pills(d._cata)}</dd>
        <dt>Involved actors</dt><dd>${pills(d._act)} <span class="hint">${esc(d.actor_codes)}</span></dd>
        <dt>Coverage cluster</dt><dd>${d._ev ? `<a href="#events?ev=${esc(d._ev)}">${esc(d._ev)}</a>` : "—"}</dd>
        <dt>Privacy laws · AI policy</dt><dd>${pills(split(d.privacy_laws_cited))} policy mentioned: ${esc(d.ai_policy_mentioned)}</dd>
        <dt>Ethics / safety</dt><dd>${esc(d.ethics_safety_measures)}</dd>
        <dt>Funding · partners</dt><dd>${esc(d.funding)} ${pills(split(d.partners))}</dd>
        <dt>Outcomes · evidence</dt><dd>${esc(d.outcomes_summary)} (${esc(d.evidence_strength)})</dd>
        <dt>Verifier rationale</dt><dd>${esc(d.verifier_rationale)}</dd>
        ${cs.length ? `<dt>NCES context</dt><dd>${cs.map((c) => `${esc(c.organization)}: ${esc(c.locale_detail || "unmatched")}${c.district_enrollment ? ` · enrollment ${esc(c.district_enrollment)}` : ""}${c.child_poverty_pct_saipe ? ` · child poverty ${esc(c.child_poverty_pct_saipe)}%` : ""}${c.per_pupil_current_exp ? ` · $${esc(c.per_pupil_current_exp)}/pupil` : ""}`).join("<br>")}</dd>` : ""}
      </dl>
      <h4>Verbatim quotes</h4>${split(d.key_quotes).map((q) => `<blockquote>${esc(q)}</blockquote>`).join("") || "<p class='hint'>none</p>"}
      <p class="hint">Source ID ${esc(d.source_id)} · archived copy: ${esc(d.local_path)}</p>`;
    $("#modal").hidden = false;
  }
  $("#modalClose").addEventListener("click", () => ($("#modal").hidden = true));
  $("#modal").addEventListener("click", (e) => { if (e.target.id === "modal") $("#modal").hidden = true; });
  document.addEventListener("keydown", (e) => { if (e.key === "Escape") $("#modal").hidden = true; });

  // ------------------------------------------------------------------ render / routing
  function render() {
    document.querySelectorAll(".tabs a").forEach((a) => a.classList.toggle("active", a.dataset.view === S.view));
    const el = $("#view"); hideTip();
    (VIEWS[S.view] || VIEWS.overview)(el);
  }
  window.addEventListener("hashchange", () => { const prev = S.view; readHash(); if (prev !== S.view && S.view !== "table") S.tableIds = null; fillFilters(); apply(); });
  let deb; $("#q").addEventListener("input", (e) => { clearTimeout(deb); deb = setTimeout(() => { S.f.q = e.target.value; apply(); }, 200); });
  for (const [k, sel] of Object.entries(FSEL))
    $(sel).addEventListener("change", (e) => { S.f[k] = e.target.value; apply(); });
  $("#clearBtn").addEventListener("click", () => { Object.keys(S.f).forEach((k) => (S.f[k] = "")); S.tableIds = null; fillFilters(); apply(); });
  $("#themeBtn").addEventListener("click", () => { const t = document.documentElement.dataset.theme === "dark" ? "light" : "dark"; document.documentElement.dataset.theme = t; localStorage.setItem("theme", t); render(); });
  let rz; window.addEventListener("resize", () => { clearTimeout(rz); rz = setTimeout(render, 250); });

  (async function init() {
    const saved = localStorage.getItem("theme"); document.documentElement.dataset.theme = saved || (matchMedia("(prefers-color-scheme: dark)").matches ? "dark" : "light");
    const wantWave = readHash();
    S.manifest = await json("data/manifest.json");
    if (!S.manifest || !S.manifest.waves.length) { $("#view").innerHTML = `<div class="card empty">No data yet. Run the pipeline and the <code>explorer</code> step.</div>`; return; }
    const ws = $("#waveSel"); ws.innerHTML = S.manifest.waves.map((w) => `<option value="${w.key}">${esc(w.label)}</option>`).join("");
    S.wave = wantWave && S.manifest.waves.some((w) => w.key === wantWave) ? wantWave : S.manifest.default;
    ws.value = S.wave; ws.addEventListener("change", () => { S.wave = ws.value; loadWave(S.wave); });
    await loadWave(S.wave);
  })();
})();
