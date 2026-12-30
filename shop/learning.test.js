/* The whole learning loop, step by step. The test property and its sales are made up. They exist only in this test and are never saved. */
const { test, before } = require("node:test"), assert = require("node:assert/strict"), path = require("path"), Excel = require("exceljs"), Book = require("./book.js"), V = require("./value.js");
const today = "2026-12-30"; let real;
before(async () => { const wb = new Excel.Workbook(); await wb.xlsx.readFile(path.join(__dirname, "data/properties.xlsx")); real = Book.read(wb); });
const copy = () => { const d = structuredClone(real); return { ...d, props: d.properties }; }, M = (d) => V.model({ ...d, today }), at = (d, id) => d.props.find((p) => p.id === id);
const NEW = { id: "test-brant", name: "430 Brant St", city: "Burlington", type: "Shop building", price: 2000000, sf: 4000, lat: 43.3262, lon: -79.7985, exact: true, status: "Looking", added: today, tenants: [{ tenant: "Test shop", sf: 4000, rent: 120000, recov: 0, end: "2031-12-31", basis: "lease" }] };
const SALE = { id: "test-sale", name: "440 Brant St", city: "Burlington", type: "Shop building", price: 2100000, sf: 4200, on: "2026-11-15", lat: 43.3264, lon: -79.7988, state: "pending" };
const downtown = (m, k = "retail") => V.areas(m).find((a) => a.name === "Burlington: downtown" && a.kind === k)?.bench;
const show = (t, o) => process.env.SHOW && console.log("\n" + t + "\n" + JSON.stringify(o, null, 1));

