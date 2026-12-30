const { test } = require("node:test"), assert = require("node:assert/strict"), fs = require("fs"), os = require("os"), path = require("path"), { execFileSync } = require("child_process"), Excel = require("exceljs"), Book = require("./book.js");
const FILE = path.join(__dirname, "data/properties.xlsx"), open = async (f) => { const w = new Excel.Workbook(); await w.xlsx.readFile(f); return w; };
test("the database survives reading and writing", async () => {
  const a = Book.read(await open(FILE)), buf = await Book.write(Excel, a).xlsx.writeBuffer(), w = new Excel.Workbook(); await w.xlsx.load(buf); assert.deepEqual(Book.read(w), a); assert.equal(w.getWorksheet("Brokers"), undefined);
});
test("LibreOffice works out the same number as the page in every cell", { timeout: 120000 }, async () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "book-")); execFileSync("soffice", ["--headless", "-env:UserInstallation=file://" + dir + "/lo", "--convert-to", "xlsx", "--outdir", dir, FILE], { stdio: "ignore" });
  const a = await open(FILE), b = await open(path.join(dir, "properties.xlsx")); let n = 0, f = 0; const val = (v) => (v && typeof v === "object" && !(v instanceof Date) ? v.result ?? v.text ?? "" : v ?? "") || "";
  for (const s of ["Properties", "Underwriting", "Evidence", "Areas", "Sales"]) a.getWorksheet(s).eachRow((r, i) => r.eachCell({ includeEmpty: true }, (c, j) => { const x = val(c.value), y = val(b.getWorksheet(s).getRow(i).getCell(j).value); n++; if (c.formula) f++; if (typeof x === "number" && typeof y === "number") assert.ok(Math.abs(x - y) <= 1e-6 * Math.max(1, Math.abs(x)), `${s} ${c.address}: ${x} ${y}`); else if (c.formula) assert.equal(String(x), String(y), `${s} ${c.address}`); }));
  assert.ok(f > 800); console.log(`${n} cells, ${f} formulas agree`);
});
