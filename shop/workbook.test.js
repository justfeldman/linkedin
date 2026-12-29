// Recalculates both workbooks with LibreOffice and compares every formula with the value we stored in it.
// Needs exceljs (NODE_PATH or npm install) and soffice.
const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs"), os = require("node:os"), path = require("node:path");
const { execFileSync } = require("node:child_process");
const ExcelJS = require("exceljs");
const W = require("./workbook.js");
const list = require("./listings.json");
const two = { ...list[0], tenants: [...list[0].tenants, { tenant: "Second", sf: 900, rent: 20000, recov: 3000, end: "2029-06-30", basis: "guess" }], fin: { rate: 5.5, amort: 20, term: 3 }, costs: { repairs: 25000 } };

for (const [name, make] of [["budget", () => W.budget(ExcelJS, list)], ["model", () => W.fullModel(ExcelJS, list[0], "2026-12-29")], ["model-us", () => W.fullModel(ExcelJS, list.find((p) => p.id === "lem-turner-8000"), "2026-12-29")], ["model-two", () => W.fullModel(ExcelJS, two, "2026-12-29")]])
  test(`${name}: LibreOffice agrees with every stored value`, async () => {
    const dir = fs.mkdtempSync(path.join(os.tmpdir(), "wb-")), file = path.join(dir, `${name}.xlsx`);
    await make().xlsx.writeFile(file);
    execFileSync("soffice", ["--headless", `-env:UserInstallation=file://${dir}/profile`, "--convert-to", "xlsx:Calc MS Excel 2007 XML", "--outdir", path.join(dir, "out"), file], { stdio: "ignore" });
    const [ours, theirs] = [new ExcelJS.Workbook(), new ExcelJS.Workbook()];
    await ours.xlsx.readFile(file); await theirs.xlsx.readFile(path.join(dir, "out", `${name}.xlsx`));
    let n = 0;
    ours.eachSheet((ws) => ws.eachRow((row) => row.eachCell((c) => {
      if (!c.formula) return;
      const a = c.value.result ?? "", b = theirs.getWorksheet(ws.name).getCell(c.address).value?.result ?? "";
      n++;
      if (typeof a === "number") assert.ok(Math.abs(a - b) <= Math.max(1e-6, Math.abs(a) * 1e-6), `${ws.name}!${c.address} ${c.formula}: ${a} / ${JSON.stringify(b)}`);
      else assert.equal(b, a, `${ws.name}!${c.address}`);
    })));
    assert.ok(n > 40, `only ${n} formulas`);
  });
