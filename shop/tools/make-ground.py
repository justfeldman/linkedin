"""Makes data/ground.json: the outline of every building near our properties, and the parks and woods of the four street maps.
Open data from Overture Maps. Needs: pip install pyarrow shapely. Usage: python3 make-ground.py"""
import json, math
from pathlib import Path
import shapely, pyarrow.dataset as ds, pyarrow.fs as fs, pyarrow.compute as pc
from functools import reduce
REL, root = "2026-12-16.0", Path(__file__).parent.parent
def load(theme, typ, boxes, cols=()):
    d = ds.dataset(f"overturemaps-us-west-2/release/{REL}/theme={theme}/type={typ}/", filesystem=fs.S3FileSystem(anonymous=True, region="us-west-2"), format="parquet")
    f = reduce(lambda a, b: a | b, [(pc.field("bbox", "xmin") < x1) & (pc.field("bbox", "xmax") > x0) & (pc.field("bbox", "ymin") < y1) & (pc.field("bbox", "ymax") > y0) for x0, y0, x1, y1 in boxes])
    return d.to_table(columns=["geometry", *cols], filter=f).to_pylist()
flat = lambda cs, n: [round(v, n) for c in cs for v in c[:2]]
polys = lambda g: [p for p in getattr(g, "geoms", [g]) if p.geom_type == "Polygon" and not p.is_empty]
near = []
for p in json.loads((root / "listings.json").read_text()):
    if p.get("lat") is None: continue
    r = 0.0032 if p.get("exact") is not False else 0.0015
    near.append((p["lon"] - r / math.cos(math.radians(p["lat"])), p["lat"] - r, p["lon"] + r / math.cos(math.radians(p["lat"])), p["lat"] + r))
near += [(-79.812, 43.318, -79.788, 43.334)]  # all of downtown Burlington
buildings = [flat(q.exterior.coords[:-1], 6) for b in load("buildings", "building", near) for q in polys(shapely.from_wkb(b["geometry"]).simplify(0.000008))]
print(len(buildings), "buildings", flush=True)
green = []
for place in json.loads((root / "data/places.json").read_text()):
    box = tuple(place["box"])
    for typ, ok in (("land_use", {"park", "golf", "cemetery", "recreation", "grass", "protected", "horticulture"}), ("land", {"forest"})):
        for g in load("base", typ, [box], ["subtype"]):
            if g.get("subtype") not in ok: continue
            shape = shapely.clip_by_rect(shapely.from_wkb(g["geometry"]), *box)
            if shape.geom_type not in ("Polygon", "MultiPolygon"): continue
            green += [[flat(q.exterior.coords, 5), *[flat(i.coords, 5) for i in q.interiors if shapely.Polygon(i).area > 1e-7]] for q in polys(shape.buffer(0).simplify(0.00005)) if q.area > 1e-6]
print(len(green), "green areas")
(root / "data/ground.json").write_text(json.dumps({"credit": "Overture Maps Foundation, OpenStreetMap contributors", "buildings": buildings, "green": green}, separators=(",", ":")))
