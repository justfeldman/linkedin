"""Makes the street map and the list of shops for one area from Overture Maps (free, open data on Amazon S3).
Needs: pip install pyarrow shapely. Usage: python3 make-place.py <name> <west> <south> <east> <north> [folder of cached json]
Writes data/<name>.json (map) and data/<name>-shops.json (shops, read by seed.js)."""
import json, re, sys
from pathlib import Path
import shapely
from shapely.geometry import shape, box
REL = "2026-12-16.0"
name, box_ = sys.argv[1], tuple(map(float, sys.argv[2:6]))
cache = Path(sys.argv[6]) if len(sys.argv) > 6 else None
data = Path(__file__).parent.parent / "data"

def load(theme, typ, cols):
    if cache: return json.loads((cache / f"{typ}.json").read_text())
    import pyarrow.dataset as ds, pyarrow.fs as fs, pyarrow.compute as pc
    d = ds.dataset(f"overturemaps-us-west-2/release/{REL}/theme={theme}/type={typ}/", filesystem=fs.S3FileSystem(anonymous=True, region="us-west-2"), format="parquet")
    x0, y0, x1, y1 = box_
    f = (pc.field("bbox", "xmin") < x1) & (pc.field("bbox", "xmax") > x0) & (pc.field("bbox", "ymin") < y1) & (pc.field("bbox", "ymax") > y0)
    rows = d.to_table(columns=["geometry", *cols], filter=f).to_pylist()
    for r in rows: r["geometry"] = json.loads(shapely.to_geojson(shapely.from_wkb(r["geometry"])))
    return rows

area = box(*box_)
flat = lambda cs: [round(v, 5) for c in cs for v in c[:2]]
water = []
for w in load("base", "water", ["class", "subtype"]):
    if w["geometry"]["type"] not in ("Polygon", "MultiPolygon") or w.get("class") == "swimming_pool": continue
    g = shapely.clip_by_rect(shape(w["geometry"]), *box_).buffer(0).simplify(0.00004)
    for p in getattr(g, "geoms", [g]):
        if p.geom_type == "Polygon" and p.area > 2e-7: water.append([flat(p.exterior.coords), *[flat(i.coords) for i in p.interiors]])
RANK = {"motorway": 0, "trunk": 0, "primary": 1, "secondary": 1, "tertiary": 2, "residential": 3, "unclassified": 3}
roads = {}
for s in load("transportation", "segment", ["class", "subtype", "names"]):
    if s.get("subtype") != "road" or s.get("class") not in RANK: continue
    g = shape(s["geometry"]).intersection(area).simplify(0.00003)
    for l in getattr(g, "geoms", [g]):
        if l.geom_type == "LineString": roads.setdefault((RANK[s["class"]], (s.get("names") or {}).get("primary") or ""), []).append(flat(l.coords))

KIND = {"Food and drink": "restaurant casual_eatery coffee_shop cafe fast_food_restaurant bar smoothie_juice_bar brewery winery lounge food_service",
 "Shop": "hardware_home_and_garden_store fashion_and_apparel_store food_and_beverage_store electronics_store shopping sporting_goods_store flowers_and_gifts_store specialty_store books_music_and_video_store arts_crafts_and_hobby_store convenience_store personal_care_and_beauty_store animal_and_pet_store second_hand_store office_supply_store department_store shopping_mall discount_store warehouse_club_store toys_and_games_store musical_instrument_and_pro_audio_store farmers_market market pharmacy_and_drug_store",
 "Beauty and wellness": "personal_or_beauty_service wellness_service gym fitness_studio",
 "Services": "laundry_service bank_or_credit_union travel_service shipping_or_delivery_service printing_service animal_or_pet_service",
 "Health": "dental_clinic complementary_and_alternative_medicine physical_medicine_and_rehabilitation vision_or_eye_care_clinic walk_in_clinic primary_care_or_general_clinic",
 "Fuel": "gas_station fueling_station"}
kind = {c: k for k, v in KIND.items() for c in v.split()}
SHORT = {"street": "St", "st": "St", "road": "Rd", "rd": "Rd", "avenue": "Ave", "ave": "Ave", "drive": "Dr", "dr": "Dr", "boulevard": "Blvd", "blvd": "Blvd", "line": "Line", "ln": "Line", "crescent": "Cres", "cres": "Cres", "court": "Crt", "crt": "Crt", "ct": "Crt", "north": "N", "south": "S", "east": "E", "west": "W"}
def short(text):
    street = " ".join(SHORT.get(w.lower(), w.capitalize()) for w in re.sub(r"\.|'", "", text).split())
    return re.sub(r"^((?:Old )?Lakeshore Rd|New St|Fairview St|Brant St) [EW]$", r"\1", street) if name == "burlington" else street
shops, seen, points = [], set(), {}
for p in load("places", "place", ["names", "addresses", "confidence", "operating_status", "basic_category"]):
    a = (p.get("addresses") or [{}])[0] or {}
    k, text = kind.get(p.get("basic_category")), (a.get("freeform") or "").strip()
    if not k or p["confidence"] < 0.75 or p.get("operating_status") in ("permanently_closed", "temporarily_closed") or (a.get("locality") or "").lower() != name: continue
    text = re.sub(r"\b(unit|suite|ste|apt)\b.*$|#.*$", "", text, flags=re.I)
    m = re.search(r"(?:^|[-\s,])(\d{1,5})\s+([A-Za-z][A-Za-z' ]+?)\s*[.,]?\s*(?:,|$)", re.sub(r"\.", "", text))
    if not m: continue
    street = short(m[2])
    title = p["names"]["primary"].strip()
    key = (re.sub(r"[^a-z0-9]", "", title.lower())[:14], m[1], street)
    if key in seen: continue
    seen.add(key)
    x, y = p["geometry"]["coordinates"]
    shops.append({"name": title, "kind": k, "number": int(m[1]), "street": street, "city": a["locality"].title(), "lon": round(x, 5), "lat": round(y, 5), "sure": round(p["confidence"], 2)})
shops.sort(key=lambda s: (s["street"], s["number"], s["name"]))
(data / f"{name}-shops.json").write_text("[\n" + ",\n".join(json.dumps(s, ensure_ascii=False) for s in shops) + "\n]\n")
# About one address in every 16 house numbers, so the page can place a new listing on its street.
for a in load("addresses", "address", ["number", "street"]):
    n = re.match(r"\d+", a.get("number") or "")
    if n and a.get("street"):
        x, y = a["geometry"]["coordinates"]
        points.setdefault(short(a["street"]), {}).setdefault(int(n[0]) // 16, [int(n[0]), round(x, 5), round(y, 5)])
address = {k: [v for _, p in sorted(d.items()) for v in p] for k, d in sorted(points.items())}
(data / f"{name}.json").write_text(json.dumps({"credit": "Overture Maps Foundation, OpenStreetMap contributors", "box": box_, "water": water, "roads": [[k[0], k[1], v] for k, v in sorted(roads.items())], "address": address}, separators=(",", ":"), ensure_ascii=False))
print(len(water), len(roads), len(shops), len(address))
