/* Builds the Excel files. Every result is a live formula, and also carries its value from underwrite.js,
   so the file reads correctly in previews that do not calculate. Tests check that the two agree. */
(function (root) {
  const us = (p) => p.country === "US";
  const U = root.Underwrite || require("./underwrite.js");
  const MONEY = '$#,##0;($#,##0);"-"', PCT = '0.0%;(0.0%);"-"', RATIO = '0.00"x"';
  const BLUE = "FF0000FF", INPUT = "FFFFF6CC";
  const col = (k) => { let s = ""; for (k++; k > 0; k = Math.floor((k - 1) / 26)) s = String.fromCharCode(65 + ((k - 1) % 26)) + s; return s; };
  const day = (s) => (s ? new Date(s + "T00:00Z") : null);
  const font = (o = {}) => ({ name: "Arial", size: 10, ...o });

  function cell(ws, ref, v, format, o = {}) {
    const c = ws.getCell(ref);
    c.value = v; c.font = font(o.font);
    if (format) c.numFmt = format;
    if (o.input) { c.font = font({ color: { argb: BLUE } }); c.fill = { type: "pattern", pattern: "solid", fgColor: { argb: INPUT } }; }
    return c;
  }
  const calc = (ws, ref, formula, result, format, o) => cell(ws, ref, { formula, result: result ?? "" }, format, o);
  const head = (ws, ref, text) => cell(ws, ref, text, null, { font: { bold: true, size: 11 } });

  function rentRolls(wb, list) {
    const ws = wb.addWorksheet("Rent rolls", { views: [{ state: "frozen", ySplit: 3 }] });
    head(ws, "A1", "Rent rolls. Replace listing claims with the signed leases.");
    ["Key", "Property", "Tenant", "Size (sq ft)", "Net rent ($ a year)", "Costs paid by tenant ($ a year)", "Lease ends", "Evidence", "Rent per sq ft"].forEach((t, k) => head(ws, col(k) + 3, t));
    [7, 34, 34, 13, 19, 28, 13, 20, 14].forEach((w, k) => (ws.getColumn(k + 1).width = w));
    let r = 4;
    const words = { lease: "Signed lease", statement: "Seller's rent roll", listing: "Listing claim", guess: "Our guess" };
    list.forEach((p, i) => p.tenants.forEach((t) => {
      cell(ws, "A" + r, "P" + (i + 1)); cell(ws, "B" + r, p.name); cell(ws, "C" + r, t.tenant || "", null, { input: true });
      cell(ws, "D" + r, t.sf ?? null, "#,##0", { input: true }); cell(ws, "E" + r, +t.rent || 0, MONEY, { input: true });
      cell(ws, "F" + r, +t.recov || 0, MONEY, { input: true }); cell(ws, "G" + r, day(t.end), "yyyy-mm-dd", { input: true });
      cell(ws, "H" + r, words[t.basis] || "Our guess");
      calc(ws, "I" + r, `IF(N(D${r})>0,E${r}/D${r},"")`, t.sf > 0 ? (+t.rent || 0) / t.sf : "", "$0.00");
      r++;
    }));
    return r - 1;
  }

  const ROW = {};
  function deals(wb, list, last, name, fx) {
    const ws = wb.addWorksheet(name, { views: [{ state: "frozen", xSplit: 1, ySplit: 5 }] });
    ws.getColumn(1).width = 46;
    head(ws, "A1", "What each property costs to buy, and whether its rent pays the loan");
    cell(ws, "A2", "Change the yellow cells with blue text. Everything else recalculates. Not an appraisal or an offer of credit.");
    const A = list.map((p) => U.assess(p));
    let r = 4;
    const line = (key, label, format, make, bold) => {
      ROW[key] = r;
      cell(ws, "A" + r, label, null, { font: { bold } });
      list.forEach((p, i) => {
        const c = col(i + 1), v = make(p, A[i], (k) => c + ROW[k], i);
        if (v && typeof v === "object" && v.f) calc(ws, c + r, v.f, v.v, format, { font: { bold } });
        else cell(ws, c + r, v ?? null, format, { input: !["key", "name", "city"].includes(key), font: { bold } });
        ws.getCell(c + r).alignment = { horizontal: "right", wrapText: key === "name", vertical: "top" };
      });
      r++;
    };
    const section = (t) => { r++; head(ws, "A" + r, t); r++; };
    const ifPrice = (x, f) => `IF(N(${x("price")})>0,${f},"")`;
    const ifBoth = (x, f) => `IF(AND(N(${x("price")})>0,${x("rent")}>0),${f},"")`;
    const P = (a, v) => (a.hasPrice ? v : ""), B = (a, v) => (a.hasPrice && a.hasRent ? v : "");
    line("key", "Key", null, (p, a, x, i) => "P" + (i + 1));
    line("name", "Property", null, (p) => p.name, true);
    line("city", "Location", null, (p) => p.city || "");
    line("link", "Listing page", null, () => null);
    list.forEach((p, i) => { const u = p.links?.[0]?.url || p.link, c = ws.getCell(col(i + 1) + ROW.link); c.fill = undefined; if (/^https:\/\//.test(u || "")) { c.value = { text: "Open listing", hyperlink: u }; c.font = font({ underline: true, color: { argb: "FF0563C1" } }); } });
    line("cur", "Currency", null, (p) => (us(p) ? "USD" : "CAD"));
    line("price", "Price ($)", MONEY, (p) => p.price ?? null);
    line("sf", "Building size (sq ft)", "#,##0", (p) => p.sf ?? null);
    section("Loan");
    line("ltv", "Loan as a share of price", PCT, (p) => p.fin.ltv / 100);
    line("rate", "Interest rate", "0.00%", (p) => p.fin.rate / 100);
    line("amort", "Years to pay it off", "0", (p) => +p.fin.amort);
    line("target", "Debt coverage the lender wants", RATIO, (p) => +p.fin.target);
    line("loan", "Loan ($)", MONEY, (p, a, x) => ({ f: ifPrice(x, `${x("price")}*${x("ltv")}`), v: P(a, a.loan) }));
    line("i", "Monthly interest rate (CAD loans compound twice a year, USD monthly)", "0.0000%", (p, a, x) => ({ f: `IF(${x("cur")}="USD",${x("rate")}/12,(1+${x("rate")}/2)^(1/6)-1)`, v: U.monthlyRate(p.fin.rate, us(p)) }));
    line("debt", "Loan payments ($ a year)", MONEY, (p, a, x) => ({ f: ifPrice(x, `-12*PMT(${x("i")},${x("amort")}*12,${x("loan")})`), v: P(a, a.debt) }), true);
    section("Cash you need to buy");
    const use = (a, k) => P(a, a.use?.[k]);
    line("down", "Down payment", MONEY, (p, a, x) => ({ f: ifPrice(x, `${x("price")}-${x("loan")}`), v: use(a, "Down payment") }));
    line("titlePct", "US title insurance and recording (% of price)", PCT, (p) => p.costs.titlePct / 100);
    line("ltt", "Ontario land transfer tax, or US title and recording", MONEY, (p, a, x) => { const c = x("price"); return { f: ifPrice(x, `IF(${x("cur")}="USD",${c}*${x("titlePct")},MIN(${c},55000)*0.005+MAX(0,MIN(${c},250000)-55000)*0.01+MAX(0,MIN(${c},400000)-250000)*0.015+MAX(0,${c}-400000)*0.02)`), v: use(a, us(p) ? "Title insurance and recording" : "Land transfer tax") }; });
    line("legal", "Legal", MONEY, (p, a) => use(a, "Legal") || null);
    line("reports", "Environmental, building and appraisal reports", MONEY, (p, a) => use(a, "Environmental, building and appraisal reports") || null);
    line("lenderPct", "Lender and mortgage broker fee (% of loan)", PCT, (p) => p.costs.lenderPct / 100);
    line("lender", "Lender and mortgage broker fee", MONEY, (p, a, x) => ({ f: ifPrice(x, `${x("loan")}*${x("lenderPct")}`), v: use(a, "Lender and mortgage broker fees") }));
    line("repairs", "Repairs at the start", MONEY, (p) => +p.costs.repairs || 0);
    line("months", "Safety fund (months of loan payments)", "0", (p) => +p.costs.reserveMonths || 0);
    line("safety", "Safety fund", MONEY, (p, a, x) => ({ f: ifPrice(x, `${x("debt")}/12*${x("months")}`), v: use(a, "Safety fund") }));
    line("cash", "Total cash needed", MONEY, (p, a, x) => ({ f: ifPrice(x, `${x("down")}+${x("ltt")}+${x("legal")}+${x("reports")}+${x("lender")}+${x("repairs")}+${x("safety")}`), v: P(a, a.cash) }), true);
    line("hst", "Ontario HST to plan for (13%; ask your accountant if you must pay it in cash)", MONEY, (p, a, x) => ({ f: ifPrice(x, `IF(${x("cur")}="USD",0,${x("price")}*0.13)`), v: P(a, a.hst) }));
    line("fx", "Canadian dollars for one unit of this currency", "0.0000", (p) => (us(p) ? fx : 1));
    line("cad", "Total cash needed in Canadian dollars", MONEY, (p, a, x) => ({ f: ifPrice(x, `${x("cash")}*${x("fx")}`), v: P(a, a.cash * (us(p) ? fx : 1)) }), true);
    section("Income in a year");
    const sum = (c, k) => `SUMIFS('Rent rolls'!$${c}$4:$${c}$${Math.max(last, 4)},'Rent rolls'!$A$4:$A$${Math.max(last, 4)},${k})`;
    line("rent", "Net rent", MONEY, (p, a, x) => ({ f: sum("E", x("key")), v: a.inc.rent }));
    line("recov", "Costs paid by tenants", MONEY, (p, a, x) => ({ f: sum("F", x("key")), v: a.inc.recov }));
    line("vacPct", "Allowance for empty space", PCT, (p) => p.exp.vacPct / 100);
    line("collected", "Income collected", MONEY, (p, a, x) => ({ f: `(${x("rent")}+${x("recov")})*(1-${x("vacPct")})`, v: a.inc.collected }));
    line("tax", "Property tax", MONEY, (p) => +p.exp.tax || 0);
    line("ins", "Insurance", MONEY, (p) => +p.exp.ins || 0);
    line("maint", "Maintenance and condo fees", MONEY, (p) => +p.exp.maint || 0);
    line("util", "Utilities", MONEY, (p) => +p.exp.util || 0);
    line("resSf", "Saved for big repairs ($ per sq ft)", "$0.00", (p) => +p.exp.reserve || 0);
    line("mgmtPct", "Management (% of income collected)", PCT, (p) => p.exp.mgmtPct / 100);
    line("noi", "Net operating income (NOI)", MONEY, (p, a, x) => ({ f: `${x("collected")}*(1-${x("mgmtPct")})-${x("tax")}-${x("ins")}-${x("maint")}-${x("util")}-${x("resSf")}*N(${x("sf")})`, v: a.inc.noi }), true);
    section("Answer");
    line("dscr", "Debt coverage (NOI divided by loan payments)", RATIO, (p, a, x) => ({ f: ifBoth(x, `${x("noi")}/${x("debt")}`), v: B(a, a.dscr) }), true);
    line("left", "Cash left after the loan ($ a year)", MONEY, (p, a, x) => ({ f: ifBoth(x, `${x("noi")}-${x("debt")}`), v: B(a, a.cashFlow) }));
    line("cap", "Cap rate (NOI divided by price)", '0.00%', (p, a, x) => ({ f: ifBoth(x, `${x("noi")}/${x("price")}`), v: B(a, a.capRate) }));
    line("coc", "Yearly return on your cash", PCT, (p, a, x) => ({ f: ifBoth(x, `${x("left")}/${x("cash")}`), v: B(a, a.cashReturn) }));
    line("max", "Highest price that meets the lender's test", MONEY, (p, a, x) => ({ f: `IF(${x("rent")}>0,MAX(0,${x("noi")}/${x("target")}/(-12*PMT(${x("i")},${x("amort")}*12,1))/${x("ltv")}),"")`, v: a.hasRent ? a.maxPrice : "" }));
    line("need", "NOI needed to meet the lender's test", MONEY, (p, a, x) => ({ f: ifPrice(x, `${x("target")}*${x("debt")}`), v: P(a, a.noiNeeded) }));
    const verdict = { price: "Need the price", rent: "Need the rent roll", pass: "Rent pays the loan with room to spare", thin: "Rent pays the loan, but with too little room", fail: "Rent does not pay the loan" };
    line("verdict", "Result", null, (p, a, x) => ({ f: `IF(N(${x("price")})<=0,"${verdict.price}",IF(${x("rent")}<=0,"${verdict.rent}",IF(${x("dscr")}>=${x("target")},"${verdict.pass}",IF(${x("dscr")}>=1,"${verdict.thin}","${verdict.fail}"))))`, v: verdict[a.state] }), true);
    ws.getRow(ROW.verdict).height = 40;
    list.forEach((_, i) => { ws.getColumn(i + 2).width = 22; ws.getCell(col(i + 1) + ROW.verdict).alignment = { wrapText: true, horizontal: "right", vertical: "top" }; });
    r++;
    ["Assumptions: the loan terms, allowances, legal and report costs are our starting guesses, not quotes. Replace them with quotes from a lender and a lawyer.",
      "Rents marked 'Listing claim' on the Rent rolls sheet come from advertisements. Nobody has checked them against a lease."].forEach((t) => cell(ws, "A" + r++, t, null, { font: { italic: true } }));
    return ws;
  }

  function irr(flows) {
    const npv = (x) => flows.reduce((s, f, t) => s + f / Math.pow(1 + x, t), 0);
    let lo = -0.99, hi = 1;
    if (npv(lo) * npv(hi) > 0) return null;
    for (let k = 0; k < 200; k++) { const m = (lo + hi) / 2; if (npv(lo) * npv(m) <= 0) hi = m; else lo = m; }
    return (lo + hi) / 2;
  }

  const MODEL = { rentGrowth: 0.02, costGrowth: 0.03, emptyMonths: 6, leasingSf: 15, rateAfter: null, exitCap: null, sellCost: 0.04 };
  /** Ten years: every lease, the loan and its renewal, a sale at the end, and the return on your cash. */
  function tenYears(wb, p, today) {
    const ws = wb.addWorksheet("10-year model", { views: [{ state: "frozen", xSplit: 2, ySplit: 15 }] });
    const a = U.assess(p, new Date(today + "T00:00")), D = (k) => `Deal!$B$${ROW[k]}`, m = { ...MODEL };
    m.rateAfter = p.fin.rate / 100; m.exitCap = Math.round((a.capRate + 0.0025) * 10000) / 10000;
    ws.getColumn(1).width = 44; ws.getColumn(2).width = 16;
    for (let y = 1; y <= 11; y++) ws.getColumn(y + 2).width = 13;
    head(ws, "A1", `${p.name}: ten-year model`);
    const inputs = [["Purchase date", day(today), "yyyy-mm-dd"], ["Rent growth a year", m.rentGrowth, PCT], ["Cost growth a year", m.costGrowth, PCT],
      ["Months empty when a lease ends", m.emptyMonths, "0"], ["Cost to re-let ($ per sq ft)", m.leasingSf, "$0.00"], ["Loan term before renewal (years)", +p.fin.term, "0"],
      ["Interest rate after renewal", m.rateAfter, "0.00%"], ["Cap rate when you sell", m.exitCap, "0.00%"], ["Cost of selling (% of price)", m.sellCost, PCT]];
    inputs.forEach(([t, v, f], k) => { cell(ws, "A" + (k + 3), t); cell(ws, "B" + (k + 3), v, f, { input: true }); });
    cell(ws, "C3", "Yellow cells are our assumptions. Change them. A lease with no end date is treated as never ending, so get the date.");
    const I = { date: "$B$3", rg: "$B$4", cg: "$B$5", empty: "$B$6", let: "$B$7", term: "$B$8", rate2: "$B$9", exit: "$B$10", sell: "$B$11" };
    const Y = Array.from({ length: 10 }, (_, k) => k + 1), C = (y) => col(y + 1);
    let r = 15;
    head(ws, "A" + r, "Year"); cell(ws, "B" + r, "Lease ends in year", null, { font: { bold: true } });
    Y.forEach((y) => cell(ws, C(y) + r, y, "0", { font: { bold: true } })); const YR = r; r++;
    const row = (label, f, v, format = MONEY, bold) => { cell(ws, "A" + r, label, null, { font: { bold } }); Y.forEach((y, k) => calc(ws, C(y) + r, f(C(y), y), v[k], format, { font: { bold } })); return r++; };
    const total = (rows) => Y.map((_, k) => rows.reduce((s, x) => s + x[k], 0));
    const starts = r, rents = [], recs = [], lets = [], ends = p.tenants.map((t) => (t.end ? Math.ceil((day(t.end) - day(today)) / 864e5 / 365.25) : ""));
    p.tenants.forEach((t, k) => {
      const v = Y.map((y) => (+t.rent || 0) * (1 + m.rentGrowth) ** (y - 1) * (1 - (ends[k] === y ? m.emptyMonths / 12 : 0)));
      calc(ws, "B" + r, `IF('Rent rolls'!$G$${k + 4}="","",ROUNDUP(('Rent rolls'!$G$${k + 4}-${I.date})/365.25,0))`, ends[k], "0");
      rents.push(v); row(`Rent: ${t.tenant || "tenant " + (k + 1)}`, (c) => `'Rent rolls'!$E$${k + 4}*(1+${I.rg})^(${c}$${YR}-1)*(1-IF($B${starts + k}=${c}$${YR},${I.empty}/12,0))`, v);
    });
    const rEnd = r - 1, recStart = r;
    p.tenants.forEach((t, k) => {
      const v = Y.map((y) => (+t.recov || 0) * (1 + m.costGrowth) ** (y - 1) * (1 - (ends[k] === y ? m.emptyMonths / 12 : 0)));
      recs.push(v); row(`Costs paid by ${t.tenant || "tenant " + (k + 1)}`, (c) => `'Rent rolls'!$F$${k + 4}*(1+${I.cg})^(${c}$${YR}-1)*(1-IF($B${starts + k}=${c}$${YR},${I.empty}/12,0))`, v);
    });
    const recEnd = r - 1, gross = total([...rents, ...recs]), vac = p.exp.vacPct / 100;
    const coll = gross.map((g) => g * (1 - vac));
    const rc = row("Income collected, after the empty-space allowance", (c) => `(SUM(${c}${starts}:${c}${rEnd})+SUM(${c}${recStart}:${c}${recEnd}))*(1-${D("vacPct")})`, coll);
    const fixed1 = a.inc.fixed, costs = Y.map((y, k) => fixed1 * (1 + m.costGrowth) ** (y - 1) + coll[k] * p.exp.mgmtPct / 100);
    const rx = row("Costs, including management and repair savings", (c) => `(${D("tax")}+${D("ins")}+${D("maint")}+${D("util")}+${D("resSf")}*N(${D("sf")}))*(1+${I.cg})^(${c}$${YR}-1)+${c}${rc}*${D("mgmtPct")}`, costs);
    const noi = coll.map((c, k) => c - costs[k]);
    const rn = row("Net operating income (NOI)", (c) => `${c}${rc}-${c}${rx}`, noi, MONEY, true);
    const term = +p.fin.term, am = +p.fin.amort, balT = U.balance(a.loan, p.fin.rate, am, term * 12, us(p)), late = (y) => y > term;
    const pay = Y.map((y) => 12 * (late(y) ? U.payment(balT, m.rateAfter * 100, am - term, us(p)) : U.payment(a.loan, p.fin.rate, am, us(p))));
    const i2 = `IF(${D("cur")}="USD",${I.rate2}/12,(1+${I.rate2}/2)^(1/6)-1)`, i1 = D("i"), pmt1 = `(${D("debt")}/12)`, bT = `FV(${i1},${I.term}*12,${pmt1},-${D("loan")})`, pmt2 = `(-PMT(${i2},(${D("amort")}-${I.term})*12,${bT}))`;
    const rd = row("Loan payments", (c) => `IF(${c}$${YR}>${I.term},12*${pmt2},${D("debt")})`, pay);
    const bal = Y.map((y) => (late(y) ? U.balance(balT, m.rateAfter * 100, am - term, (y - term) * 12, us(p)) : U.balance(a.loan, p.fin.rate, am, y * 12, us(p))));
    const rb = row("Loan still owed at year end", (c) => `IF(${c}$${YR}>${I.term},FV(${i2},(${c}$${YR}-${I.term})*12,${pmt2},-${bT}),FV(${i1},${c}$${YR}*12,${pmt1},-${D("loan")}))`, bal);
    row("Debt coverage", (c) => `${c}${rn}/${c}${rd}`, noi.map((n, k) => n / pay[k]), RATIO, true);
    p.tenants.forEach((t, k) => lets.push(Y.map((y) => (ends[k] === y ? (+t.sf || 0) * m.leasingSf : 0))));
    const lc = total(lets);
    const rl = row("Cost to re-let space", (c) => p.tenants.map((_, k) => `IF($B${starts + k}=${c}$${YR},N('Rent rolls'!$D$${k + 4})*${I.let},0)`).join("+"), lc);
    const net = noi.map((n, k) => n - pay[k] - lc[k]);
    const rf = row("Cash left for you", (c) => `${c}${rn}-${c}${rd}-${c}${rl}`, net, MONEY, true);
    r++; head(ws, "A" + r++, "If you sell at the end of year 10");
    const one = (label, f, v, format = MONEY, bold) => { cell(ws, "A" + r, label, null, { font: { bold } }); calc(ws, "B" + r, f, v, format, { font: { bold } }); return r++; };
    const L = C(10), sale = noi[9] / m.exitCap, got = sale * (1 - m.sellCost) - bal[9];
    const s1 = one("Sale price", `${L}${rn}/${I.exit}`, sale), s2 = one("Cash after selling costs and the loan", `B${s1}*(1-${I.sell})-${L}${rb}`, got);
    r++; head(ws, "A" + r, "Your cash, in and out"); const f0 = r + 1, flows = [-a.cash, ...net.map((n, k) => n + (k === 9 ? got : 0))]; r++;
    cell(ws, "A" + r, "Today, then each year (sale included in year 10)"); calc(ws, "B" + r, `-${D("cash")}`, flows[0], MONEY);
    Y.forEach((y) => calc(ws, C(y) + r, `${C(y)}${rf}${y === 10 ? `+B${s2}` : ""}`, flows[y], MONEY)); r++;
    const x = irr(flows);
    one("Yearly return over ten years (IRR)", `IFERROR(IRR(B${f0}:${L}${f0}),"none")`, x ?? "none", PCT, true);
    one("Cash back for each $1 you put in", `SUM(C${f0}:${L}${f0})/-B${f0}`, flows.slice(1).reduce((s, f) => s + f, 0) / a.cash, '0.00"x"', true);
    return ws;
  }

  function start(ExcelJS) { const wb = new ExcelJS.Workbook(); wb.calcProperties.fullCalcOnLoad = true; return wb; }
  /** Sheets are added in reading order, but formulas need the rent roll's length first. */
  const count = (list) => 3 + list.reduce((s, p) => s + p.tenants.length, 0);
  function budget(ExcelJS, props, fx = 1.434) {
    const list = props.map(U.fill), wb = start(ExcelJS);
    deals(wb, list, count(list), "Compare", fx); rentRolls(wb, list);
    return wb;
  }
  function fullModel(ExcelJS, prop, today, fx = 1.434) {
    const p = U.fill(prop), wb = start(ExcelJS);
    deals(wb, [p], count([p]), "Deal", fx); rentRolls(wb, [p]); tenYears(wb, p, today);
    return wb;
  }
  const api = { budget, fullModel, irr };
  if (typeof module !== "undefined") module.exports = api; else root.Workbook = api;
})(globalThis);
