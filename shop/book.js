/* The Excel database. read() turns the file into lists. write() turns lists into the file, with live formulas for the analysis. */
(function (root) {
  const U = root.Underwrite || require("./underwrite.js"), V = root.Value || require("./value.js");
  const JSONS = ["calls", "sale", "history", "facts", "near", "roll", "history12", "conflicts", "case", "ask"];
  const links = (s) => String(s || "").split("\n").map((l) => l.split(" | ")).filter((x) => /^https:\/\//.test(x[1] || "")).map(([label, url]) => ({ label, url }));
  const join = (l) => (l || []).filter((x) => /^https:\/\//.test(x?.url || "")).map((x) => `${String(x.label || "Listing").replace(/[|\n]/g, " ")} | ${x.url}`).join("\n");
  const M = "$#,##0", P = "0.00%", D = "$#,##0.00";
  /** Property columns: heading, where it lives in the record, width, format. A function makes a formula and its value. */
  const COLS = [["Id", "id", 22], ["Property", "name", 38], ["City", "city", 16], ["Country", "country", 9], ["Type", "type", 24], ["Status", "status", 12], ["Price", "price", 14, M], ["Size (sq ft)", "sf", 12, "#,##0"],
    ["Net rent a year", (c) => [`SUMIF(Tenants!$A:$A,${c.id},Tenants!$D:$D)`, (x) => x.inc.rent], 15, M], ["Costs paid by tenants", (c) => [`SUMIF(Tenants!$A:$A,${c.id},Tenants!$E:$E)`, (x) => x.inc.recov], 15, M],
    ["Net income (NOI)", (c) => [`IF(${c.rent}>0,(${c.rent}+${c.recov})*(1-${c.vac}/100)*(1-${c.mgmt}/100)-${c.tax}-${c.ins}-${c.maint}-${c.util}-${c.res}*N(${c.sf}),"")`, (x) => (x.inc.rent > 0 ? x.inc.noi : "")], 15, M],
    ["Market cap rate", (c) => null, 12, P], ["Worth from income", (c) => [`IF(AND(N(${c.noi})>0,N(${c.cap})>0),${c.noi}/${c.cap},"")`, (x) => x.v.real ?? ""], 16, M],
    ["Price above worth", (c) => [`IF(AND(N(${c.worth})>0,N(${c.price})>0),${c.price}/${c.worth}-1,"")`, (x) => (x.v.real && x.p.price ? x.p.price / x.v.real - 1 : "")], 12, "0%"], ["Price per sq ft", (c) => [`IF(AND(N(${c.price})>0,N(${c.sf})>0),${c.price}/${c.sf},"")`, (x) => (x.p.price && x.p.sf ? x.p.price / x.p.sf : "")], 12, M],
    ["Debt coverage", (c) => [`IF(AND(N(${c.noi})<>0,N(${c.price})>0,${c.ltv}>0),${c.noi}/(-12*PMT(IF(${c.country}="US",${c.rate}/1200,(1+${c.rate}/200)^(1/6)-1),${c.amort}*12,${c.price}*${c.ltv}/100)),"")`, (x) => (Number.isFinite(x.a.dscr) ? x.a.dscr : "")], 12, '0.00"x"'],
    ["Latitude", "lat", 10], ["Longitude", "lon", 10], ["Exact position", "exact", 9],
    ...Object.entries({ "Loan (% of price)": "fin.ltv", "Interest rate (%)": "fin.rate", "Years to pay off": "fin.amort", "Loan term (years)": "fin.term", "Coverage wanted": "fin.target", "Property tax": "exp.tax", Insurance: "exp.ins", "Upkeep and condo fees": "exp.maint", Utilities: "exp.util", "Management (%)": "exp.mgmtPct", "Empty space (%)": "exp.vacPct", "Repair savings (per sq ft)": "exp.reserve", "Legal": "costs.legal", "Reports": "costs.reports", "Lender fee (%)": "costs.lenderPct", "US title (%)": "costs.titlePct", "Repairs at start": "costs.repairs", "Safety fund (months)": "costs.reserveMonths" }).map(([h, k]) => [h, k, 11]),
    ["Land size (sq ft)", "build.landSf", 12, "#,##0"], ["Land price per sq ft", "build.landPsf", 12, M], ["Rebuild cost per sq ft", "build.buildPsf", 12, M], ["Lost to age (%)", "build.loss", 11], ["Condition", "build.state", 11], ["Sales left out", "skip", 20], ["Values we set", "calls", 40], ["Real sale", "sale", 30], ["Changes", "history", 40], ["Serious risk", "risk", 30], ["Notes", "notes", 60], ["Links", "links", 40], ["Facts", "facts", 40], ["Nearby", "near", 40], ["Named tenants", "roll", 30], ["Past years", "history12", 30], ["Conflicts", "conflicts", 30], ["Why look at it", "case", 30], ["More to ask", "ask", 30], ["Seller's NOI", "claimNoi", 12, "#,##0"], ["Seller's cap rate (%)", "claimCap", 10], ["What upkeep covers", "expNote", 30], ["Added", "added", 11]];
  const FLAT = { Tenants: [["Property id", "id"], ["Tenant", "tenant"], ["Size (sq ft)", "sf"], ["Net rent a year", "rent"], ["Costs paid by tenant", "recov"], ["Lease ends", "end"], ["Where the rent comes from", "basis"]],
    Sales: [["Id", "id"], ["Property", "name"], ["City", "city"], ["Type", "type"], ["Price", "price"], ["Size (sq ft)", "sf"], ["Sold", "on"], ["First asked", "asked"], ["Net income when sold", "noi"], ["Review", "state"], ["Approved on", "approved"], ["Review history", "trail"], ["Replaces", "replaces"], ["Latitude", "lat"], ["Longitude", "lon"], ["Exact position", "exact"], ["Note", "note"], ["Source", "source"]],
    Rents: [["Place", "name"], ["City", "city"], ["Type", "type"], ["Size (sq ft)", "sf"], ["Rent per sq ft a year", "psf"], ["Kind of figure", "basis"], ["Review", "state"], ["Latitude", "lat"], ["Longitude", "lon"], ["Source", "source"]],
    "Cap rates": [["Market", "market"], ["Kind", "kind"], ["Class", "name"], ["Low (%)", "low"], ["High (%)", "high"], ["Source", "source"], ["Used for the map", "main"]],
    Shops: [["Name", "name"], ["Kind", "kind"], ["Number", "number"], ["Street", "street"], ["City", "city"], ["Longitude", "lon"], ["Latitude", "lat"]],
    Events: [["When", "at"], ["What happened", "title"], ["About", "source"], ["Old value", "from"], ["New value", "to"], ["Status", "state"], ["Source", "page"], ["Entered", "entered"], ["Approved", "approved"], ["Confidence before and after", "trust"], ["Properties changed", "props"], ["Benchmarks changed", "areas"]],
    Searches: [["Day", "on"], ["Place", "place"], ["What was added", "text"]] };
  const KEYS = { Tenants: "tenants", Sales: "sales", Rents: "rents", "Cap rates": "caps", Shops: "shops", Searches: "searches", Events: "events" };
  const letter = (n) => (n > 26 ? String.fromCharCode(64 + Math.floor((n - 1) / 26)) : "") + String.fromCharCode(65 + ((n - 1) % 26));
  const get = (p, path) => path.split(".").reduce((o, k) => o?.[k], p);
  const put = (p, path, v) => { const [g, k] = path.split("."); if (k) p[g] = { ...(p[g] || {}), [k]: v }; else p[g] = v; };
  const raw = (v) => (v == null || v === "" ? null : v instanceof Date ? v.toISOString().slice(0, 10) : typeof v === "object" ? raw(v.result ?? v.text ?? v.richText?.map((r) => r.text).join("") ?? null) : v);
  /** Text from the web that starts with = + - @ must stay text. ExcelJS writes strings as strings, so only the type matters. */
  const cell = (v) => (v === undefined || v === null ? null : typeof v === "boolean" ? (v ? "yes" : "no") : typeof v === "object" ? JSON.stringify(v) : v);
  const yes = (v) => (v == null ? undefined : v === "yes" || v === true);

  const parse = (t) => { try { return JSON.parse(t); } catch { return null; } };
  function read(wb) {
    const rows = (name, cols) => { const ws = wb.getWorksheet(name); if (!ws) return []; const at = {}; ws.getRow(1).eachCell((c, i) => (at[raw(c.value)] = i)); const out = [];
      ws.eachRow((r, i) => { if (i === 1) return; const o = {}; for (const [h, k] of cols) if (typeof k === "string" && at[h]) o[k] = raw(r.getCell(at[h]).value); if (Object.values(o).some((v) => v != null)) out.push(o); }); return out; };
    const d = Object.fromEntries(Object.entries(FLAT).map(([s, c]) => [KEYS[s], rows(s, c)]));
    const inputs = COLS.filter((c) => typeof c[1] === "string");
    d.properties = rows("Properties", inputs).filter((r) => r.id).map((r) => {
      const p = {}; for (const [, k] of inputs) if (r[k] != null) put(p, k, r[k]);
      p.links = links(r.links); for (const k of JSONS) if (r[k]) try { p[k] = JSON.parse(r[k]); } catch { delete p[k]; } if (r.skip) p.skip = String(r.skip).split(", "); p.exact = yes(r.exact) ?? true; for (const k of ["price", "sf"]) p[k] = r[k] ?? null; p.link = p.links[0]?.url || null;
      p.tenants = d.tenants.filter((t) => t.id === p.id).map(({ id, ...t }) => t); return p; });
    d.sales.forEach((s) => ((s.exact = yes(s.exact) ?? true), (s.state ||= "pending"), (s.trail = parse(s.trail) || []))); d.caps.forEach((c) => (c.main = c.main === "yes")); d.events.forEach((e) => ((e.props = parse(e.props) || []), (e.areas = parse(e.areas) || []), (e.trust = parse(e.trust)), (e.count = e.props.length))); delete d.tenants; return d;
  }

  function write(ExcelJS, d) {
    const wb = new ExcelJS.Workbook(); wb.calcProperties.fullCalcOnLoad = true;
    const sheet = (name, cols) => { const ws = wb.addWorksheet(name, { views: [{ state: "frozen", ySplit: 1, xSplit: name === "Properties" ? 2 : 0 }] }); const r = ws.addRow(cols.map((c) => c[0])); r.font = { name: "Arial", size: 10, bold: true }; r.alignment = { wrapText: true, vertical: "top" }; ws.autoFilter = { from: "A1", to: letter(cols.length) + "1" }; return ws; };
    const info = wb.addWorksheet("Read me"); info.getColumn(1).width = 100;
    ["Property shopping database", "Blue cells are inputs. Black cells are formulas. Change a blue cell and the analysis changes.", "Underwriting values every property three ways: similar sales, income divided by cap rate, and land plus rebuild cost. Evidence shows every fact behind each value and how much it counts.", "Net income uses our allowances: empty space, management and repair savings. Change them in each row.",
      "Every fact comes from a public listing, a report or a news story. Nobody has checked it with a broker.", "Shops: Overture Maps Foundation and OpenStreetMap contributors. The list can be out of date.", "Broker names and email addresses are not in the copy on GitHub, because that copy is public.",
      "To refresh or add a place: node data/refresh.js \"Burlington, Lakeshore Road\""].forEach((t, i) => { const r = info.addRow([t]); r.font = { name: "Arial", size: i ? 10 : 14, bold: !i }; });
    const ws = sheet("Properties", COLS), at = Object.fromEntries(COLS.map(([h, k], i) => [h, letter(i + 1)]));
    const named = { id: "Id", country: "Country", price: "Price", sf: "Size (sq ft)", rent: "Net rent a year", recov: "Costs paid by tenants", noi: "Net income (NOI)", cap: "Market cap rate", worth: "Worth from income", ltv: "Loan (% of price)", rate: "Interest rate (%)", amort: "Years to pay off", tax: "Property tax", ins: "Insurance", maint: "Upkeep and condo fees", util: "Utilities", mgmt: "Management (%)", vac: "Empty space (%)", res: "Repair savings (per sq ft)" };
    const model = V.model({ ...d, props: d.properties }), T = d.properties.map((p) => V.three(p, model));
    d.properties.forEach((q, i) => {
      const p = U.fill(q), n = i + 2, c = Object.fromEntries(Object.entries(named).map(([k, h]) => [k, "$" + at[h] + n])), x = { p, inc: U.income(p), v: { ...T[i], real: U.income(p).noi > 0 && T[i].cap && U.income(p).rent > 0 ? (U.income(p).noi / T[i].cap) * 100 : null }, a: U.assess(p) };
      const r = ws.addRow(COLS.map(([, k]) => { if (typeof k === "function") { const f = k(c); return f ? { formula: f[0], result: f[1](x) } : x.v.cap ? x.v.cap / 100 : null; } return k === "links" ? join(p.links) || null : JSONS.includes(k) ? (p[k] ? JSON.stringify(p[k]) : null) : k === "skip" ? (p.skip || []).join(", ") || null : k === "country" ? p.country || "CA" : k === "exact" ? (p.exact === false ? "no" : "yes") : cell(get(p, k)); }));
      COLS.forEach(([, k, , f], j) => { const e = r.getCell(j + 1); if (f) e.numFmt = f; e.font = { name: "Arial", size: 10, color: { argb: typeof k === "function" && k(c) ? "FF000000" : "FF0000FF" } }; });
    });
    COLS.forEach(([, , w], j) => (ws.getColumn(j + 1).width = w));
    // Underwriting: three values for each property. Evidence: every fact behind them, with its weight. All formulas read those two sheets.
    const heads = (l) => l.map((h) => [h]), W = model.w, PI = (h, i) => `Properties!$${at[h]}$${i + 2}`, small = (r) => (r.font = { name: "Arial", size: 10 }), f = (formula, v) => ({ formula, result: v ?? "" });
    const uw = sheet("Underwriting", heads(["Property", "City", "Asking price", "Size (sq ft)", "Similar sales, per sq ft", "1. Worth from sales", "Net income", "Cap rate", "2. Worth from income", "Land", "Rebuild cost after wear", "3. Worth from cost", "Combined worth", "Our value", "Price above worth", "Trust", "Income is"])), ev = sheet("Evidence", heads(["Property id", "Measure", "From", "City", "Date", "Figure", "Weight", "Weight x figure", "What it is"]));
    T.forEach((t, i) => {
      const p = d.properties[i], n = i + 2, id = PI("Id", i), put = (m, x) => { const k = ev.rowCount + 1; small(ev.addRow([p.id, m, x.name, x.city || null, x.on || null, x.v, x.used ? x.weight : 0, f(`F${k}*G${k}`, x.used ? x.v * x.weight : 0), V.WORDS[x.trust] || "published survey"])); };
      t.comps.forEach((x) => put("price", x)); [...t.capList, ...(t.prior ? [t.prior] : [])].forEach((x) => put("cap", x)); t.rents.forEach((x) => put("rent", x));
      const avg = (m) => `SUMIFS(Evidence!$H:$H,Evidence!$A:$A,${id},Evidence!$B:$B,"${m}")/SUMIFS(Evidence!$G:$G,Evidence!$A:$A,${id},Evidence!$B:$B,"${m}")`, c = (h) => PI(h, i), k = V.kind(p), real = `N(${c("Net rent a year")})>0`;
      small(uw.addRow([f(c("Property"), p.name), f(c("City"), p.city || ""), f(`IF(N(${c("Price")})>0,${c("Price")},"")`, p.price), f(`IF(N(${c("Size (sq ft)")})>0,${c("Size (sq ft)")},"")`, p.sf),
        f(`IFERROR(${avg("price")},"")`, t.compPsf), f(`IF(AND(N(E${n})>0,N(D${n})>0),E${n}*D${n},"")`, t.sales),
        f(`IF(${real},${c("Net income (NOI)")},IFERROR(${avg("rent")}*D${n}*(1-${c("Empty space (%)")}/100)*(1-${c("Management (%)")}/100)-${c("Repair savings (per sq ft)")}*D${n},""))`, t.noi),
        d.test ? d.test / 100 : f(`IFERROR(${avg("cap")}/100,"")`, t.cap ? t.cap / 100 : ""), f(`IF(AND(N(G${n})>0,N(H${n})>0),G${n}/H${n},"")`, t.income),
        t.unit ? "Unit: no land" : f(`IF(${c("Land size (sq ft)")}*${c("Land price per sq ft")}>0,${c("Land size (sq ft)")}*${c("Land price per sq ft")},"")`, t.land), f(`IF(N(D${n})>0,D${n}*IF(${c("Rebuild cost per sq ft")}>0,${c("Rebuild cost per sq ft")},${V.BUILD[k] || 0})*(1-IF(${c("Lost to age (%)")}<>"",${c("Lost to age (%)")},${V.LOSS})/100),"")`, k === "land" ? (p.sf ? 0 : "") : t.shell), f(`IF(AND(N(J${n})>0,N(K${n})>0),J${n}+K${n},"")`, t.cost),
        f(`IFERROR((N(I${n})*$T$2*IF(${real},1,0.5)+N(F${n})*$T$3+N(L${n})*$T$4)/((N(I${n})>0)*$T$2*IF(${real},1,0.5)+(N(F${n})>0)*$T$3+(N(L${n})>0)*$T$4),"")`, t.combined), t.call?.value ?? null, f(`IF(N(C${n})>0,IF(N(N${n})>0,C${n}/N${n}-1,IF(N(M${n})>0,C${n}/M${n}-1,"")),"")`, t.over), t.combined ? t.trust : null, t.guess ? "guessed from rents nearby" : t.noi ? "from the rent roll we have" : null]));
    });
    uw.getCell("S1").value = "Weights"; ["Income", "Sales", "Cost"].forEach((h, i) => { uw.getCell("S" + (i + 2)).value = h; const e = uw.getCell("T" + (i + 2)); e.value = [W.income, W.sales, W.cost][i]; e.font = { name: "Arial", size: 10, color: { argb: "FF0000FF" } }; });
    [38, 16, 14, 11, 12, 15, 13, 10, 15, 14, 14, 15, 15, 14, 11, 9, 26].forEach((w, j) => { const c = uw.getColumn(j + 1), m = [null, null, M, "#,##0", M, M, M, P, M, M, M, M, M, M, "0%"][j]; c.width = w; if (m) c.numFmt = m; }); [26, 10, 44, 16, 12, 10, 9, 12, 24].forEach((w, j) => (ev.getColumn(j + 1).width = w)); ev.getColumn(6).numFmt = "#,##0.00"; ev.getColumn(7).numFmt = "0.000"; ev.getColumn(8).numFmt = "#,##0.00";
    const ar = sheet("Areas", heads(["Area", "Kind", "For sale", "Asking, per sq ft", "Sales", "Sold, per sq ft", "Asking above sold", "Net rent per sq ft", "Yield at the asking price", "Learned cap rate", "Middle size (sq ft)", "Approved facts", "Benchmark, per sq ft", "Evidence"]));
    V.areas(model).forEach((a) => small(ar.addRow([a.name, a.kind, a.forSale, a.ask, a.sold, a.got, a.spread, a.rent, a.asks ? a.asks / 100 : null, a.bench.cap ? a.bench.cap / 100 : null, a.size, a.facts, a.bench.psf, a.bench.level]))); [34, 12, 9, 12, 8, 12, 12, 12, 12, 12, 12, 11, 12].forEach((w, j) => { const c = ar.getColumn(j + 1), m = [null, null, null, M, null, M, "0%", D, P, P, "#,##0", null, M][j]; c.width = w; if (m) c.numFmt = m; });
    const tenants = d.properties.flatMap((p) => (p.tenants || []).map((t) => ({ id: p.id, ...t })));
    for (const [name, cols] of Object.entries({ ...FLAT, ...(d.brokers ? { Brokers: [["Name", "name"], ["Role", "role"], ["Firm", "firm"], ["Email", "email"], ["Phone", "phone"], ["Areas", "areas"], ["Works on", "focus"], ["Properties", "listings"], ["Status", "status"], ["Note", "note"], ["Source", "source"], ["Seen", "on"]] } : {}) })) {
      const list = name === "Tenants" ? tenants : name === "Brokers" ? d.brokers : d[KEYS[name]] || [], s = sheet(name, name === "Sales" ? [...cols, ["Price per sq ft"]] : cols);
      list.forEach((o, i) => { const r = s.addRow(cols.map(([, k]) => (k === "main" ? (o.main ? "yes" : null) : cell(o[k])))); r.font = { name: "Arial", size: 10 }; if (name === "Sales") { const e = r.getCell(cols.length + 1); e.value = { formula: `IF(AND(N(E${i + 2})>0,N(F${i + 2})>0),E${i + 2}/F${i + 2},"")`, result: o.price && o.sf ? o.price / o.sf : "" }; e.numFmt = M; e.font = { name: "Arial", size: 10 }; } });
      cols.forEach(([h, k], j) => { const col = s.getColumn(j + 1); col.width = { name: 36, note: 60, source: 44, title: 70, page: 40, text: 60, tenant: 34, basis: 28, street: 24, place: 28, email: 30 }[k] || 14; if (["price", "rent", "recov", "asked"].includes(k)) col.numFmt = M; if (k === "psf") col.numFmt = D; });
    }
    return wb;
  }
  const api = { read, write, links };
  if (typeof module !== "undefined") module.exports = api; else root.Book = api;
})(globalThis);
