"""Builds the property database from raw/ and evidence/, then writes what the website reads.

raw/ (city layers) + evidence/market.py (published research) -> build/parcel.db -> web/data/*.json
"""

import collections
import datetime
import json
import math
import pathlib
import re
import sqlite3
import sys

from shapely.geometry import mapping, shape
from shapely.ops import transform
from shapely.strtree import STRtree

ROOT = pathlib.Path(__file__).parent.parent
sys.path.insert(0, str(ROOT / "evidence"))
import market as ev  # noqa: E402

SF_PER_M2 = 10.7639
AS_OF = ev.READ
# Rules for signals. Change them here; the website shows the same text.
MAJOR_PERMIT = 1_000_000
PERMIT_SINCE = "2024-12-29"
EMPTY_LOOKING_SF = 20_000
LOW_COVERAGE, LOW_COVERAGE_ACRES = 0.15, 3


def load(name):
    rows = json.loads((ROOT / "raw" / f"{name}.json").read_text())
    return [(f["properties"], shape(f["geometry"]).buffer(0) if "Polygon" in f["geometry"]["type"] else shape(f["geometry"]))
            for f in rows if f["geometry"]]


def metres(geometry):
    """Flat coordinates in metres, good to about 0.1% across one city."""
    k = 111_320
    return transform(lambda x, y: (x * k * math.cos(math.radians(43.6)), y * 111_100), geometry)


def sf(geometry):
    return metres(geometry).area * SF_PER_M2


def day(ms):
    return datetime.datetime.fromtimestamp(ms / 1000, datetime.UTC).date().isoformat() if ms else None


def outline(geometry, tolerance=0.000008, digits=5):
    g = mapping(geometry.simplify(tolerance))
    rounded = lambda c: [round(v, digits) for v in c] if isinstance(c[0], (int, float)) else [rounded(x) for x in c]  # noqa: E731
    return {"type": g["type"], "coordinates": rounded(g["coordinates"])}


class Finder:
    """Which of these shapes holds a point."""

    def __init__(self, items):
        self.items, self.tree = items, STRtree([g for _, g in items])

    def at(self, point):
        hits = self.tree.query(point, predicate="within")
        return self.items[hits[0]][0] if len(hits) else None

    def touching(self, geometry):
        return [self.items[i] for i in self.tree.query(geometry, predicate="intersects")]


def slug(name):
    return re.sub(r"[^a-z0-9]+", "-", name.lower()).strip("-")


def nice(address):
    return re.sub(r"[A-Za-z]+", lambda m: m[0] if m[0] in "NSEW" else m[0].capitalize(), address)


def build_market(db):
    for s in ev.SOURCES:
        db.execute("INSERT INTO sources VALUES (:id,:publisher,:title,:kind,:url,:period,:published_on,:accessed_on,:status,:terms,:note)", s)
    db.executemany("INSERT INTO markets VALUES (?,?,?)", ev.MARKETS)

    def metrics(tables, columns):
        for (src, period, page), text in tables.items():
            for line in text.strip().splitlines():
                market, *values = line.split()
                assert len(values) == len(columns), line
                for metric, value in zip(columns, values):
                    if value != "-":
                        db.execute("INSERT INTO market_metrics VALUES (?,?,?,?,?,?,?,?,?,?)",
                                   (market, "industrial", "", metric, period, float(value), ev.UNITS[metric], "reported", src, page))

    metrics(ev.AY_TABLES, ev.AY_COLUMNS)
    metrics(ev.AY_TABLES_2025, ["inventory", "availability", "vacancy", *ev.AY_COLUMNS[3:]])
    metrics(ev.SPEAR_TABLES, ev.SPEAR_COLUMNS)
    for asset, segment, value, outlook in ev.CAP_RATES:
        db.execute("INSERT INTO market_metrics VALUES (?,?,?,?,?,?,?,?,?,?)",
                   ("gta", asset, f"{segment} · outlook: {outlook.lower()}", "cap_rate", "2026-Q3", value, "%", "reported", "ay-cap-2026q3", 27))


def company(db, name, industry=None, website=None):
    id = slug(name)
    db.execute("INSERT INTO companies VALUES (?,?,?,?) ON CONFLICT (id) DO UPDATE SET industry=coalesce(industry,excluded.industry), website=coalesce(website,excluded.website)",
               (id, name, industry, website))
    return id


