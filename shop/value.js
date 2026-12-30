/* The market model. It keeps three things apart:
   - market data: what happened (approved sales, leases) and what people ask or claim. Only this makes the benchmarks.
   - our judgment: values we set. They can move a working estimate a little. They never enter a benchmark and never prove themselves.
   - accuracy: our values, and the model, against real sales that came later.
   Sales that wait for approval count for nothing. */
(function (root) {
  const U = root.Underwrite || require("./underwrite.js");
  const TORONTO = /^(toronto|burlington|oakville|mississauga|milton|brampton|vaughan|markham|richmond hill|pickering|ajax|whitby|oshawa|halton hills|georgetown|newmarket|aurora)$/i;
  const WEIGHTS = { income: 50, sales: 35, cost: 15 };
  /** What one piece of evidence counts for, before distance, size and age. */
  const TRUST = { proof: 1, reported: 0.7, asking: 0.4, claim: 0.4, ours: 0.2 };
  const WORDS = { proof: "confirmed", reported: "approved report", asking: "asking", claim: "claimed in a listing", ours: "our own value" };
  /** What it costs to build again, for each square foot. Starting guesses, not quotes. Industrial is the middle of a published $75 to $180 range. */
  const BUILD = { retail: 300, office: 325, industrial: 130 }, LOSS = 30;

  /** retail, office, industrial or land, from the words in the type. */
  const kind = (p) => { const t = String(p.type || "").toLowerCase(); return /\bland\b/.test(t) ? "land" : /industrial|warehouse/.test(t) ? "industrial" : /office|medical/.test(t) && !/shop|plaza|retail/.test(t) ? "office" : "retail"; };
  /** One tenant or several. Null when we cannot tell. */
  const many = (p) => { const t = `${p.type || ""} ${p.name || ""}`.toLowerCase(); return /plaza|several|units\b.*shops|strip|tenants/.test(t) ? true : /one tenant|\bunit\b|restaurant/.test(t) || (p.tenants || []).filter((x) => +x.rent && !/^all /i.test(x.tenant || "")).length === 1 ? false : null; };
  /** Years left on the income, weighted by rent. Null when no lease end is known. */
  const lease = (p, today) => { let a = 0, b = 0; for (const t of p.tenants || []) if (+t.rent && t.end) { a += t.rent * Math.max(0, (Date.parse(t.end) - Date.parse(today)) / 31557600000); b += +t.rent; } return b ? a / b : null; };
  /** The kind of place: by the water, an old main street, or a road for cars. */
  const setting = (x) => { const t = `${x.type || ""} ${x.name || ""}`.toLowerCase(), a = area(x); return /waterfront|lakeshore/.test(t) ? "waterfront" : /downtown/.test(a) || /brant st|king st|james st/.test(t) ? "main street" : /service|harvester|walkers|plains|fairview|barton|speers/.test(t) ? "busy road" : null; };
  const region = (x) => (TORONTO.test(x.city || "") || /^(hamilton|stoney creek|ancaster|dundas|grimsby)$/i.test(x.city || "") ? "west end of the lake" : x.city);
  const nation = (p) => (p.country === "US" ? "US" : "CA");
  const km = (a, b) => Math.hypot((a.lon - b.lon) * 111.32 * Math.cos((a.lat * Math.PI) / 180), (a.lat - b.lat) * 110.57);
  const middle = (list) => { const a = list.filter((v) => Number.isFinite(v)).sort((x, y) => x - y), m = a.length >> 1; return a.length ? (a.length % 2 ? a[m] : (a[m - 1] + a[m]) / 2) : null; };
  const proven = (p) => { const t = (p.tenants || []).filter((x) => +x.rent); return t.length > 0 && t.every((x) => x.basis === "lease" || x.basis === "statement"); };
  const last = (p) => (p.calls || []).at(-1) || null;

  /** The published cap rate that fits this building. Far-off surveys are marked as a stand-in. Null when there is none. */
  function guide(p, caps) {
    if (nation(p) === "US" || kind(p) === "land") return null;
    const city = String(p.city || "").trim(), k = kind(p), own = TORONTO.test(city) ? "Toronto area" : /kitchener|waterloo|cambridge/i.test(city) ? "Kitchener-Waterloo" : /^london$/i.test(city) ? "London" : null;
    const rows = (caps || []).filter((c) => c.main && c.kind === k), mid = (c) => (c.low + c.high) / 2, hit = rows.find((c) => c.market === own);
    if (hit) return { cap: mid(hit), low: hit.low, high: hit.high, text: `${hit.market}, ${hit.name.toLowerCase()}, ${hit.source}`, near: true };
    const other = own === "Toronto area" ? [] : rows.filter((c) => c.market !== "Toronto area"); if (!other.length) return null;
    return { cap: other.reduce((s, c) => s + mid(c), 0) / other.length, low: Math.min(...other.map((c) => c.low)), high: Math.max(...other.map((c) => c.high)), text: `${other.map((c) => c.market).join(" and ")} used as a stand-in, ${other[0].source}`, near: false };
  }

  /** Reads "2026-12-23", "2026-Q3" or "2026" and gives years since then. */
  function age(on, today) { const m = String(on || "").match(/^(\d{4})(?:-Q(\d)|-(\d\d)(?:-(\d\d))?)?/); if (!m) return null; return Math.max(0, (Date.parse(today) - Date.UTC(+m[1], m[2] ? m[2] * 3 - 2 : m[3] ? m[3] - 1 : 6, +m[4] || 15)) / 31557600000); }

  /** Builds the evidence once. data: props, sales, rents, caps, test (a cap rate that replaces the learned one), weights, today. */
  function model(data) {
    const today = data.today || new Date().toISOString().slice(0, 10), E = { psf: [], cap: [], rent: [] }, pairs = [], scores = [];
    const add = (list, x, v, trust, more = {}) => { if (Number.isFinite(v) && v > 0 && x.lat != null) E[list].push({ id: x.id || x.name, name: x.name, city: x.city, kind: kind(x), many: x.many ?? many(x), setting: setting(x), area: area(x), region: region(x), left: lease(x, today), shape: x.build?.state || null, nation: nation(x), lat: x.lat, lon: x.lon, sf: +x.sf || null, risk: !!x.risk || x.exact === false, v, trust, on: x.on || x.added || null, old: age(x.on || x.added, today), source: x.source || x.link || null, ...more }); };
    for (const s of data.sales || []) {
      if (!s.price || !["confirmed", "reported"].includes(s.state)) continue; const t = s.state === "confirmed" ? "proof" : "reported"; if (s.sf) add("psf", s, s.price / s.sf, t, { price: s.price });
      if (s.noi > 0) add("cap", s, (s.noi / s.price) * 100, t); if (s.asked > 0) pairs.push(s.price / s.asked);
    }
    for (const r of data.rents || []) add("rent", { ...r, id: r.id || r.name }, r.psf, r.state === "confirmed" ? "proof" : /asking/i.test(r.basis || "") ? "asking" : "claim");
    for (const p of data.props || []) {
      const inc = U.income(U.fill(p)), live = p.status !== "Passed" && !p.sale, k = last(p), real = proven(p); const early = p.sale ? (p.calls || []).filter((c) => !p.sale.on || c.on < p.sale.on).at(-1) : null;
      if (live && p.price && p.sf && kind(p) !== "land") add("psf", p, p.price / p.sf, "asking", { price: p.price });
      if (live && p.price && inc.rent > 0 && inc.noi > 0 && inc.noi / p.price < 0.15) add("cap", p, (inc.noi / p.price) * 100, "asking");
      if (inc.rent > 0 && p.sf && !(data.rents || []).some((r) => r.of === p.id)) add("rent", p, inc.rent / p.sf, real ? "proof" : "claim");
      if (k?.value > 0 && p.sf && !p.sale) add("psf", p, k.value / p.sf, "ours", { on: k.on, old: age(k.on, today), price: k.value });
      if (k?.cap > 0 && !p.sale) add("cap", p, +k.cap, "ours", { on: k.on, old: age(k.on, today) });
      if (p.sale?.price > 0 && early) scores.push({ id: p.id, name: p.name, on: p.sale.on, set: early.on, ours: early.value, model: early.model, real: p.sale.price, sf: +p.sf || null, noi: early.noi || null, realNoi: +p.sale.noi || null, cap: early.cap || null, realCap: p.sale.noi > 0 ? (p.sale.noi / p.sale.price) * 100 : null, ways: early.ways || {} });
    }
    const out = { ...data, today, E, pairs, scores };
    /** Asking prices are cut only after three buildings showed us both their asking price and their sale price. */
    out.cut = pairs.length >= 3 ? Math.min(1, Math.max(0.6, middle(pairs))) : 1;
    /** After five results, the methods that came closest to real prices count more. */
    out.w = { ...WEIGHTS, ...data.weights }; out.learnedWays = false;
    if (scores.length >= 5 && !data.weights) { const miss = {}; for (const n of Object.keys(WEIGHTS)) { const e = scores.filter((s) => s.ways[n] > 0).map((s) => Math.abs(s.ways[n] / s.real - 1)); if (e.length >= 3) miss[n] = middle(e); }
      if (Object.keys(miss).length > 1) { const inv = Object.fromEntries(Object.entries(miss).map(([n, e]) => [n, WEIGHTS[n] / (e + 0.1)])), sum = Object.values(inv).reduce((a, b) => a + b, 0), pool = Object.keys(miss).reduce((s, n) => s + WEIGHTS[n], 0); for (const n in inv) out.w[n] = Math.round((inv[n] / sum) * pool); out.learnedWays = true; } }
    /** How far our own values usually land from the real price. Shown, never applied silently. */
    out.bias = scores.length ? middle(scores.map((s) => s.ours / s.real - 1)) : null;
    return out;
  }

  /** How much one piece of evidence says about one building, and why. Each part is 0 to 1 and they are multiplied. Nothing stops at a city line. */
  function match(p, x, what, today) {
    const d = km(p, x), sf = +p.sf || null, mine = many(p), left = lease(p, today), put = setting(p), shape = p.build?.state || null, f = {};
    f.place = x.area === area(p) ? 1 : x.city === p.city ? 0.8 : x.region === region(p) ? 0.55 : 0.3;
    f.distance = 1 / (1 + (d / 5) ** 1.4);
    f.size = 1 / (1 + (sf && x.sf ? Math.abs(Math.log(x.sf / sf)) : 0.7));
    f.tenants = mine == null || x.many == null ? 0.75 : mine === x.many ? 1 : 0.25;
    f.lease = left == null || x.left == null ? 0.9 : 1 / (1 + Math.abs(left - x.left) / 10);
    f.setting = put && x.setting ? (put === x.setting ? 1 : 0.7) : 0.85;
    f.condition = shape && x.shape ? (shape === x.shape ? 1 : 0.6) : 0.9;
    f.age = 0.5 ** ((x.old ?? 2) / 3);
    f.trust = TRUST[x.trust] * (x.risk ? 0.5 : 1);
    return { km: d, factors: f, weight: Object.values(f).reduce((a, b) => a * b, 1) };
  }
  const REASON = { place: ["same area", "another area"], distance: ["very close", "far away"], size: ["similar size", "different size"], tenants: ["same kind of tenants", "different kind of tenants"], lease: ["similar lease length", "different lease length"], setting: ["same setting", "different setting"], condition: ["same condition", "different condition"], age: ["recent", "old"], trust: ["confirmed", "only a claim or a judgment"] };
  /** The two or three reasons that matter most, in words. */
  const why = (f) => { const e = Object.entries(f), low = e.filter(([, v]) => v < 0.6).sort((a, b) => a[1] - b[1]).slice(0, 2), high = e.filter(([, v]) => v >= 0.95).slice(0, 2); return [...high.map(([k]) => REASON[k][0]), ...low.map(([k]) => REASON[k][1])].join(", "); };
  /** Evidence for one building and one measure, best first. The kind of building must match: a shed next door says nothing about a shop. */
  function evidence(p, m, what, ours = true) {
    if (p.lat == null) return []; const k = kind(p), skip = new Set(p.skip || []);
    return m.E[what].filter((x) => x.id !== p.id && x.of !== p.id && x.kind === k && x.nation === nation(p) && (ours || x.trust !== "ours")).map((x) => ({ ...x, ...match(p, x, what, m.today), v: x.trust === "asking" && what === "psf" ? x.v * m.cut : x.v, used: !skip.has(x.id) }))
      .filter((x) => x.weight >= 0.008 && x.km < 60).sort((a, b) => b.weight - a.weight).slice(0, 7);
  }
  /** Keeps our own values to at most half the weight of the outside evidence. */
  function settle(list, prior) {
    const on = list.filter((x) => x.used), out = on.filter((x) => x.trust !== "ours").reduce((s, x) => s + x.weight, 0) + (prior?.weight || 0), own = on.filter((x) => x.trust === "ours").reduce((s, x) => s + x.weight, 0);
    if (out > 0 && own > out / 2) on.forEach((x) => { if (x.trust === "ours") x.weight *= out / 2 / own; });
    const all = prior ? [...on, prior] : on, sum = all.reduce((s, x) => s + x.weight, 0); return sum ? { v: all.reduce((s, x) => s + x.v * x.weight, 0) / sum, sum } : null;
  }
  const count = (n, one, more) => (n ? `${n} ${n === 1 ? one : more}` : "");
  const tell = (list, thing = "price") => { const c = (t) => list.filter((x) => x.used && x.trust === t).length; return [count(c("proof"), "confirmed fact", "confirmed facts"), count(c("reported"), "report", "reports"), count(c("asking"), `asking ${thing}`, `asking ${thing}s`), count(c("claim"), "claim", "claims"), count(c("ours"), "value of our own", "values of our own")].filter(Boolean).join(", ") || "nothing similar nearby"; };

  /** Every value and benchmark at this moment, to compare before and after a change. */
  function snap(m) { return { props: new Map((m.props || []).map((p) => { const t = three(p, m); return [p.id, { v: t.combined, m: three(p, m, false).combined, trust: t.combined ? t.trust : "None" }]; })), areas: new Map(areas(m).map((a) => [a.name + "|" + a.kind, { psf: a.bench.psf, cap: a.bench.cap, rent: a.bench.rent, level: a.bench.level, facts: a.bench.facts }])) }; }
  /** Who was changed by one event, by how much, and why. */
  function influence(a, b, m, source) {
    const far = (x, y) => (x && y ? y / x - 1 : 0), props = [];
    for (const [id, now] of b.props) { const old = a.props.get(id); if (id === source || !old?.v || !now.v || Math.abs(far(old.v, now.v)) < 0.001) continue; const p = m.props.find((x) => x.id === id), t = three(p, m), x = [...t.comps, ...t.capList, ...t.rents].find((x) => x.id === source || x.of === source); props.push({ id, name: p.name, from: Math.round(old.v), to: Math.round(now.v), by: far(old.v, now.v), trust: [old.trust, now.trust], market: [old.m && Math.round(old.m), now.m && Math.round(now.m)], why: x ? why(x.factors) : "it uses evidence that changed", factors: x ? Object.fromEntries(Object.entries(x.factors).map(([k, v]) => [k, +v.toFixed(2)])) : null, weight: x ? +x.weight.toFixed(4) : null, km: x ? +x.km.toFixed(1) : null }); }
    const areas_ = []; for (const [k, now] of b.areas) { const old = a.areas.get(k) || {}; for (const w of ["psf", "cap", "rent"]) if (now[w] && (!old[w] || Math.abs(far(old[w], now[w])) >= 0.001)) areas_.push({ area: k.split("|")[0], kind: k.split("|")[1], what: w, from: old[w] ? +old[w].toFixed(2) : null, to: +now[w].toFixed(2), level: [old.level || "None", now.level] }); }
    return { props: props.sort((x, y) => Math.abs(y.by) - Math.abs(x.by)).slice(0, 12), count: props.length, areas: areas_ };
  }

  /** The three ways to value a building, and one combined figure from the ones that work. */
  function three(p, m, ours = true) {
    const f = U.fill(p), inc = U.income(f), k = kind(p), land = k === "land", price = +p.price || null, sf = +p.sf || null, g = guide(p, m.caps);
    const capList = land ? [] : evidence(p, m, "cap", ours), prior = g ? { v: g.cap, weight: g.near ? 1.2 : 0.6, name: g.text, trust: "survey", used: true } : null, learned = settle(capList, prior);
    const cap = land ? null : m.test || learned?.v || null;
    const comps = land ? [] : evidence(p, m, "psf", ours), per = settle(comps), rents = land || inc.rent > 0 ? [] : evidence(p, m, "rent", ours), rentPer = settle(rents);
    const real = inc.rent > 0, keep = (1 - f.exp.vacPct / 100) * (1 - f.exp.mgmtPct / 100), guess = !real && rentPer && sf ? rentPer.v * sf * keep - f.exp.reserve * sf : null;
    const noi = real ? inc.noi : guess, income = noi > 0 && cap ? (noi / cap) * 100 : null, sales = per && sf ? per.v * sf : null;
    const b = p.build || {}, unit = /\bunits?\b/i.test(`${p.type || ""} ${p.name || ""}`), buildPsf = +b.buildPsf || BUILD[k] || null, loss = b.loss == null ? LOSS : +b.loss, ground = +b.landSf > 0 && +b.landPsf > 0 ? b.landSf * b.landPsf : null, shell = sf && buildPsf ? sf * buildPsf * (1 - loss / 100) : null, cost = !unit && ground && shell ? ground + shell : null;
    const v = { income, sales, cost }, w = { ...m.w }; if (!real) w.income /= 2;
    const parts = ["income", "sales", "cost"].filter((n) => v[n] > 0 && w[n] > 0), sum = parts.reduce((s, n) => s + w[n], 0), vals = parts.map((n) => v[n]), combined = sum ? parts.reduce((s, n) => s + v[n] * w[n], 0) / sum : null, call = ours ? last(p) : null, worth = call?.value || combined;
    /** The likely range: how far the evidence spreads, and half a point of cap rate each way. */
    const near = comps.filter((x) => x.used).sort((a, b) => a.v - b.v), total = near.reduce((s, x) => s + x.weight, 0), at = (q) => { let t = 0; for (const x of near) { t += x.weight; if (t >= total * q) return x.v; } return near.at(-1)?.v; };
    const ends = [...(sales ? near.length < 3 ? [sales * 0.8, sales * 1.2] : [at(0.2) * sf, at(0.8) * sf] : []), ...(income ? [(noi / (cap + 0.5)) * 100, (noi / Math.max(1, cap - 0.5)) * 100] : []), ...(cost ? [cost * 0.85, cost * 1.15] : [])];
    /** 0 to 3: how much to trust the figure. Real sales, a real rent roll and agreement between the ways each add one. */
    const facts = comps.filter((x) => x.used && (x.trust === "proof" || x.trust === "reported")), pull = facts.reduce((s, x) => s + x.weight, 0), agree = real && pull > 0.12 && vals.length > 1 && Math.max(...vals) / Math.min(...vals) < 1.3;
    const sure = combined ? (facts.length >= 3 && pull > 0.4 ? 1 : 0) + (proven(p) ? 1 : 0) + (agree ? 1 : 0) : 0;
    return { price, sf, noi, guess: !real && guess != null, cap, guide: g, prior, capList, comps, compPsf: per?.v ?? null, rents, rentGuess: rentPer?.v ?? null, income, sales, cost, unit, land: ground, buildPsf, loss, shell, parts, w, combined, low: ends.length ? Math.min(...ends) : null, high: ends.length ? Math.max(...ends) : null, facts: facts.length, call, worth,
      over: worth && price ? price / worth - 1 : null, psf: price && sf && !land ? price / sf : null, asks: real && price && inc.noi > 0 ? (inc.noi / price) * 100 : null, rentPsf: real && sf ? inc.rent / sf : null, sure, trust: ["Weak", "Fair", "Good", "Strong"][sure], says: tell(comps) };
  }

  /** The places a property belongs to, from big to small. */
  function area(x) {
    if (!/^burlington$/i.test(x.city || "")) return x.city || "Unknown";
    if (x.lat == null || x.exact === false) return "Burlington, address unknown";
    const { lat, lon } = x;
    if (lon > -79.812 && lon < -79.785 && lat < 43.333) return "Burlington: downtown";
    if (/service|harvester|walkers|mainway|morris/i.test(x.name || x.street || "")) return "Burlington: highway strip";
    return lon < -79.812 ? "Burlington: Plains Road and west" : lon > -79.76 ? "Burlington: east end" : "Burlington: middle";
  }
  const places = (x) => [nation(x) === "US" ? "United States" : "Canada", nation(x) === "US" ? (String(x.city).match(/,\s*([A-Z]{2})$/) || [])[1] : "Ontario", x.city, area(x)].filter((v, i, a) => v && a.indexOf(v) === i);

  /** The benchmark for one area and one kind of building. Market data only: our own values are left out. */
  function bench(name, k, m, caps) {
    const own = (what) => m.E[what].filter((x) => x.area === name && x.kind === k && x.trust !== "ours").map((x) => ({ ...x, used: true, v: x.trust === "asking" && what === "psf" ? x.v * m.cut : x.v, weight: TRUST[x.trust] * 0.5 ** ((x.old ?? 2) / 3) * (x.risk ? 0.5 : 1) })).sort((a, b) => b.weight - a.weight);
    const g = guide({ city: name.split(":")[0].split(",")[0], type: k === "retail" ? "shop" : k, country: /, [A-Z]{2}$/.test(name) ? "US" : "CA" }, caps), psf = own("psf"), cap = own("cap"), rent = own("rent"), facts = psf.filter((x) => x.trust === "proof" || x.trust === "reported").length;
    return { psf: settle(psf)?.v ?? null, cap: settle(cap, g ? { v: g.cap, weight: g.near ? 1.2 : 0.6, trust: "survey", used: true } : null)?.v ?? null, rent: settle(rent)?.v ?? null, list: { psf, cap, rent }, facts, level: facts >= 5 ? "Good" : facts >= 2 ? "Fair" : "Weak" };
  }
  /** Tests the model on approved sales. Each one is valued using only outside evidence dated before it. Our own values are not used. */
  function backtest(data) {
    const start = (on) => { const m = String(on || "").match(/^(\d{4})(?:-Q(\d)|-(\d\d)(?:-(\d\d))?)?/); return m ? `${m[1]}-${String(m[2] ? m[2] * 3 - 2 : +(m[3] || 1)).padStart(2, "0")}-${m[4] || "01"}` : null; }, end = (on) => { const m = String(on || "").match(/^(\d{4})(?:-Q(\d)|-(\d\d)(?:-(\d\d))?)?/); return m ? `${m[1]}-${String(m[2] ? m[2] * 3 : +(m[3] || 12)).padStart(2, "0")}-${m[4] || "31"}` : null; };
    return (data.sales || []).filter((s) => ["confirmed", "reported"].includes(s.state) && s.price && s.sf && start(s.on)).map((s) => {
      const day = start(s.on), before = (d) => { const e = end(d); return e && e < day; }, same = (x) => x.id === s.id || (x.lat != null && s.lat != null && plain(x.name) === plain(s.name));
      const m = model({ sales: data.sales.filter((x) => !same(x) && before(x.on)), props: (data.props || []).filter((x) => !same(x) && before(x.added)).map(({ calls, ...x }) => x), rents: [], caps: [], today: day, weights: WEIGHTS });
      const list = evidence({ ...s, calls: null }, m, "psf", false), g = settle(list); return { id: s.id, name: s.name, on: s.on, real: s.price / s.sf, guess: g?.v ?? null, from: list.length, miss: g ? g.v / (s.price / s.sf) - 1 : null };
    });
  }

  /** What a set of listings, sales and rents says about its area. */
  function profile({ props = [], sales = [], rents = [] }, m) {
    sales = sales.filter((s) => s.state === "confirmed" || s.state === "reported");
    const v = props.map((p) => three(p, m)), live = props.filter((p) => p.status !== "Passed" && !p.sale), got = middle(sales.map((s) => (s.price && s.sf ? s.price / s.sf : NaN))), ask = middle(v.map((x) => x.psf)), facts = sales.filter((s) => s.state === "confirmed" || s.state === "reported").length + props.filter(proven).length;
    const days = [...sales.map((s) => s.on), ...props.map((p) => p.added)].filter((d) => /^\d{4}-\d\d-\d\d/.test(d || "")).sort();
    return { forSale: live.length, ask, sold: sales.length, got, spread: ask && got ? ask / got - 1 : null, rent: middle([...rents.map((r) => r.psf), ...v.map((x) => x.rentPsf)]), asks: middle(v.map((x) => x.asks)), cap: middle(v.map((x) => x.cap)), size: middle([...props, ...sales].map((x) => +x.sf || NaN)), volume: sales.reduce((s, x) => s + (+x.price || 0), 0), facts, all: props.length + sales.length + rents.length, newest: days.at(-1) || null };
  }
  /** Every area, split by kind of building, so an industrial sale never changes a shop's figures. */
  function areas(m) {
    const out = new Map(), good = (m.sales || []).filter((s) => s.state === "confirmed" || s.state === "reported");
    for (const [k, list] of [["props", m.props], ["sales", good], ["rents", m.rents]]) for (const x of list || []) { const n = area(x), t = kind(x), key = n + "|" + t, a = out.get(key) || { name: n, kind: t, props: [], sales: [], rents: [] }; a[k].push(x); out.set(key, a); }
    return [...out.values()].map((a) => ({ ...a, ...profile(a, m), bench: bench(a.name, a.kind, m, m.caps) })).sort((a, b) => b.all - a.all);
  }

  const SHORT = { street: "st", road: "rd", avenue: "ave", drive: "dr", boulevard: "blvd", crescent: "cres", court: "crt", north: "n", south: "s", east: "e", west: "w", lane: "ln", highway: "hwy" };
  const plain = (s) => String(s || "").toLowerCase().replace(/['’.]/g, "").replace(/[^a-z0-9]+/g, " ").trim().split(" ").map((w) => SHORT[w] || w).join(" ");
  /** Finds a street address in a street map file. Null when no close number is known. */
  function locate(name, map) {
    const t = plain(name).match(/(?:^| )(\d{1,5}) (?!\d)(.+)/); if (!t || !map?.address) return null; let best = null;
    for (const [street, a] of Object.entries(map.address)) { const s = plain(street); if (!(t[2] + " ").startsWith(s + " ") || (best && best.s.length >= s.length)) continue;
      let at = null; for (let i = 0; i < a.length; i += 3) { const d = Math.abs(a[i] - t[1]) + (a[i] % 2 === t[1] % 2 ? 0 : 1); if (!at || d < at.d) at = { d, lon: a[i + 1], lat: a[i + 2] }; } best = { s, ...at }; }
    return best && best.d <= 80 ? { lon: best.lon, lat: best.lat } : null;
  }
  const api = { snap, influence, bench, backtest, why, match, lease, setting, TRUST, WORDS, WEIGHTS, BUILD, LOSS, kind, many, guide, age, model, evidence, three, tell, area, places, areas, profile, proven, last, km, middle, plain, locate };
  if (typeof module !== "undefined") module.exports = api; else root.Value = api;
})(globalThis);
