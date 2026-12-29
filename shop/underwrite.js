/* Every calculation the page shows. No page code here, so tests can run it. Money is in dollars a year. */
(function (root) {
  const DEFAULTS = {
    exp: { tax: 0, ins: 0, maint: 0, util: 0, mgmtPct: 3, vacPct: 5, reserve: 0.5 },
    fin: { ltv: 65, rate: 6, amort: 25, term: 5, target: 1.25 },
    costs: { legal: null, reports: null, lenderPct: 1, titlePct: 0.5, repairs: 0, reserveMonths: 6 },
  };
  /** A Canadian buyer usually gets a smaller, dearer loan in the US. These are assumptions, not quotes. */
  const US_FIN = { ltv: 60, rate: 7 };
  const n = (v) => (Number.isFinite(+v) ? +v : 0);
  const fill = (p) => ({ ...p, tenants: p.tenants || [], ...Object.fromEntries(Object.entries(DEFAULTS).map(([k, d]) => [k, { ...d, ...(k === "fin" && p.country === "US" ? US_FIN : {}), ...(p[k] || {}) }])) });

  /** Canadian fixed-rate mortgages compound twice a year. US ones compound monthly. */
  const monthlyRate = (pct, us) => (us ? pct / 1200 : Math.pow(1 + pct / 200, 1 / 6) - 1);
  function payment(loan, pct, years, us) {
    const i = monthlyRate(pct, us), m = years * 12;
    return i ? (loan * i) / (1 - Math.pow(1 + i, -m)) : loan / m;
  }
  function balance(loan, pct, years, afterMonths, us) {
    const i = monthlyRate(pct, us), pay = payment(loan, pct, years, us), g = Math.pow(1 + i, afterMonths);
    return Math.max(0, loan * g - (i ? (pay * (g - 1)) / i : pay * afterMonths));
  }
  /** Years to clear the loan if every spare dollar goes to it. Null when income never beats the interest. */
  function sweepYears(loan, pct, noi, us) {
    const i = monthlyRate(pct, us), pay = noi / 12;
    if (loan <= 0) return 0;
    if (pay <= loan * i) return null;
    return (i ? -Math.log(1 - (loan * i) / pay) / Math.log(1 + i) : loan / pay) / 12;
  }
  /** Ontario land transfer tax for commercial property. Toronto charges a second one, not included. */
  function landTransferTax(price) {
    const bands = [[55000, 0.005], [250000, 0.01], [400000, 0.015], [Infinity, 0.02]];
    let tax = 0, from = 0;
    for (const [to, rate] of bands) { tax += Math.max(0, Math.min(price, to) - from) * rate; from = to; }
    return tax;
  }
  const defaultLegal = (price) => Math.max(8000, 0.0015 * price);
  const defaultReports = (price) => Math.max(12000, 0.001 * price);

  function income(p, change = {}) {
    const { exp } = p;
    const without = change.without, cut = 1 - (change.rentCut || 0);
    const rent = p.tenants.reduce((s, t, k) => s + (k === without ? 0 : n(t.rent) * cut), 0);
    const recov = p.tenants.reduce((s, t, k) => s + (k === without ? 0 : n(t.recov)), 0);
    const gross = rent + recov;
    const vacancy = (gross * n(exp.vacPct)) / 100;
    const collected = gross - vacancy;
    const fixed = n(exp.tax) + n(exp.ins) + n(exp.maint) + n(exp.util) + n(exp.reserve) * n(p.sf);
    const mgmt = (collected * n(exp.mgmtPct)) / 100;
    return { rent, recov, gross, vacancy, collected, fixed, mgmt, expenses: fixed + mgmt, noi: collected - fixed - mgmt };
  }

  function assess(raw, now = new Date()) {
    const p = fill(raw), { fin, costs } = p, price = n(p.price), us = p.country === "US";
    const inc = income(p), hasRent = inc.rent > 0, hasPrice = price > 0;
    const out = { inc, hasRent, hasPrice, estimate: p.tenants.some((t) => n(t.rent) && !["lease", "statement"].includes(t.basis)) };
    const annual = (loan, pct = n(fin.rate)) => 12 * payment(loan, pct, n(fin.amort), us);
    const perDollar = annual(1);
    if (hasRent) {
      out.maxLoan = Math.max(0, inc.noi / n(fin.target) / perDollar);
      out.maxPrice = n(fin.ltv) ? out.maxLoan / (n(fin.ltv) / 100) : null;
    }
    if (!hasPrice) return { ...out, state: "price" };

    const loan = (price * n(fin.ltv)) / 100, debt = annual(loan);
    const use = {
      "Down payment": price - loan,
      ...(us ? { "Title insurance and recording": (price * n(costs.titlePct)) / 100 } : { "Land transfer tax": landTransferTax(price) }),
      Legal: costs.legal ?? defaultLegal(price),
      "Environmental, building and appraisal reports": costs.reports ?? defaultReports(price),
      "Lender and mortgage broker fees": (loan * n(costs.lenderPct)) / 100,
      "Repairs at the start": n(costs.repairs),
      "Safety fund": (debt / 12) * n(costs.reserveMonths),
    };
    const cash = Object.values(use).reduce((a, b) => a + b, 0);
    const months = n(fin.term) * 12, left = balance(loan, n(fin.rate), n(fin.amort), months, us);
    Object.assign(out, {
      loan, debt, use, cash, hst: us ? 0 : price * 0.13, left, paidInTerm: loan - left,
      noiNeeded: n(fin.target) * debt,
      balances: Array.from({ length: n(fin.amort) + 1 }, (_, y) => balance(loan, n(fin.rate), n(fin.amort), y * 12, us)),
      totalInterest: debt * n(fin.amort) - loan,
    });
    if (!hasRent) return { ...out, state: "rent" };

    const dscr = (noi, d = debt) => (d ? noi / d : Infinity);
    const biggest = p.tenants.reduce((b, t, k) => (n(t.rent) > n(p.tenants[b]?.rent) ? k : b), 0);
    const worse = income(p, { without: biggest, rentCut: 0 });
    const cut = income(p, { rentCut: 0.1 });
    const high = annual(loan, n(fin.rate) + 2);
    // Rent that is under a signed lease, year by year, if nobody renews and no space is let again.
    const secured = Array.from({ length: 10 }, (_, y) => {
      const share = (t) => {
        if (!t.end) return 0;
        const left = (new Date(t.end + "T00:00") - now) / (365.25 * 864e5) - y;
        return Math.min(1, Math.max(0, left));
      };
      const got = p.tenants.reduce((s, t) => s + (n(t.rent) + n(t.recov)) * share(t), 0);
      return got * (1 - n(p.exp.mgmtPct) / 100) - inc.fixed;
    });
    const ratio = dscr(inc.noi);
    return {
      ...out, dscr: ratio, state: ratio >= n(fin.target) ? "pass" : ratio >= 1 ? "thin" : "fail",
      capRate: inc.noi / price, cashFlow: inc.noi - debt, cashReturn: cash ? (inc.noi - debt) / cash : null,
      debtYield: loan ? inc.noi / loan : null, breakEven: (inc.expenses + debt) / inc.gross,
      sweep: sweepYears(loan, n(fin.rate), inc.noi, us), secured,
      stress: [
        ["Interest rate is 2 points higher at renewal", dscr(inc.noi, high), inc.noi - high],
        ["Rents fall 10%", dscr(cut.noi), cut.noi - debt],
        [p.tenants.length > 1 ? `Largest tenant leaves (${p.tenants[biggest].tenant || "unnamed"})` : "The only tenant leaves", dscr(worse.noi), worse.noi - debt],
      ],
      unknownEnds: p.tenants.filter((t) => n(t.rent) && !t.end).length,
    };
  }

  /** Reads rows copied from a spreadsheet: tenant, size, yearly rent, recoveries, lease end. */
  function readRows(text) {
    const number = (s) => { const v = parseFloat(String(s ?? "").replace(/[$,\s]/g, "")); return Number.isFinite(v) ? v : null; };
    return text.trim().split(/\r?\n/).map((l) => (l.includes("\t") ? l.split("\t") : l.split(/,(?=(?:[^"]*"[^"]*")*[^"]*$)/)).map((c) => c.trim().replace(/^"|"$/g, "")))
      .filter((c) => c.length >= 3 && number(c[2]) != null)
      .map((c) => ({ tenant: c[0].slice(0, 80), sf: number(c[1]), rent: number(c[2]), recov: number(c[3]), end: /^\d{4}-\d\d-\d\d$/.test(c[4] || "") ? c[4] : null, basis: "statement" }));
  }

  const api = { DEFAULTS, fill, payment, balance, sweepYears, monthlyRate, landTransferTax, defaultLegal, defaultReports, income, assess, readRows };
  if (typeof module !== "undefined") module.exports = api;
  else root.Underwrite = api;
})(globalThis);