def build_properties(db):
    areas = Finder(load("ca"))
    for p, g in areas.items:
        db.execute("INSERT INTO submarkets VALUES (?,?,?,?,?)",
                   (slug(p["CENTROID"]), "mississauga", p["CENTROID"].removesuffix(" EA"), p["TYPE"], json.dumps(outline(g, 0.00005))))
    land, zones = Finder(load("elu")), Finder(load("zon"))
    all_parcels = load("par")
    parcel_at = Finder([(i, g) for i, (_, g) in enumerate(all_parcels)])

    # An address belongs to the parcel with its PIN. Condominium units have other PINs, so the rest go by position.
    index_by_pin = {str(p["CITY_PIN"]): i for i, (p, _) in enumerate(all_parcels)}
    addresses, parcel_of_address = collections.defaultdict(collections.Counter), {}
    for p, g in load("addr"):
        i = index_by_pin.get(str(p["CITY_PIN"]))
        if i is None:
            i = parcel_at.at(g)
        if i is not None:
            base = re.sub(r" UNIT .*$", "", p["FULLNAME"]).strip()
            addresses[i][base] += 1
            parcel_of_address[base] = i

    sold = {parcel_of_address[a] for s in ev.SALES for a in s["city_addresses"] if a in parcel_of_address}
    chosen, asset = {}, {}
    for i, (p, g) in enumerate(all_parcels):
        use = land.at(g.representative_point())
        industrial = use and use["ELU_CATEGORY"] == "Industrial"
        if industrial or i in sold:
            chosen[i] = use["ELU_DESCRIPTION"] if use else None
            asset[i] = "industrial"
    for i, use in chosen.items():
        p, g = all_parcels[i]
        c = g.representative_point()
        area, zone = areas.at(c), zones.at(c)
        pin = str(p["CITY_PIN"])
        db.execute("INSERT INTO parcels VALUES (?,?,?,?,?,?,?,?)",
                   (pin, slug(area["CENTROID"]) if area else None, round(sf(g)), zone and zone["ZONE_CODE"],
                    round(c.x, 6), round(c.y, 6), json.dumps(outline(g)), "city-parcels"))
        main = addresses[i].most_common(1)[0][0] if addresses[i] else None
        db.execute("INSERT INTO properties VALUES (?,?,?,?,?,?)",
                   ("ms-" + pin, pin, asset[i], use, nice(main) if main else None, len(addresses[i])))
    property_of = {i: "ms-" + str(all_parcels[i][0]["CITY_PIN"]) for i in chosen}
    for p, g in load("bld"):
        i = parcel_at.at(g.representative_point())
        if i in chosen:
            db.execute("INSERT INTO buildings VALUES (?,?,?,?,?)", (f"b{p['OBJECTID']}", property_of[i], round(sf(g)), json.dumps(outline(g)), "city-buildings"))

    for p, g in load("biz"):
        i = parcel_of_address.get((p["StreetAddress"] or "").upper().strip(), None)
        if i is None:
            i = parcel_at.at(g)
        if i in chosen and p["BusinessName"]:
            c = company(db, p["BusinessName"].strip(), p["NAICSDescription"], p["WebAddress"])
            db.execute("INSERT OR IGNORE INTO occupancies VALUES (?,?,?,?,?,?)", (property_of[i], c, p["UnitNo"], p["EmplRange"], "2025", "city-business"))

    def develop(id, i, *rest):
        if i in chosen:
            db.execute("INSERT OR IGNORE INTO development VALUES (?,?,?,?,?,?,?,?,?,?)", (id, property_of[i], *rest))

    signs = ("SIGN", "TENTS")
    for p, g in load("permits"):
        i = parcel_of_address.get((p["ADDRESS"] or "").upper().strip())
        if i is None:
            i = parcel_at.at(g)
        if not any(s in (p["SCOPE"] or "") for s in signs) and p["STATUS"] != "REVOKED":
            develop(p["BP_NO"], i, "permit", p["STATUS"], day(p["APPLICATION_DATE"]), day(p["ISSUE_DATE"]), p["EST_CON_VALUE"], p["SCOPE"], p["DESCRIPTION"], "city-permits")
    for layer, kind, src in [("sp", "site_plan", "city-siteplans"), ("rz", "rezoning", "city-rezoning")]:
        for p, g in load(layer):
            for i, parcel in [(k, all_parcels[k][1]) for k, _ in parcel_at.touching(g)]:
                if i in chosen and parcel.intersection(g).area > 0.5 * min(parcel.area, g.area):
                    develop(f"{p['APP_FILE_NO']}@{property_of[i]}", i, kind, p["SIMPLE_STATUS"], day(p["APPLICATION_DATE"]), day(p["APPROVAL_DATE"]), None, p["CATEGORY_DESC"], p["DESCRIPTION"], src)
    return {a: property_of[i] for a, i in parcel_of_address.items() if i in chosen}


