const test = require("node:test");
const assert = require("node:assert/strict");
const E = require("./engine.js"), U = require("./underwrite.js");
const day = "2026-12-29";
const p = (o = {}) => ({ name: "1 Main Street", city: "Hamilton", price: 1000000, sf: 0, status: "Looking", tenants: [{ rent: 90000, basis: "listing", tenant: "A", end: "2033-01-01" }], ...o });
const step = (x, r = {}, cut = 0.05) => E.step(x, r, cut, day);

test("a property moves through the loop", () => {
  assert.equal(step(p({ tenants: [] })).action, "Ask for the rent roll");
  assert.equal(step(p()).action, "Ask for the leases and rent roll");
  assert.equal(step(p({ asked: "2026-12-27" })).action, "Wait for the broker");
  assert.equal(step(p({ asked: "2026-12-20" })).action, "Follow up with the broker");
  const real = [{ rent: 90000, basis: "lease", tenant: "A" }];
  assert.equal(step(p({ tenants: real })).action, "Ready for an offer");
  assert.equal(step(p({ tenants: real, price: 1450000 })).action, "Offer below the asking price");
  assert.equal(step(p({ tenants: real, price: 2500000 })).action, "Pass at this price");
});
test("the highest offer passes the lender test after the cut", () => {
  const s = step(p());
  const at = E.step(p({ price: s.offer }), {}, 0.05, day);
  assert.ok(at.dscr >= 1.25 && at.dscr < 1.26, String(at.dscr));
});
test("a passed property comes back only when a check finds a price that works", () => {
  const old = p({ status: "Passed", passedOn: "2026-12-01", price: 2500000 });
  assert.equal(step(old).stage, "Watch");
  assert.equal(step({ ...old, check: { on: "2026-12-28", price: 2400000 } }).stage, "Watch");
  assert.equal(step({ ...old, check: { on: "2026-12-28", price: 900000 } }).action, "Look again");
  assert.equal(step({ ...old, check: { on: "2026-12-28", price: 900000, done: true } }).stage, "Watch");
});
test("checks that disagree need a person to confirm", () => {
  assert.equal(step(p({ check: { on: day, listed: false } })).action, "Ask if it is sold");
  assert.equal(step(p({ check: { on: day, price: 900000 } })).action, "Confirm the new price");
  assert.equal(step(p({ check: { on: day, price: 900000, done: true } })).stage, "Verify");
});
test("the engine learns how much advertised income is overstated", () => {
  const make = (claim, real) => { const x = E.remember(p({ tenants: [{ rent: claim, basis: "listing" }] })); x.tenants = [{ rent: real, basis: "lease" }]; return E.remember(x); };
  assert.equal(E.learn([make(100000, 80000)], {}).cut, 0.05);
  const l = E.learn([make(100000, 80000), make(100000, 90000)], {});
  assert.equal(l.from, 2); assert.ok(Math.abs(l.cut - 0.15) < 1e-4, String(l.cut));
});
test("a known risk moves a property down the list", () => {
  assert.ok(step(p({ risk: "Gas station" })).rank > step(p()).rank);
});
test("search pages are not accepted as a property page", () => {
  for (const u of ["https://www.kijiji.ca/b-ontario/retail-plaza/k0l9004", "https://www.loopnet.ca/search/retail-properties/hamilton-on--canada/for-sale/", "http://x.ca/1", null]) assert.equal(E.ownPage(u), false, u);
  for (const x of require("./listings.json")) for (const l of x.links) if (x.id !== "burlington-strip") assert.ok(E.ownPage(l.url), l.url);
});
test("the map link uses the street address", () => {
  const url = (o) => E.places({ city: "Orlando, FL", country: "US", ...o }).filter((x) => /^Map/.test(x.label)).map((x) => x.url).join();
  assert.match(url({ name: "Amscot strip center, 7501 E Colonial Dr" }), /query=7501%20E%20Colonial%20Dr%2C%20Orlando%2C%20FL$/);
  assert.equal(url({ name: "Strip plaza, six tenants" }), "");
  const dead = { name: "1 A St", city: "X", link: "https://a.example/1", broken: ["https://a.example/1"] };
  assert.deepEqual(E.places(dead).map((x) => x.label), ["Map and street photos", "Search the web"]);
});
test("US cash is compared in Canadian dollars, with US loan rules", () => {
  const us = p({ country: "US" }), s = step(us, { usdCad: 1.5 });
  assert.ok(Math.abs(s.cash - s.a.cash * 1.5) < 1e-6);
  assert.equal(step(us, { cash: s.a.cash * 1.2, usdCad: 1.5 }).action, "Too much cash needed");
  assert.equal(s.a.hst, 0); assert.equal(s.a.use["Land transfer tax"], undefined);
  assert.ok(Math.abs(U.payment(100000, 6, 30, true) - 599.55) < 0.01); // standard US table figure
});
test("the queue takes the oldest first and duplicates are caught", () => {
  const l = [p({ id: 1, check: { on: "2026-12-28" } }), p({ id: 2, check: { on: "2026-12-01" } }), p({ id: 3 }), p({ id: 4, status: "Passed", check: { on: "2026-12-10" } })];
  assert.deepEqual(E.due(l, day).map((x) => x.id), [3, 2]);
  assert.ok(E.known(l, { name: "1 Main St.", city: "Hamilton" }));
  assert.ok(!E.known(l, { name: "1 Main St", city: "London" }));
  assert.equal(E.market({ markets: "A, B", turn: 3 }), "B");
});
