# Live Properties

A shared page for finding, valuing and comparing commercial property. The map is on top; the tabs under it are Relationships, Underwriting, Market and Properties.

Page: `index.html`, `style.css`, `map.js` (draws the map), `app.js` (property pages), `market.js` (pins, market, email, search).

Sums, with no page code in them:
- `underwrite.js`: loan, rent and cash.
- `value.js`: the market model. Three ways to value each property, area benchmarks, influence and backtest.
- `engine.js`: the next step for each property.
- `book.js`: reads and writes the Excel database. `workbook.js`: the comparison and 10-year Excel models.

Data: `listings.json` and `data/market.json` are the starting facts, from public listings and reports. Nobody has checked them with brokers. `tools/seed.js` turns them into `data/properties.xlsx`. What people change on the page is kept in the page's own database and laid over the Excel file. Broker contacts are never stored here.

How a sale counts: a sale starts as pending and changes nothing. After a person approves it, it joins the benchmark for its area and kind of building, and moves nearby properties by weight (area, distance, size, tenants, lease, setting, condition, age, trust). Our own values move working estimates a little and never enter a benchmark. Every change is written to the history.

Maps: `tools/make-world.js`, `tools/make-place.py` (streets and shops of one city) and `tools/make-ground.py` (buildings near our properties, parks). Open data from Overture Maps, OpenStreetMap, Natural Earth and GeoNames.

Tests: `npm install --no-save exceljs@4.4.0 && node --test`. One Excel test needs LibreOffice. `learning.test.js` walks through the learning loop step by step.