def build_sales(db, property_at):
    for s in ev.SALES:
        db.execute("INSERT INTO transactions VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?,?,?)",
                   (s["id"], s["kind"], s["address"], s["market"], "industrial", s["period"], s["price"], s["sf"], s["acres"],
                    s["psf"], None, None, "reported", int(s["comparable"]), s["note"]))
        for src, page in s["sources"]:
            db.execute("INSERT INTO transaction_sources VALUES (?,?,?)", (s["id"], src, page))
        buyers = [company(db, n) for n in s["buyer"]]
        for role, ids in [("buyer", buyers), ("seller", [company(db, n) for n in s["seller"]])]:
            db.executemany("INSERT INTO transaction_parties VALUES (?,?,?)", [(s["id"], c, role) for c in ids])
        for prop in {property_at[a] for a in s["city_addresses"] if a in property_at}:
            db.execute("INSERT INTO transaction_properties VALUES (?,?)", (s["id"], prop))
            db.executemany("INSERT INTO ownerships VALUES (?,?,'reported_purchase',?,?)", [(prop, c, s["period"], s["id"]) for c in buyers])
        missing = [a for a in s["city_addresses"] if a not in property_at]
        if missing:
            print("sale not placed on the map:", s["id"], missing)


def build_signals(db):
    db.execute("""INSERT INTO signals SELECT property_id, 'sale', 'Reported sold in ' || period FROM transaction_properties
                  JOIN transactions t ON t.id = transaction_id GROUP BY property_id""")
    db.execute("""INSERT INTO signals SELECT property_id, 'application',
                    count(*) || CASE count(*) WHEN 1 THEN ' active planning application' ELSE ' active planning applications' END
                  FROM development WHERE kind <> 'permit' AND status = 'Active' GROUP BY property_id""")
    db.execute("""INSERT INTO signals SELECT property_id, 'major_permit',
                    'Permits worth $' || printf('%.1f', sum(est_cost) / 1e6) || 'M issued since December 2024'
                  FROM development WHERE kind = 'permit' AND issued_on >= ? AND est_cost >= ? GROUP BY property_id""", (PERMIT_SINCE, MAJOR_PERMIT))
    db.execute("""INSERT INTO signals SELECT p.id, 'no_occupant', 'No business listed here in the 2025 city directory'
                  FROM properties p JOIN (SELECT property_id, sum(footprint_sf) s FROM buildings GROUP BY 1) b ON b.property_id = p.id
                  WHERE s >= ? AND address IS NOT NULL AND p.id NOT IN (SELECT property_id FROM occupancies)""", (EMPTY_LOOKING_SF,))
    db.execute("""INSERT INTO signals SELECT p.id, 'low_coverage', 'Buildings cover ' || cast(round(100 * s / land_sf) AS int) || '% of ' || printf('%.1f', land_sf / 43560) || ' acres'
                  FROM properties p JOIN parcels ON parcels.id = parcel_id JOIN (SELECT property_id, sum(footprint_sf) s FROM buildings GROUP BY 1) b ON b.property_id = p.id
                  WHERE s / land_sf < ? AND land_sf / 43560 >= ?""", (LOW_COVERAGE, LOW_COVERAGE_ACRES))


