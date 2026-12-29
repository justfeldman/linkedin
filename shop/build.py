"""Puts the calculation and Excel code into page.html, giving one file to publish: build/shop.html."""
from pathlib import Path
here = Path(__file__).parent
page = (here / "page.html").read_text()
for mark, name in (("/*UNDERWRITE*/", "underwrite.js"), ("/*ENGINE*/", "engine.js"), ("/*WORKBOOK*/", "workbook.js"), ("/*MAPDATA*/", "mapdata.js"), ("/*MAP*/", "map.js")):
    assert page.count(mark) == 1
    page = page.replace(mark, "\n" + (here / name).read_text())
out = here.parent / "build" / "shop.html"
out.parent.mkdir(exist_ok=True)
out.write_text(page)
print(out, len(page))
