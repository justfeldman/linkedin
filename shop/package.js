/* The investment package. It turns one property into one set of checked figures.
   The PowerPoint, the PDF and the audit report all read this object. None of them calculates anything.
   No page code here, so tests can run it. */
(function (root) {
  const U = root.Underwrite || require("./underwrite.js"), V = root.Value || require("./value.js"), E = root.Engine || require("./engine.js");
  /** Where a figure comes from. */
  const CLASS = { verified: "Verified", broker: "Broker-reported", estimate: "Independently estimated", assumed: "Analyst assumption", calc: "Calculated", none: "Not available" };
  const BASIS = { lease: "verified", statement: "broker", listing: "broker", guess: "estimate" };
  const n = (v) => (Number.isFinite(+v) ? +v : 0), has = (v) => v !== null && v !== undefined && v !== "" && Number.isFinite(+v);
  const whole = (v) => Math.abs(Math.round(v)).toLocaleString("en-US");
  const SHOW = {
    usd: (v) => (Math.round(v) < 0 ? "-$" : "$") + whole(v),
    psf: (v) => "$" + v.toFixed(2), pct: (v) => (v * 100).toFixed(2).replace(/\.00$/, "") + "%", x: (v) => (Math.floor(v * 100 + 1e-9) / 100).toFixed(2) + "x",
    sf: (v) => whole(v) + " sq ft", years: (v) => (Math.round(v * 10) / 10).toString() + (v === 1 ? " year" : " years"), num: (v) => whole(v), text: (v) => String(v),
  };
  /** The one way a figure is written, in every document. */
  const show = (f) => (!f || f.v === null || f.v === undefined || f.v === "" ? "Not available" : SHOW[f.unit](f.v));
  const date = (s) => (/^\d{4}-\d\d-\d\d$/.test(s || "") ? new Date(s + "T00:00Z").toLocaleDateString("en-US", { month: "short", day: "numeric", year: "numeric", timeZone: "UTC" }) : "Not available");
  /** A short code for a set of figures, so two files can be matched to each other. */
  function stamp(o) { let h = 2166136261; for (const c of JSON.stringify(o)) { h ^= c.charCodeAt(0); h = Math.imul(h, 16777619); } return (h >>> 0).toString(16).padStart(8, "0"); }

  function build(raw, { model, rules, cut = 0.05, today, sellers = [] }) {
    const now = new Date(today + "T00:00"), p = U.fill(raw), us = p.country === "US", R = E.rules(rules), a = U.assess(raw, now), s = E.step(raw, rules, cut, today), inc = a.inc, t = model ? V.three(raw, model) : null;
    const rents = p.tenants.filter((x) => n(x.rent)), basis = rents.length ? ["guess", "listing", "statement", "lease"].find((b) => rents.some((x) => (x.basis || "guess") === b)) : null, rentCls = basis ? BASIS[basis] : "none";
    const lump = rents.some((x) => /^all /i.test(x.tenant || "")), listing = (p.links || [])[0]?.label || "the listing", F = {};
    const put = (key, label, v, unit, cls, from, formula, needs) => (F[key] = { key, label, v: has(v) || (unit === "text" && v) ? (unit === "text" ? v : +v) : null, unit, cls: has(v) || (unit === "text" && v) ? cls : "none", from, ...(formula ? { formula } : {}), ...(needs ? { needs } : {}) });
    const calc = (key, label, v, unit, formula, needs) => put(key, label, v, unit, "calc", "Central calculation", formula, needs);
    const assume = (key, label, v, unit, from = "Our starting value. Not a quote.") => put(key, label, v, unit, "assumed", from);
    const costCls = (k) => (n(raw.exp?.[k]) ? "broker" : "none"), costV = (k) => (n(raw.exp?.[k]) ? n(raw.exp[k]) : null);

    put("price", "Asking price", a.hasPrice ? p.price : null, "usd", "broker", "Asked in " + listing);
    put("sf", "Building size", p.sf, "sf", "broker", "Stated in " + listing);
    put("rent", "Income in the listing or rent roll", inc.rent || null, "usd", rentCls, { lease: "Signed leases", statement: "Seller's rent roll", listing: "Claimed in the listing. No lease seen.", guess: "Our guess" }[basis] || "No rent published");
    put("recov", "Costs paid back by tenants", inc.rent ? inc.recov : null, "usd", inc.recov ? rentCls : "assumed", inc.recov ? "Same source as the rent" : "None stated, so none counted");
    put("tax", "Property tax", costV("tax"), "usd", costCls("tax"), "Listing"); put("ins", "Insurance", costV("ins"), "usd", costCls("ins"), "Listing"); put("maint", raw.expNote ? "Tax, insurance and upkeep" : "Upkeep and condo fees", costV("maint"), "usd", raw.expNote && costV("maint") ? "calc" : costCls("maint"), raw.expNote || "Listing"); put("util", "Utilities", costV("util"), "usd", costCls("util"), "Listing");
    assume("vacPct", "Allowance for empty space", p.exp.vacPct / 100, "pct"); has(raw.exp?.mgmtPct) ? put("mgmtPct", "Management fee", p.exp.mgmtPct / 100, "pct", "broker", "Stated in " + listing) : assume("mgmtPct", "Management fee", p.exp.mgmtPct / 100, "pct"); assume("reservePsf", "Repair savings for each sq ft", p.exp.reserve, "psf");
    assume("ltvPct", "Loan as a share of the price", p.fin.ltv / 100, "pct"); assume("ratePct", "Interest rate", p.fin.rate / 100, "pct"); assume("amort", "Years to pay the loan off", p.fin.amort, "years"); assume("term", "Loan term", p.fin.term, "years"); assume("target", "Debt coverage a lender wants", p.fin.target, "x"); assume("cutPct", "Cut to advertised income until leases prove it", s.real ? 0 : cut, "pct", s.real ? "Not needed. The rent is proven." : "Our starting value, until checked properties teach us a better one");
    const R1 = a.hasRent, sellerNoi = has(raw.claimNoi) ? +raw.claimNoi : inc.gross - n(p.exp.tax) - n(p.exp.ins) - n(p.exp.maint) - n(p.exp.util);
    calc("gross", "Income before allowances", R1 ? inc.gross : null, "usd", "rent + costs paid back", ["rent", "recov"]);
    calc("vacancy", "Allowance for empty space", R1 ? -inc.vacancy : null, "usd", "- income x allowance", ["gross", "vacPct"]);
    calc("mgmt", "Management", R1 ? -inc.mgmt : null, "usd", "- (income - allowance) x fee", ["gross", "vacancy", "mgmtPct"]);
    calc("reserve", "Repair savings", R1 && p.sf ? -n(p.exp.reserve) * p.sf : null, "usd", "- size x savings for each sq ft", ["sf", "reservePsf"]);
    calc("egi", "Effective gross income", R1 ? inc.collected : null, "usd", "income - allowance for empty space", ["gross", "vacancy"]);
    calc("expenses", "Owner's costs and savings", R1 ? inc.expenses : null, "usd", "management + repair savings + tax + insurance + upkeep + utilities", ["mgmt", "reserve", "tax", "ins", "maint", "util"]);
    calc("noi", "Net operating income (NOI), our figure", R1 ? inc.noi : null, "usd", "income - empty space - management - repair savings - owner's costs", ["gross", "vacancy", "mgmt", "reserve", "tax", "ins", "maint", "util"]);
    calc("cap", "Cap rate on our NOI", a.capRate, "pct", "NOI / asking price", ["noi", "price"]);
    calc("askCap", "Cap rate on the seller's NOI", R1 && a.hasPrice ? sellerNoi / p.price : null, "pct", has(raw.claimNoi) ? "NOI in the listing / asking price" : "(income - owner's known costs) / asking price", has(raw.claimNoi) ? ["price"] : ["gross", "tax", "ins", "maint", "util", "price"]);
    put("claimNoi", "NOI in the listing", raw.claimNoi, "usd", "broker", "Stated by the seller. No leases or bills seen."); put("claimCap", "Cap rate in the listing", has(raw.claimCap) ? raw.claimCap / 100 : null, "pct", "broker", "Stated by the seller");
    calc("ppsf", "Price for each sq ft", a.hasPrice && p.sf ? p.price / p.sf : null, "psf", "asking price / size", ["price", "sf"]);
    calc("rentPsf", "Income for each sq ft", R1 && p.sf ? inc.rent / p.sf : null, "psf", "income / size", ["rent", "sf"]);
    calc("loan", "Loan", a.loan, "usd", "asking price x loan share", ["price", "ltvPct"]);
    calc("debt", "Loan payments in a year", a.debt, "usd", us ? "12 level payments, interest compounded monthly" : "12 level payments, interest compounded twice a year", ["loan", "ratePct", "amort"]);
    calc("dscr", "Debt coverage (DSCR)", a.dscr, "x", "NOI / loan payments", ["noi", "debt"]);
    calc("dscrCut", "Debt coverage after the income cut", s.dscr, "x", "debt coverage x (1 - income cut)", ["dscr", "cutPct"]);
    calc("noiNeeded", "NOI needed to pass", a.noiNeeded, "usd", "loan payments x coverage wanted", ["debt", "target"]);
    calc("flow", "Left each year after the loan", a.cashFlow, "usd", "NOI - loan payments", ["noi", "debt"]);
    calc("cash", "Cash needed to buy", a.cash, "usd", "down payment + buying costs + safety fund", ["price", "loan"]);
    if (us) { assume("fx", "Canadian dollars for one US dollar", R.usdCad, "text"); F.fx.v = String(R.usdCad); calc("cashCad", "Cash needed, in Canadian dollars", a.cash == null ? null : a.cash * R.usdCad, "usd", "cash needed x exchange rate", ["cash", "fx"]); }
    calc("coc", "Yearly return on our cash", a.cashReturn, "pct", "left after the loan / cash needed", ["flow", "cash"]);
    calc("debtYield", "Debt yield", a.debtYield, "pct", "NOI / loan", ["noi", "loan"]);
    calc("breakEven", "Income needed to break even", a.breakEven, "pct", "(all costs + loan payments) / income", ["noi", "debt", "gross"]);
    calc("left", "Loan still owed when the term ends", a.left, "usd", "loan balance after the term", ["loan", "ratePct", "amort", "term"]);
    calc("interest", "Interest over the whole loan", a.totalInterest, "usd", "all payments - loan", ["debt", "loan", "amort"]);
    calc("top", "Highest price that passes the lender test", s.offer, "usd", "NOI after the income cut / coverage wanted / yearly payment for each dollar / loan share, rounded down to $1,000", ["noi", "cutPct", "target", "ratePct", "amort", "ltvPct"]);
    if (t) { const e = "Market model: approved sales, asking prices and published cap rates, weighted by how close they are"; put("low", "Our value, low end", t.low, "usd", "estimate", e); put("high", "Our value, high end", t.high, "usd", "estimate", e); put("mCap", "Cap rate from the market", t.cap ? t.cap / 100 : null, "pct", "estimate", t.guide?.text || e); put("vIncome", "Value from income", R1 ? t.income : null, "usd", "estimate", "NOI / market cap rate"); put("vSales", "Value from similar buildings", t.sales, "usd", "estimate", "Weighted price for each sq ft x size"); put("vCost", "Value from cost", t.cost, "usd", "estimate", "Land + cost to build again - wear"); }

    /** Tables. Every number in them comes from the same calculation functions. */
    const T = {};
    const empty = (x) => /^(vacant|empty|available)/i.test(x.tenant || ""), blank = p.tenants.filter((x) => empty(x)), named = [...rents, ...blank, ...(raw.roll || [])];
    const roll = (raw.roll || []).filter((r) => !rents.some((x) => V.plain(x.tenant) === V.plain(r.tenant)));
    T.tenants = [...rents.map((x) => ({ tenant: x.tenant || "Unnamed", sf: x.sf || null, rent: n(x.rent), recov: n(x.recov), end: x.end || null, cls: BASIS[x.basis || "guess"], share: inc.rent ? n(x.rent) / inc.rent : null })), ...roll.map((r) => ({ tenant: r.tenant, sf: r.sf || null, rent: null, recov: null, end: r.end || null, cls: "broker", share: null, note: r.note || "" }))];
    T.tenants.push(...blank.map((x) => ({ tenant: "Vacant", sf: x.sf || null, rent: 0, recov: 0, end: null, cls: BASIS[x.basis || "guess"], share: 0, vacant: true })));
    T.tenants.forEach((x) => { x.sfShare = x.sf && p.sf ? x.sf / p.sf : null; x.psf = x.sf && x.rent ? x.rent / x.sf : null; x.start = (raw.tenants || []).find((y) => y.tenant === x.tenant)?.start || null; });
    const units = lump ? T.tenants.filter((x) => x.rent == null) : T.tenants, full = units.length > 0 && units.every((x) => x.sf), let_ = full ? units.filter((x) => !x.vacant).reduce((q, x) => q + x.sf, 0) : null; void named; const dark = (raw.roll || []).filter((x) => x.dark && x.sf); T.units = units; for (const x of T.tenants) { const q = (raw.roll || []).find((y) => y.tenant === x.tenant); if (q?.dark) x.dark = true; }
    calc("leased", "Space with a tenant", let_, "sf", "sum of tenant sizes", ["sf"]); calc("open", "Space with an open shop", dark.length && let_ != null && p.sf ? (let_ - dark.reduce((q, x) => q + x.sf, 0)) / p.sf : null, "pct", "space with a tenant that is open / building size", ["leased", "sf"]); calc("occ", dark.length ? "Space under a lease" : "Occupancy", let_ != null && p.sf ? let_ / p.sf : null, "pct", "space with a tenant / building size", ["leased", "sf"]);
    T.years = (raw.history12 || []).map((h) => { const egi = n(h.rent) + n(h.recov) + n(h.other), cost = n(h.tax) + n(h.ins) + n(h.maint) + n(h.util) + n(h.mgmt); return { ...h, egi, cost, noi: egi - cost }; }).sort((x, y) => String(x.year).localeCompare(String(y.year)));
    T.flags = [];
    const flag = (t) => T.flags.push(t), sumSf = units.filter((x) => x.sf).reduce((q, x) => q + x.sf, 0);
    if (p.sf && sumSf > p.sf * 1.01) flag(`Tenant sizes add up to ${SHOW.sf(sumSf)}, more than the building's ${SHOW.sf(p.sf)}.`); if (full && p.sf && sumSf < p.sf * 0.98) flag(`Tenant sizes add up to ${SHOW.sf(sumSf)}, less than the building's ${SHOW.sf(p.sf)}. Some space is not explained.`);
    for (const x of T.tenants) { if (x.end && new Date(x.end) < now) flag(`${x.tenant}: the lease ended on ${date(x.end)}.`); if (x.psf > 150) flag(`${x.tenant}: ${SHOW.psf(x.psf)} a sq ft is unusually high. It may be a monthly or total figure in the wrong place.`); }
    if (has(raw.claimCap) && F.askCap.v != null && Math.abs(raw.claimCap / 100 - F.askCap.v) > 0.0006) flag(`The listing says a ${(+raw.claimCap).toFixed(2)}% cap rate. Its own income and price give ${show(F.askCap)}.`);
    for (const h of T.years) if (R1 && h.noi && Math.abs(inc.noi / h.noi - 1) > 0.15) flag(`Our NOI of ${show(F.noi)} is more than 15% away from the ${h.year} statement's ${SHOW.usd(h.noi)}.`);
    T.lump = lump;
    T.bridge = R1 ? [["Base rent", inc.rent, F.rent.cls], ...(inc.recov ? [["Costs paid back by tenants", inc.recov, F.recov.cls]] : []), ["Empty space", -inc.vacancy, "assumed"], ["Management", -inc.mgmt, F.mgmtPct.cls], ["Repair savings", -n(p.exp.reserve) * n(p.sf), "assumed"], ...[["Property tax", "tax"], ["Insurance", "ins"], [raw.expNote ? "Tax, insurance, upkeep" : "Upkeep, condo fees", "maint"], ["Utilities", "util"]].filter(([, k]) => n(p.exp[k])).map(([l, k]) => [l, -n(p.exp[k]), F[k].cls]), ["NOI, our figure", inc.noi, "calc"]] : [];
    T.uses = a.hasPrice ? Object.entries(a.use).map(([k, v]) => [k, v]) : [];
    T.stress = a.dscr != null ? [["Base case", a.dscr, a.cashFlow], ...a.stress, ...(s.real ? [] : [["Advertised income is " + Math.round(cut * 100) + "% too high", s.dscr, a.cashFlow - inc.noi * cut]])] : [];
    // A tenant that closed or whose own rent is unknown: its share of the space stands in for its share of the rent.
    if (a.dscr != null && lump && p.sf) for (const x of dark) { const left = U.income(p, { rentCut: x.sf / p.sf }), lost = (x.sf / p.sf) * inc.recov * (1 - p.exp.vacPct / 100) * (1 - p.exp.mgmtPct / 100), v = left.noi - lost; T.stress = T.stress.filter((q) => !/^The only tenant leaves/.test(q[0])); T.stress.push([`${x.tenant} leaves (rent estimated from its space)`, a.debt ? v / a.debt : 0, v - a.debt]); T.darkLoss = { tenant: x.tenant, noi: v, dscr: v / a.debt, flow: v - a.debt }; }
    if (a.dscr != null && !lump && rents.length > 1) for (const x of T.tenants.filter((q) => q.rent && q.dark)) { const v = U.income(U.fill({ ...raw, tenants: raw.tenants.filter((q) => q.tenant !== x.tenant) })).noi; T.stress.push([`${x.tenant.replace(/ \(.*/, "")} leaves`, a.debt ? v / a.debt : 0, v - a.debt]); T.darkLoss = { tenant: x.tenant, noi: v, dscr: v / a.debt, flow: v - a.debt }; }
    T.stress = T.stress.map(([t, ...q]) => [t.replace(/^Largest tenant leaves \((.*?) \(.*$/, "Largest tenant leaves ($1)"), ...q]);
    if (T.darkLoss && a.loan) calc("topDark", `Highest price that passes without ${T.darkLoss.tenant}`, Math.floor((T.darkLoss.noi * (1 - (s.real ? 0 : cut))) / p.fin.target / (a.debt / a.loan) / (p.fin.ltv / 100) / 1000) * 1000, "usd", "NOI without that tenant, after the income cut / coverage wanted / yearly payment for each dollar / loan share, rounded down to $1,000", ["cutPct", "target", "ratePct", "amort", "ltvPct"]);
    const at = (o) => U.assess({ ...raw, ...o, fin: { ...(raw.fin || {}), ...(o.fin || {}) } }, now), scale = (k) => (raw.tenants || []).map((x) => ({ ...x, rent: n(x.rent) * k }));
    const rates = [-1, 0, 1, 2].map((d) => p.fin.rate + d);
    T.grid = a.dscr != null ? { rates: rates.map((r) => r / 100), rows: [0.9, 0.95, 1, 1.05].map((k) => ({ k, v: rates.map((rate) => at({ tenants: scale(k), fin: { rate } }).dscr) })) } : null;
    T.loans = a.dscr != null ? [p.fin.ltv - 15, p.fin.ltv - 5, p.fin.ltv, p.fin.ltv + 5].filter((v) => v > 0 && v < 90).map((ltv) => { const x = at({ fin: { ltv } }); return { ltv: ltv / 100, loan: x.loan, debt: x.debt, dscr: x.dscr, cash: x.cash, coc: x.cashReturn, base: ltv === p.fin.ltv }; }) : [];
    const mid = t?.cap || null, caps = mid ? [-1, -0.5, 0, 0.5, 1].map((d) => Math.round((mid + d) * 100) / 100) : us ? [7, 7.5, 8, 8.5, 9, 9.5] : [5.5, 6, 6.5, 7, 7.5];
    T.caps = R1 && inc.noi > 0 ? caps.map((c) => ({ cap: c / 100, value: inc.noi / (c / 100), gap: a.hasPrice ? inc.noi / (c / 100) / p.price - 1 : null })) : []; T.capsFrom = mid ? "Centred on the market cap rate from our model" : "Scenarios only. We have no approved cap rate evidence for this area.";
    T.balance = a.balances || []; T.amort = [];
    if (a.hasPrice && a.loan) for (let y = 1; y <= p.fin.amort; y++) { const from = a.balances[y - 1], to = a.balances[y]; T.amort.push({ y, from, principal: from - to, interest: a.debt - (from - to), to }); }
    T.comps = (t?.comps || []).filter((x) => x.used).map((x) => ({ name: x.name, city: x.city, sf: x.sf, price: x.price || null, psf: x.v, km: x.km, weight: x.weight, kind: V.WORDS[x.trust] || x.trust, sold: x.trust === "proof" || x.trust === "reported", source: x.source || null }));
    T.near = raw.near || []; T.facts = raw.facts || [];
    T.sold = T.comps.filter((x) => x.sold).length;
    T.sources = [...(raw.links || []), ...(raw.link ? [{ label: "Listing", url: raw.link }] : []), ...T.facts.map((f) => ({ label: f.src || f.t, url: f.url })), ...T.near.map((f) => ({ label: f.name, url: f.url }))].filter((x, i, l) => /^https:\/\//.test(x.url || "") && !(raw.broken || []).includes(x.url) && l.findIndex((y) => y.url === x.url) === i);

    /** What is missing, and what it does to the answer. */
    const miss = [], ask = (what, effect, doc, hard) => miss.push({ what, effect, doc, hard: !!hard });
    if (!a.hasPrice) ask("Asking price", "No loan, return or value gap can be worked out.", "Written asking price", true);
    if (!R1) ask("Rent", "NOI, debt coverage and value from income are not available.", "Rent roll and all leases", true);
    else if (rentCls !== "verified") ask("Proof of the rent", `All income figures rest on ${rentCls === "estimate" ? "our guess" : "the seller's word"}. We cut it by ${Math.round(cut * 100)}% in the lender test.`, "Signed leases, amendments, and bank or tax proof of rent paid");
    if (R1 && (lump || T.tenants.some((x) => x.rent == null))) ask("Rent for each tenant", "We cannot say how much income is lost if one tenant leaves.", "Rent roll by tenant");
    if (R1 && T.tenants.some((x) => x.rent != null && !x.end)) ask("Lease end dates", "We cannot show how much rent is still signed when the loan renews.", "All leases and renewal options");
    if (R1 && !T.years.length) ask("Past income and costs", "No past year can be shown, so growth and one-off costs are unknown.", "Three years of income and cost statements");
    for (const [w, e, d] of raw.ask || []) ask(w, e, d); if (R1 && !raw.expNote && n(p.exp.tax) + n(p.exp.ins) + n(p.exp.maint)) ask("The owner's bills", "The costs are the seller's figures. No bill has been seen.", "Tax, insurance and upkeep bills for the last year"); if (raw.expNote) ask("The owner's bills", "We worked the owner's costs out from the flyer's totals. We do not know what is in them.", "Tax, insurance and upkeep bills for the last year"); if (R1 && !inc.recov && !n(p.exp.tax) && !n(p.exp.ins)) ask("Property tax, insurance and upkeep bills", "We treat the listing's income as already net of them. If the owner pays any, NOI is lower.", "Latest tax, insurance and maintenance bills");
    if (!p.sf) ask("Building size", "No price for each sq ft, no comparison with similar buildings.", "Measured floor plan");
    if (!T.sold) ask("Real sales of similar buildings", "Any value rests on asking prices or published rates, not on what buyers paid.", "Sales from a broker, an appraiser or the land registry");
    ask("Building condition and soil reports", "Repair and clean-up costs are not in these figures.", "Roof, heating, structure and Phase I environmental reports"); if (!t?.cost) ask("Land value", "The cost approach cannot be finished.", "Land sales nearby, or an appraisal");
    ask("Lender's terms", "The loan here is our assumption.", "A written quote from a lender" + (us ? " that lends to Canadian buyers in the US" : ""));

    /** Risks, from the figures and the facts, never from opinion alone. */
    const risks = [], risk = (level, name, why, act) => risks.push({ level, name, why, act }), big = [...T.units].sort((x, y) => (y.sf || 0) - (x.sf || 0))[0], termEnd = new Date(now); termEnd.setFullYear(termEnd.getFullYear() + p.fin.term);
    if (raw.risk) risk("High", "Known problem", raw.risk.replace(/\.$/, "") + ".", "Settle this before any spending.");
    if (R1 && rentCls !== "verified") risk("High", "Income is not proven", `${show(F.rent)} is ${rentCls === "estimate" ? "a guess" : "the seller's figure"}. No lease or bank record has been seen.`, "Get every lease and proof of rent paid.");
    if (big?.sf && p.sf && big.sf / p.sf > 0.5 && T.units.length > 1) { F.bigShare = { key: "bigShare", label: "Space held by the largest tenant", v: big.sf / p.sf, unit: "pct", cls: "calc", from: "Central calculation", formula: "largest tenant's size / building size", needs: ["sf"] }; risk("High", "One tenant holds most of the building", `${big.tenant} has ${show(F.bigShare)} of the space.`, "Read its lease first. Ask about sales and late payments."); }
    else if (R1 && rents.length === 1 && !lump) risk("High", "One tenant pays all the rent", `If ${rents[0].tenant || "it"} leaves, income falls to zero.`, "Check the tenant's accounts, guarantee and years left.");
    for (const x of T.tenants) if (x.dark) risk("High", "A shop is closed", `${x.tenant} is closed but still paying. Its lease ends ${date(x.end)}.${T.darkLoss ? ` Without it, coverage falls to about ${SHOW.x(T.darkLoss.dscr)}.` : ""}`, "Price the building as if this space is empty, or ask the seller to renew or re-let it first.");
    for (const x of T.tenants) if (x.end && !x.dark && new Date(x.end) < termEnd) risk("High", "A lease ends before the loan does", `${x.tenant}: ${date(x.end)}. The loan term ends in ${termEnd.getFullYear()}.`, "Ask if the tenant will renew now, as a condition of the offer.");
    if (a.dscr != null) { const worst = a.stress[0]; risk(s.dscr < p.fin.target ? "High" : "Medium", "Debt coverage is thin", `${show(F.dscr)} now, ${show(F.dscrCut)} after the income cut. The test is ${show(F.target)}.`, "Lower the price or the loan."); risk(worst[1] < 1 ? "High" : "Medium", "Interest rate at renewal", `At 2 points higher, coverage is ${SHOW.x(worst[1])}.`, "Ask for a longer term or a smaller loan."); }
    if (!T.sold) risk("Medium", "Value is not backed by sales", "We hold no approved sale close enough to compare.", "Pay for an appraisal before conditions are removed.");
    risk("Medium", "Building condition and soil", "No report has been seen.", "Make the offer conditional on inspections."); if (us) risk("Medium", "Buying in another country", "Exchange rate, US tax filing, tax held back on a sale, and fewer lenders.", "Speak to a cross-border accountant and lender first.");
    for (const x of T.flags) risk("Medium", "Figures do not agree", x, "Ask the broker to explain in writing.");
    // The case for buying: only what the figures or a named source show.
    const good = [], own = n(p.exp.tax) + n(p.exp.ins) + n(p.exp.maint);
    if (a.dscr >= p.fin.target) good.push(`The income pays the loan ${show(F.dscr)} times. A lender wants ${show(F.target)}.${s.dscr >= p.fin.target && !s.real ? ` It still passes, at ${show(F.dscrCut)}, if the income is ${show(F.cutPct)} lower.` : ""}`);
    if (inc.recov && own) good.push(`Tenants pay back ${show(F.recov)} a year, or ${SHOW.pct(Math.round((inc.recov / own) * 100) / 100)} of the tax, insurance and upkeep.`);
    if (a.capRate && F.mCap?.v && a.capRate > F.mCap.v) good.push(`Our cap rate of ${show(F.cap)} is above the ${show(F.mCap)} our market model shows.`);
    if (a.cashFlow > 0) good.push(`After the loan it leaves ${show(F.flow)} a year, and ${SHOW.usd(T.amort[0].principal)} of the loan is paid off in the first year.`);
    good.push(...(raw.case || []));
    if (raw.conflicts) for (const c of raw.conflicts) risk("Medium", "Sources disagree", c, "Ask the broker to confirm in writing.");

    const go = !a.hasPrice || !R1 ? "unknown" : raw.risk ? "risk" : s.offer >= p.price ? "yes" : s.offer >= 0.8 * p.price ? "lower" : "no";
    const short = (v) => (v >= 1e6 ? "$" + (v / 1e6).toFixed(2).replace(/0$/, "") + "M" : SHOW.usd(v));
    const verdict = { unknown: "Not enough facts to decide", risk: "Do not go further until the known problem is settled", yes: s.real ? "Ready for an offer, with conditions" : "Worth a closer look. Not ready for an offer", lower: "Only at a lower price", no: "Pass at this price" }[go];
    const reason = { unknown: `The ${!a.hasPrice ? "price" : "rent"} is not published, so there is no answer yet.`, risk: raw.risk, yes: `The ${s.real ? "" : "advertised "}rent passes the lender test at the asking price${s.real ? "." : ", even after we cut it. But nobody has shown us a lease."}${F.topDark ? ` If ${T.darkLoss.tenant} leaves, only ${show(F.topDark)} passes.` : ""}`, lower: `The rent supports about ${show(F.top)}, not ${show(F.price)}.`, no: `The rent supports about ${show(F.top)}. The asking price is ${show(F.price)}.` }[go];
    const plan = { ceiling: s.offer ? Math.min(s.offer, a.hasPrice ? p.price : s.offer) : null };
    if (plan.ceiling) put("ceiling", "Most we would offer today", plan.ceiling, "usd", "assumed", "Our judgment: the lower of the asking price and the highest price that passes the test");
    const out = { v: 1, id: raw.id, name: raw.name, city: raw.city || "", type: raw.type || "", us, money: us ? "US dollars" : "Canadian dollars", made: today, notes: raw.notes || "", F, T, miss, risks, go, verdict, reason, sellers, good, trust: t?.trust || "Weak", at: raw.lat != null ? { lat: raw.lat, lon: raw.lon, exact: raw.exact !== false } : null };
    out.checks = check(out, raw, today); out.stamp = stamp([out.F, out.T]); void short; return out;
  }

  /** Works the main figures out a second way and compares. */
  function check(k, raw, today) {
    const f = (x) => k.F[x]?.v, out = [], near = (a, b, tol = 0.51) => Math.abs(a - b) <= tol, add = (name, ok, detail) => out.push({ name, ok, detail });
    if (f("noi") != null) { const b = k.T.bridge, sum = b.slice(0, -1).reduce((s, x) => s + x[1], 0); add("The income table adds up to NOI", near(sum, f("noi")), `${SHOW.usd(sum)} and ${SHOW.usd(f("noi"))}`); const r = (raw.tenants || []).reduce((s, x) => s + n(x.rent), 0); add("Tenant rents add up to total rent", near(r, f("rent")), `${SHOW.usd(r)} and ${SHOW.usd(f("rent"))}`); }
    if (f("loan") != null) {
      const i = k.us ? f("ratePct") / 12 : Math.pow(1 + f("ratePct") / 2, 1 / 6) - 1, pay = f("debt") / 12; let bal = f("loan"); for (let m = 0; m < f("amort") * 12; m++) bal = bal * (1 + i) - pay; add("Month-by-month payments bring the loan to zero", Math.abs(bal) < 1, `${SHOW.usd(bal)} left at the end`);
      const paid = k.T.amort.reduce((s, x) => s + x.principal, 0); add("Yearly principal adds up to the loan", near(paid, f("loan"), 1), `${SHOW.usd(paid)} and ${SHOW.usd(f("loan"))}`);
      const use = k.T.uses.reduce((s, x) => s + x[1], 0), costs = use - (f("price") - f("loan")); add("Loan plus cash equals price plus costs", near(f("loan") + f("cash"), f("price") + costs, 1), `${SHOW.usd(f("loan") + f("cash"))} and ${SHOW.usd(f("price") + costs)}`);
      add("Loan divided by price equals the loan share", Math.abs(f("loan") / f("price") - f("ltvPct")) < 1e-9, SHOW.pct(f("loan") / f("price")));
    }
    if (f("dscr") != null) { add("Coverage times payments equals NOI", near(f("dscr") * f("debt"), f("noi")), `${SHOW.usd(f("dscr") * f("debt"))} and ${SHOW.usd(f("noi"))}`); add("The middle of the rate and rent table is the base case", Math.abs(k.T.grid.rows[2].v[1] - f("dscr")) < 1e-9, SHOW.x(k.T.grid.rows[2].v[1]));
      const p2 = { ...raw, price: f("top") }, t2 = U.assess(p2, new Date(today + "T00:00")); add("At the highest price, coverage meets the test", !t2.dscr || t2.dscr * (1 - f("cutPct")) >= f("target") - 0.002, t2.dscr ? SHOW.x(t2.dscr * (1 - f("cutPct"))) : "No price"); }
    if (f("cap") != null) add("Price times cap rate equals NOI", near(f("price") * f("cap"), f("noi")), SHOW.usd(f("price") * f("cap")));
    if (f("ppsf") != null) add("Price for each sq ft times size equals the price", near(f("ppsf") * f("sf"), f("price"), 1), SHOW.usd(f("ppsf") * f("sf")));
    const bad = Object.values(k.F).filter((x) => x.v != null && (!CLASS[x.cls] || x.cls === "none" || !x.from)); add("Every figure has a source or a formula", !bad.length, bad.length ? bad.map((x) => x.label).join(", ") : `${Object.values(k.F).filter((x) => x.v != null).length} figures`);
    const lost = Object.values(k.F).flatMap((x) => (x.needs || []).filter((q) => !k.F[q])); add("Every formula points to figures we hold", !lost.length, lost.join(", ") || "All found"); return out;
  }

  /** The figures that must read the same in both documents. */
  const MAIN = ["price", "sf", "ppsf", "rent", "recov", "claimNoi", "egi", "expenses", "noi", "cap", "askCap", "loan", "debt", "dscr", "dscrCut", "flow", "cash", "cashCad", "coc", "left", "top", "ltvPct", "ratePct"];
  const tidy = (s) => String(s).replace(/\s+/g, " ");
  /** Reads the finished files and compares the main figures, and looks for any dollar amount that is not in the data. */
  function reconcile(k, deck, memo) {
    const D = tidy(deck), M = tidy(memo), rows = MAIN.filter((x) => k.F[x]?.v != null && (!["ltvPct", "ratePct"].includes(x) || k.F.loan.v != null)).map((x) => { const t = show(k.F[x]); return { key: x, label: k.F[x].label, text: t, deck: D.includes(t), memo: M.includes(t) }; });
    const known = new Set(), add = (t) => (String(t).match(/-?\$[\d,]+(?:\.\d+)?M?/g) || []).forEach((q) => known.add(q.replace(/^-/, "")));
    JSON.stringify(k, (key, v) => { if (typeof v === "string") add(v); if (typeof v === "number") { add(SHOW.usd(v)); add(SHOW.psf(Math.abs(v))); add(brief(v)); } return v; });
    const stray = (s) => [...new Set((s.match(/\$[\d,]+(?:\.\d+)?M?/g) || []).map((x) => x.replace(/,$/, "")))].filter((x) => !known.has(x));
    return { rows, strayDeck: stray(D), strayMemo: stray(M), ok: rows.every((r) => r.deck && r.memo) && !stray(D).length && !stray(M).length };
  }
  /** Short money for charts: $1.25M or $499,999. */
  const brief = (v) => (Math.abs(v) >= 1e6 ? (v < 0 ? "-" : "") + "$" + (Math.abs(v) / 1e6).toFixed(2) + "M" : SHOW.usd(v));

  /** Every property side by side, for the comparison deck. */
  function compare(list, ctx) {
    const cut = ctx.cut ?? 0.05, fx = E.rules(ctx.rules).usdCad, rows = list.filter((p) => p.status !== "Passed" && !p.sale).map((p) => { const k = build(p, ctx), f = (x) => k.F[x]?.v ?? null; return { k, id: p.id, name: p.name.replace(/ \((?!Pepper).*?\)/, ""), city: p.city, type: p.type, us: k.us, price: f("price"), sf: f("sf"), ppsf: f("ppsf"), noi: f("noi"), cap: f("cap"), dscr: f("dscr"), dscrCut: f("dscrCut"), cash: f("cash"), cashCad: k.us ? f("cashCad") : f("cash"), flowCad: f("flow") == null ? null : f("flow") * (k.us ? fx : 1), coc: f("coc"), top: f("top"), low: f("low"), high: f("high"), risk: p.risk || null, proven: E.proven(p), known: f("dscr") != null, notes: p.notes || "", at: k.at, link: E.places(p).find((x) => !/^(Map|Search)/.test(x.label))?.url || null, stress: k.T.stress }; });
    const known = rows.filter((r) => r.known).sort((a, b) => b.dscrCut - a.dscrCut), target = (r) => r.k.F.target.v, pass = known.filter((r) => r.dscr >= target(r)), clean = pass.filter((r) => !r.risk), hold = clean.filter((r) => r.dscrCut >= target(r));
    const pick = [...hold, ...clean.filter((r) => !hold.includes(r))].slice(0, 4), towns = new Map(); for (const r of rows) { const t = towns.get(r.city) || { city: r.city, n: 0, known: 0, pass: 0, us: r.us }; t.n++; if (r.known) t.known++; if (pass.includes(r)) t.pass++; towns.set(r.city, t); }
    return { made: ctx.today, cut, fx, rows, known, unknown: rows.filter((r) => !r.known), pass, clean, hold, pick, towns: [...towns.values()].sort((a, b) => b.n - a.n || b.pass - a.pass), pending: (ctx.sales || []).filter((s) => s.state === "pending").length, stamp: stamp(rows.map((r) => r.k.stamp)) };
  }
  const api = { CLASS, SHOW, show, date, brief, build, check, reconcile, compare, stamp, MAIN };
  if (typeof module !== "undefined") module.exports = api; else root.Package = api;
})(globalThis);
