const test = require("node:test");
const assert = require("node:assert/strict");
require("./mapdata.js");
const M = require("./map.js");
test("every city on the starting list is on the map, in the right area", () => {
  for (const p of require("./listings.json")) {
    const at = M.locate(p); assert.ok(at, p.city);
    if (p.country !== "US") assert.ok(at[0] > -84 && at[0] < -78 && at[1] > 42 && at[1] < 45, p.city);
  }
  assert.equal(M.locate({ city: "Nowhere" }), null);
  assert.equal(M.locate({ city: "Hampton", country: "US" }), null);
  assert.equal(M.locate({}), null);
});
test("markers never cover each other", () => {
  const ms = M.spread([[100, 100], [100, 100], [104, 108], [120, 100]].map(([x, y]) => ({ x, y })), 31, 340, 340);
  for (let i = 0; i < 4; i++) for (let j = i + 1; j < 4; j++) assert.ok(Math.hypot(ms[i].x - ms[j].x, ms[i].y - ms[j].y) > 30.5);
});
