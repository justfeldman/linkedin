/* The loop: find, screen, check with documents, decide, watch, and learn from the difference.
   It decides the next step for each property. It never contacts anyone and never makes an offer. */
(function (root) {
  const U = root.Underwrite || require("./underwrite.js");
  const RULES = { cash: null, maxPrice: 5000000, markets: "Hamilton, London, Kitchener, St. Catharines, Brantford", usdCad: 1.434, cut: 5, turn: 0, log: [] };
  const rules = (r) => ({ ...RULES, ...(r || {}) });
  const days = (from, to) => Math.round((Date.parse(to) - Date.parse(from)) / 864e5);
  const isUS = (p) => p.country === "US";
  const proven = (p) => { const t = (p.tenants || []).filter((x) => +x.rent); return t.length > 0 && t.every((x) => x.basis === "lease" || x.basis === "statement"); };
  const claimed = (p) => { const t = (p.tenants || []).filter((x) => +x.rent); return t.length > 0 && t.every((x) => x.basis === "listing"); };

  /** Keeps the advertised net income, so it can be compared with the real rent roll later. */
  function remember(p) { if (claimed(p)) p.claimedNoi = Math.round(U.income(U.fill(p)).noi); return p; }

  /** How much advertised income has to be cut. After two checked properties the engine uses what it found. */
  function learn(list, r) {
    const gaps = list.filter((p) => proven(p) && p.claimedNoi > 0).map((p) => 1 - U.income(U.fill(p)).noi / p.claimedNoi).sort((a, b) => a - b);
    const mid = gaps.length ? (gaps[Math.floor((gaps.length - 1) / 2)] + gaps[Math.ceil((gaps.length - 1) / 2)]) / 2 : 0;
    return gaps.length >= 2 ? { cut: Math.min(0.5, Math.max(0, mid)), from: gaps.length } : { cut: rules(r).cut / 100, from: gaps.length };
  }

  function step(p, r, cut, today) {
    r = rules(r);
    const a = U.assess(p, new Date(today + "T00:00")), f = U.fill(p), real = proven(p), keep = real ? 1 : 1 - cut;
    const cash = a.hasPrice ? a.cash * (isUS(p) ? r.usdCad : 1) : null;
    const s = { a, cash, real, dscr: a.dscr == null ? null : a.dscr * keep, offer: a.maxPrice ? Math.floor((a.maxPrice * keep) / 1000) * 1000 : null };
    const say = (stage, action, why, rank) => ({ ...s, stage, action, why, rank: rank + (p.risk && rank > 0 && rank < 6 ? 0.5 + (stage === "Verify" ? 1 : 0) : 0) });
    const waiting = p.asked ? days(p.asked, today) : null, c = p.check || {};
    const enough = s.offer && a.hasPrice && s.offer >= p.price;
    if (p.status === "Passed") return c.price && !c.done && c.listed !== false && s.offer && c.price <= s.offer
      ? say("Decide", "Look again", "The price came down to a level that works.", 1) : say("Watch", "Nothing now", "You passed on this. The loop keeps checking the price.", 9);
    if (c.listed === false && !c.done) return say("Screen", "Ask if it is sold", "The last check could not find it for sale.", 2);
    if (c.price && a.hasPrice && !c.done && Math.abs(c.price / p.price - 1) > 0.01) return say("Screen", "Confirm the new price", "The last check saw a different price.", 1);
    if (c.price && !a.hasPrice && !c.done) return say("Screen", "Confirm the price", "The last check found a price.", 1);
    if (r.cash && cash > r.cash) return say("Screen", "Too much cash needed", "It needs more cash than you have. Pass, or find a partner.", 8);
    const ask = (what) => (waiting == null ? ["Ask for the " + what, 4] : waiting >= 7 ? ["Follow up with the broker", 2] : ["Wait for the broker", 6]);
    if (!a.hasPrice || !a.hasRent) {
      const what = !a.hasPrice ? (a.hasRent ? "price" : "price and rent roll") : "rent roll", [t, k] = ask(what);
      return say("Screen", t, waiting == null ? `Without the ${what} there is no answer.` : `You asked ${waiting} ${waiting === 1 ? "day" : "days"} ago.`, k + 1);
    }
    if (!s.offer || s.offer < 0.8 * p.price) return say("Decide", "Pass at this price", s.offer ? "The price must fall by more than 20% to pass the lender test." : "The income does not cover the costs.", 7);
    if (!real) { const [t, k] = ask("leases and rent roll"); return say("Verify", t, waiting == null ? (enough ? "It passes even after we cut the advertised income." : "It is close enough to be worth checking.") : `You asked ${waiting} ${waiting === 1 ? "day" : "days"} ago.`, k - (enough ? 1 : 0)); }
    return enough ? say("Decide", "Ready for an offer", "The checked rent passes the lender test at the asking price.", 0) : say("Decide", "Offer below the asking price", "The checked rent supports a lower price.", 1);
  }

  /** yes, no or null when we do not know. */
  function checks(p, s) {
    const a = s.a, f = U.fill(p), rents = f.tenants.filter((t) => +t.rent), top = Math.max(0, ...rents.map((t) => +t.rent)), known = a.dscr != null;
    const lump = rents.some((t) => /^all /i.test(t.tenant || ""));
    return [
      ["No serious risk noted", p.risk ? false : null],
      ["Coverage passes the lender test", known ? s.dscr >= f.fin.target : null],
      ["Still covers the loan if the rate rises 2 points", known ? a.stress[0][1] * (s.dscr / a.dscr) >= 1 : null],
      ["No tenant pays more than half the rent", known && !lump ? top <= a.inc.rent / 2 : null],
      ["Signed rent covers the loan until it renews", known && !a.unknownEnds ? a.secured.slice(0, Math.min(10, f.fin.term)).every((v) => v >= a.debt) : null],
      ["Rent is proven by a rent roll or leases", rents.length ? s.real : null],
    ];
  }

  /** The next things to look up: active ones each week, passed ones each month, oldest first. */
  const due = (list, today, max = 3) => list.filter((p) => !p.check?.on || days(p.check.on, today) >= (p.status === "Passed" ? 30 : 7))
    .sort((x, y) => (x.check?.on || "").localeCompare(y.check?.on || "")).slice(0, max);
  const market = (r) => { r = rules(r); const m = String(r.markets).split(",").map((x) => x.trim()).filter(Boolean); return m.length ? m[r.turn % m.length] : null; };
  const plain = (s) => String(s || "").toLowerCase().replace(/\b(street|road|avenue|drive|boulevard|unit|east|west|north|south)\b/g, (w) => ({ street: "st", road: "rd", avenue: "ave", drive: "dr", boulevard: "blvd", unit: "", east: "e", west: "w", north: "n", south: "s" })[w]).replace(/[^a-z0-9]/g, "");
  const known = (list, x) => list.some((p) => (x.link && p.link === x.link) || (plain(p.name) && plain(p.name) === plain(x.name) && (!p.city || !x.city || plain(p.city) === plain(x.city))));

  /** A page of search results or a category page is not a property's own page. */
  const ownPage = (u) => /^https:\/\//.test(u || "") && !/\/search\/|\/b-[a-z]|\/k0[a-z]?\d|\/(for-sale|commercial|real-estate|investment|listings?|properties)\/?$/i.test(u.split("?")[0]);
  /** Everything worth opening to see a property, and a map when there is a street number. */
  function places(p) {
    const seen = new Set(), out = [];
    for (const x of [...(p.links || []), { label: "Listing", url: p.link }]) if (x && /^https:\/\//.test(x.url || "") && !(p.broken || []).includes(x.url) && !seen.has(x.url) && seen.add(x.url)) out.push({ label: x.label || "Listing", url: x.url });
    if (/\d/.test(p.name || "") && p.city) out.push({ label: "Map and street photos", url: "https://www.google.com/maps/search/?api=1&query=" + encodeURIComponent(p.name.split(/, (?=\d)/).pop().replace(/ \(.*\)/, "") + ", " + p.city + (isUS(p) ? "" : ", Ontario")) });
    if (p.name && p.city) out.push({ label: "Search the web", url: "https://www.google.com/search?q=" + encodeURIComponent(`${p.name.replace(/ \(.*\)/, "")} ${p.city} commercial for sale`) });
    return out;
  }

  const api = { ownPage, places, RULES, rules, remember, learn, step, checks, due, market, known, proven, isUS };
  if (typeof module !== "undefined") module.exports = api; else root.Engine = api;
})(globalThis);
