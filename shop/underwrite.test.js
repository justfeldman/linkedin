const test = require("node:test");
const assert = require("node:assert/strict");
const U = require("./underwrite.js");
const near = (a, b, d = 0.01) => assert.ok(Math.abs(a - b) <= d, `${a} is not ${b}`);
const clinic = { price: 1199000, sf: 1800, tenants: [{ tenant: "Clinic", rent: 90000, recov: 6556, end: "2032-01-01", basis: "listing" }], exp: { tax: 6556 } };
const now = new Date("2026-12-29T00:00");

test("payment matches the known Canadian figure", () => {
  // $100,000 at 6%, compounded twice a year, over 25 years: $639.81 a month in published tables.
  near(U.payment(100000, 6, 25), 639.81, 0.01);
  near(U.payment(120000, 0, 10), 1000);
});
test("the balance starts at the loan, follows each payment and ends at zero", () => {
  let b = 500000;
  for (let k = 0; k < 60; k++) b = b * (1 + U.monthlyRate(6)) - U.payment(500000, 6, 25);
  near(U.balance(500000, 6, 25, 60), b, 0.01);
  near(U.balance(500000, 6, 25, 300), 0, 0.01);
});
test("land transfer tax by band", () => {
  near(U.landTransferTax(55000), 275);
  near(U.landTransferTax(400000), 4475);
  near(U.landTransferTax(1199000), 20455);
});
test("income, debt coverage and cash add up", () => {
  const a = U.assess(clinic, now);
  const collected = (90000 + 6556) * 0.95;
  near(a.inc.noi, collected * 0.97 - 6556 - 900);
  near(a.dscr, a.inc.noi / (12 * U.payment(779350, 6, 25)), 1e-9);
  near(a.cash, Object.values(a.use).reduce((x, y) => x + y), 1e-6);
  assert.equal(a.state, "pass");
  assert.equal(a.estimate, true);
});
test("at the highest price the coverage is exactly the target", () => {
  const a = U.assess(clinic, now);
  near(U.assess({ ...clinic, price: a.maxPrice }, now).dscr, 1.25, 1e-9);
});
test("without rent or a price there is no coverage figure", () => {
  assert.equal(U.assess({ price: 5e6, sf: 100 }, now).state, "rent");
  assert.equal(U.assess({ price: 5e6, sf: 100 }, now).dscr, undefined);
  assert.equal(U.assess({ ...clinic, price: null }, now).state, "price");
  assert.equal(U.assess({}, now).state, "price");
});
test("sweeping all income clears the loan at that time, or never", () => {
  const y = U.sweepYears(779350, 6, 80000);
  let b = 779350, m = 0;
  while (b > 0) { b = b * (1 + U.monthlyRate(6)) - 80000 / 12; m++; }
  assert.equal(Math.ceil(y * 12), m);
  assert.equal(U.sweepYears(1e6, 6, 50000), null);
});
test("stress uses the largest tenant and secured income stops with the lease", () => {
  const a = U.assess({ ...clinic, tenants: [{ tenant: "Small", rent: 10000, end: "2027-12-29" }, { tenant: "Big", rent: 80000, recov: 6556 }] }, now);
  assert.match(a.stress[2][0], /Big/);
  assert.ok(a.stress[2][1] < 1);
  assert.equal(a.unknownEnds, 1);
  const one = U.assess(clinic, now);
  assert.ok(one.secured[0] > 80000 && one.secured[6] < 0);
});
test("rows from a spreadsheet, without the heading", () => {
  const rows = U.readRows('Tenant\tSize\tRent\tTMI\tEnd\nA & Co\t1,200\t$24,000\t6000\t2029-05-31\n"B, Inc",800,"16,000",,soon');
  assert.equal(rows.length, 2);
  assert.deepEqual(rows[0], { tenant: "A & Co", sf: 1200, rent: 24000, recov: 6000, end: "2029-05-31", basis: "statement" });
  assert.equal(rows[1].tenant, "B, Inc"); assert.equal(rows[1].rent, 16000); assert.equal(rows[1].end, null);
});
