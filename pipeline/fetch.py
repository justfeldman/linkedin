"""Downloads the City of Mississauga layers into raw/. Usage: python pipeline/fetch.py [layer ...]"""

import concurrent.futures as cf
import json
import pathlib
import sys
import urllib.parse
import urllib.request

RAW = pathlib.Path(__file__).parent.parent / "raw"
B = "https://services6.arcgis.com/hM5ymMLbxIyWTjn2/arcgis/rest/services/"


def q(svc, layer, **p):
    d = dict(where="1=1", outFields="*", outSR=4326, f="geojson", geometryPrecision=6)
    d.update(p)
    u = B + svc + f"/FeatureServer/{layer}/query"
    for t in range(4):
        try:
            r = json.load(
                urllib.request.urlopen(
                    urllib.request.Request(
                        u, urllib.parse.urlencode(d).encode(), {"User-Agent": "parcel-research/0.1"}
                    ),
                    timeout=90,
                )
            )
            if "error" in r:
                raise Exception(r["error"])
            return r
        except Exception as e:
            err = e
    raise err


def allf(svc, layer, **p):
    n = q(svc, layer, **{**p, "returnCountOnly": "true", "f": "json"})["count"]
    oid = q(svc, layer, **{**p, "returnIdsOnly": "true", "f": "json"})["objectIdFieldName"]
    with cf.ThreadPoolExecutor(6) as ex:
        rs = list(
            ex.map(
                lambda o: q(svc, layer, **{**p, "resultOffset": o, "resultRecordCount": 2000, "orderByFields": oid}),
                range(0, n, 2000),
            )
        )
    fs = [f for r in rs for f in r["features"]]
    print(svc, n, len(fs), flush=True)
    assert n == len(fs)
    return fs


jobs = {
    "ca": ("CharacterAreas_NewOP", 36, {}),
    "elu": ("2025_Existing_Land_Use", 0, {}),
    "zon": ("Mississauga_Zoning_Bylaw", 0, dict(where="ZONE_CODE LIKE 'E%'")),
    "biz": (
        "2025_Mississauga_Business_Directory",
        0,
        dict(
            outFields="OBJECTID,BusinessName,EmplRange,NAICSSector,NAICSDescription,WebAddress,StreetAddress,BuildingNo,UnitNo,PostalCode,CHArea"
        ),
    ),
    "permits": ("Issued_Building_Permits", 0, dict(where="ISSUE_DATE >= DATE '2023-01-01' AND FILE_TYPE IS NOT NULL")),
    "sp": ("Site_Plan_Applications", 0, {}),
    "rz": ("Rezoning_Applications", 0, {}),
    "bld": ("Building_Footprints_2024", 0, dict(where="Shape__Area>700")),
    "par": ("City_of_Mississauga_Parcels", 0, dict(where="GIS_AREA>1000", outFields="FID,CITY_PIN,GIS_AREA")),
    "addr": ("Address", 0, dict(outFields="FID,STNO,UNIT_NO,FULLNAME,CITY_PIN")),
    "st": ("StreetCentreline", 0, dict(outFields="FID,FULLNAME,TYPE")),
}
RAW.mkdir(exist_ok=True)
for k in sys.argv[1:] or jobs:
    s, l, p = jobs[k]
    json.dump(allf(s, l, **p), (RAW / f"{k}.json").open("w"))