def export(db):
    out = ROOT / "web" / "data"
    out.mkdir(parents=True, exist_ok=True)
    rows = lambda sql, *a: [dict(r) for r in db.execute(sql, a)]  # noqa: E731

    def write(name, records):
        text = ",\n".join(json.dumps({k: v for k, v in r.items() if v is not None}, separators=(",", ":"), ensure_ascii=False) for r in records)
        (out / f"{name}.json").write_text(f"[\n{text}\n]\n")
        print(name, len(records), f"{(out / f'{name}.json').stat().st_size / 1e6:.2f} MB")

    grouped = lambda sql: (lambda d: [d[r.pop("property_id")].append(r) for r in rows(sql)] and d)(collections.defaultdict(list))  # noqa: E731
    signals = grouped("SELECT * FROM signals")
    built = {r["property_id"]: r for r in rows("SELECT property_id, count(*) n, sum(footprint_sf) s FROM buildings GROUP BY 1")}
    listed = {r["property_id"]: r["n"] for r in rows("SELECT property_id, count(*) n FROM occupancies GROUP BY 1")}
    properties = []
    for r in rows("""SELECT p.id, address, address_count, land_use, submarket_id sub, land_sf land, zone_code zone, longitude x, latitude y, geometry
                     FROM properties p JOIN parcels ON parcels.id = parcel_id ORDER BY p.id"""):
        geometry = json.loads(r.pop("geometry"))
        b = built.get(r["id"], {"n": 0, "s": 0})
        properties.append(r | {"built": b["s"], "buildings": b["n"], "occupants": listed.get(r["id"], 0),
                               "signals": {s["rule"]: s["detail"] for s in signals.get(r["id"], [])} or None, "g": geometry})
    write("properties", properties)
    write("buildings", [{"p": r["property_id"], "g": json.loads(r["geometry"])} for r in rows("SELECT property_id, geometry FROM buildings")])
    write("occupancies", rows("""SELECT o.property_id p, c.name, c.industry, c.website web, o.unit, o.employees emp FROM occupancies o
                                 JOIN companies c ON c.id = company_id ORDER BY p, name"""))
    write("development", rows("""SELECT property_id p, kind, status, filed_on filed, issued_on issued, est_cost cost, scope, substr(description, 1, 220) text, substr(id, 1, coalesce(nullif(instr(id, '@'), 0) - 1, 99)) ref
                                 FROM development WHERE (kind = 'permit' AND issued_on >= '2024-01-01') OR status = 'Active' OR filed_on >= '2020-01-01' ORDER BY coalesce(issued_on, filed_on) DESC"""))
    parties = rows("SELECT transaction_id t, role, name FROM transaction_parties JOIN companies ON id = company_id ORDER BY name")
    cited, placed = rows("SELECT * FROM transaction_sources"), rows("SELECT * FROM transaction_properties")
    write("transactions", [t | {
        "buyer": [x["name"] for x in parties if x["t"] == t["id"] and x["role"] == "buyer"],
        "seller": [x["name"] for x in parties if x["t"] == t["id"] and x["role"] == "seller"],
        "sources": [[x["source_id"], x["page"]] for x in cited if x["transaction_id"] == t["id"]],
        "properties": [x["property_id"] for x in placed if x["transaction_id"] == t["id"]],
    } for t in rows("SELECT * FROM transactions ORDER BY period DESC, price DESC")])
    write("metrics", rows("SELECT * FROM market_metrics ORDER BY source_id, market_id, metric"))
    write("markets", rows("SELECT * FROM markets"))
    write("sources", rows("SELECT * FROM sources"))
    write("submarkets", [r | {"geometry": json.loads(r["geometry"])} for r in rows("SELECT id, name, kind, geometry FROM submarkets")])
    # Streets are only drawn, so they skip the database.
    streets = collections.defaultdict(list)
    for p, g in load("st"):
        if p["TYPE"] in ("HWY", "ART", "MJRCOL"):
            streets[p["TYPE"], p["FULLNAME"]].append(outline(g, 0.00003)["coordinates"])
    write("streets", [{"t": t, "n": n, "g": {"type": "MultiLineString", "coordinates": [l for l in lines if isinstance(l[0][0], float)]}} for (t, n), lines in streets.items()])


def main():
    path = ROOT / "build" / "parcel.db"
    path.parent.mkdir(exist_ok=True)
    path.unlink(missing_ok=True)
    db = sqlite3.connect(path)
    db.row_factory = sqlite3.Row
    db.executescript((ROOT / "db" / "schema.sql").read_text())
    build_market(db)
    build_sales(db, build_properties(db))
    build_signals(db)
    db.commit()
    assert not db.execute("PRAGMA foreign_key_check").fetchall()
    export(db)
    print(dict(db.execute("SELECT rule, count(*) FROM signals GROUP BY 1").fetchall()))
    for r in db.execute("""SELECT t.id, building_sf, (SELECT sum(footprint_sf) FROM buildings b JOIN transaction_properties x USING (property_id) WHERE transaction_id = t.id) f
                           FROM transactions t WHERE id IN (SELECT transaction_id FROM transaction_properties)"""):
        print(tuple(r))


if __name__ == "__main__":
    main()
