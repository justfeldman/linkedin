# Property shopping list

A shared page for comparing commercial properties: rent roll, debt coverage, cash needed, stress tests and Excel models.

- `underwrite.js`: every calculation.
- `engine.js`: the loop. It picks the next step for each property and learns how much advertised income is overstated.
- `workbook.js`: the Excel files, with live formulas.
- `page.html`: the page. `python3 build.py` makes the single file to publish, `build/shop.html`.
- `listings.json`: the starting list, from public listings. Not checked with brokers.

Tests: `npm install --no-save exceljs@4.4.0 && node --test`. The Excel tests need LibreOffice.

The map: `map.js` draws it from `mapdata.js`, which `make-mapdata.js` makes from public data. Markers show cities, not street addresses.
