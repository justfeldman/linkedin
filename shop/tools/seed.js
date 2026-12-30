// Makes data/properties.xlsx from listings.json, data/market.json and the Burlington shop list. It starts again from nothing: refresh.js adds to the file instead.
const fs = require("fs"), path = require("path"), D = path.join(__dirname, "..", "data"), Excel = require("exceljs"), Book = require("../book.js");
const load = (f) => JSON.parse(fs.readFileSync(path.join(D, f))), m = load("market.json");
const shops = fs.readdirSync(D).filter((f) => f === "burlington-shops.json").flatMap((f) => load(f));
const caps = m.caps.map(([market, kind, name, low, high, source, main]) => ({ market, kind, name, low, high, source, main: main === "yes" }));
Book.write(Excel, { properties: load("../listings.json"), sales: m.sales, rents: m.rents, caps, shops, events: [{ at: "2026-12-30", title: "The database started. No sale is approved yet, so benchmarks use asking prices and published cap rates.", source: null, props: [], areas: [] }], searches: [{ on: "2026-12-30", place: "Burlington, Lakeshore Road", text: "First list of properties, sales and rents" }] }).xlsx.writeFile(path.join(D, "properties.xlsx")).then(() => console.log("done", shops.length));