test("1. a new property with a signed lease enters its area and gets three-way figures", () => {
  const d = copy(); d.props.push(structuredClone(NEW)); const m = M(d), t = V.three(at(d, NEW.id), m);
  assert.ok(t.income > 0 && t.sales > 0 && t.low <= t.combined && t.high >= t.combined); assert.equal(V.area(NEW), "Burlington: downtown");
  assert.equal(m.E.rent.find((x) => x.id === NEW.id).trust, "proof"); show("1", { sales: t.sales, income: t.income, range: [t.low, t.high], trust: t.trust });
});
test("2. a sale that waits for approval changes nothing", () => {
  const d = copy(); d.props.push(structuredClone(NEW)); const a = V.snap(M(d)); d.sales.push({ ...SALE }); const b = V.snap(M(d)); assert.deepEqual(b, a);
  d.sales.at(-1).state = "rejected"; assert.deepEqual(V.snap(M(d)), a); d.sales.at(-1).state = "superseded"; assert.deepEqual(V.snap(M(d)), a);
});
test("3. approval changes the right benchmarks only, and says which", () => {
  const d = copy(); d.props.push(structuredClone(NEW)); const a = V.snap(M(d)); d.sales.push({ ...SALE, state: "confirmed" }); const m = M(d), i = V.influence(a, V.snap(m), m, SALE.id);
  assert.deepEqual(i.areas.map((x) => [x.area, x.kind, x.what]), [["Burlington: downtown", "retail", "psf"]]);
  assert.ok(Math.abs(i.areas[0].to - 500) < Math.abs(i.areas[0].from - 500)); assert.ok(i.props.length > 0 && i.props.every((x) => V.kind(at(d, x.id)) === "retail")); show("3", i);
});
test("4. our own value moves working estimates but never a benchmark, a market-only value or a backtest", () => {
  const d = copy(); d.props.push(structuredClone(NEW)); const m0 = M(d), a = V.snap(m0), b0 = V.backtest(d); at(d, NEW.id).calls = [{ on: today, value: 6000000, cap: 9 }]; const m = M(d), b = V.snap(m), i = V.influence(a, b, m, NEW.id);
  assert.deepEqual(b.areas, a.areas); assert.deepEqual(i.areas, []); assert.ok(i.props.length > 0); for (const [id, x] of b.props) assert.equal(x.m, a.props.get(id).m);
  assert.equal(b.props.get(NEW.id).v, a.props.get(NEW.id).v, "a value is never evidence for itself"); assert.deepEqual(V.backtest(d), b0); show("4", i);
  for (const p of d.props) { const e = V.three(p, m).comps, own = e.filter((x) => x.trust === "ours").reduce((s, x) => s + x.weight, 0), out = e.filter((x) => x.trust !== "ours").reduce((s, x) => s + x.weight, 0); if (out) assert.ok(own <= out / 2 + 1e-9); }
});
test("5. the effect on neighbours fades with distance and difference, with no jump at a city line", () => {
  const d = copy(), m = M({ ...d, sales: [{ ...SALE, state: "confirmed" }] }), src = m.E.psf.find((x) => x.id === SALE.id), base = { ...NEW, tenants: [], name: "Test", type: "Shop building" };
  const w = (o) => V.match({ ...base, ...o }, src, "psf", today).weight;
  assert.ok(w({}) > w({ lon: -79.83 }) && w({ lon: -79.83 }) > w({ city: "Oakville", lat: 43.446, lon: -79.667 }) && w({ city: "Oakville", lat: 43.446, lon: -79.667 }) > 0); assert.ok(w({}) > w({ sf: 40000 }));
  const one = { ...src, many: false }; assert.ok(V.match({ ...base, type: "Shop unit" }, one, "psf", today).weight > 3 * V.match({ ...base, type: "Plaza" }, one, "psf", today).weight);
  assert.equal(V.evidence({ ...base, type: "Industrial" }, m, "psf").some((x) => x.id === SALE.id), false, "a shop sale is no evidence for an industrial building, even next door");
});
test("6. a later sale scores our earlier value and the model's", () => {
  const d = copy(); d.props.push(structuredClone(NEW)); const p = at(d, NEW.id), t = V.three(p, M(d)); p.calls = [{ on: "2026-12-01", value: 2200000, model: Math.round(t.combined), ways: { income: Math.round(t.income), sales: Math.round(t.sales) } }]; p.sale = { on: "2026-12-28", price: 2000000 };
  const m = M(d); assert.equal(m.scores.length, 1); assert.equal(m.scores[0].real, 2000000); assert.ok(Math.abs(m.bias - 0.1) < 1e-9); assert.equal(m.learnedWays, false, "one result does not change the method weights"); show("6", m.scores);
  p.calls[0].on = "2026-12-29"; assert.equal(M(d).scores.length, 0, "a value set after the sale is not a prediction");
});
test("7. the backtest uses only what was known before each sale", () => {
  const d = copy(); d.sales.forEach((s) => (s.state = "reported")); const old = V.backtest(d), h = old.find((x) => x.id === "harvester-3100"); assert.equal(h.from, 1); assert.ok(h.guess < 211); show("7", old);
  d.sales.push({ id: "later", name: "9 Later Rd", city: "Burlington", type: "Industrial", price: 9e8, sf: 1000, on: "2026-12-01", lat: 43.353, lon: -79.797, state: "confirmed" }, { id: "same-quarter", name: "8 Same Rd", city: "Burlington", type: "Industrial", price: 9e8, sf: 1000, on: "2026-Q3", lat: 43.353, lon: -79.797, state: "confirmed" }, { id: "no-date", name: "7 No Rd", city: "Burlington", type: "Industrial", price: 9e8, sf: 1000, on: "", lat: 43.353, lon: -79.797, state: "confirmed" });
  assert.deepEqual(V.backtest(d).find((x) => x.id === "harvester-3100"), h);
});
test("thin evidence gives a wide range and a weak mark, not a sharp number", () => { const d = copy(), m = M(d); for (const p of d.props) { const t = V.three(p, m); if (t.combined && !t.facts) { assert.equal(t.trust === "Strong" || t.trust === "Good", false); assert.ok(t.high / t.low > 1.15, p.id); } } });
test("addresses are found on their street", () => { const map = require("./data/burlington.json"); assert.ok(V.km(V.locate("453 Brant Street, unit 2", map), { lon: -79.79904, lat: 43.32684 }) < 0.15); assert.equal(V.locate("Plaza, no address", map), null); });
