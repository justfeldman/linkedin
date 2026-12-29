"""What was read in published research, typed in with the page it came from.

Only facts are kept (numbers, names, dates), never the publishers' text or charts. To add a
report: add a source, then its rows. Tests check that totals and prices agree with each other.
"""

READ = "2026-12-29"
AY = "https://www.avisonyoung.ca/documents/d"
SPEAR = "https://spearrealty.ca/wp-content/uploads"
CITY = "https://services6.arcgis.com/hM5ymMLbxIyWTjn2/arcgis/rest/services"
CITY_TERMS = "https://www.arcgis.com/sharing/rest/content/items/961c790805c14d8da258ec91bf4117e3/data"
CBRE = "https://www.cbre.ca/-/media/project/cbre/dotcom/americas/canada-emerald/insights"
CBRE_NOTE = (
    "CBRE's site refused the download (HTTP 403), so none of its numbers are used here. "
    "Open it yourself and type its cap rate into the Valuation studio."
)


def source(id, publisher, title, kind, url, period=None, status="read", terms=None, note=None):
    return dict(
        id=id, publisher=publisher, title=title, kind=kind, url=url, period=period,
        published_on=None, accessed_on=READ if status == "read" else None,
        status=status, terms=terms, note=note,
    )


REPORT_TERMS = "Copyright of the publisher. Facts are cited; text and charts are not copied."
SOURCES = [
    source("ay-cap-2026q3", "Avison Young", "Canadian cap rate and investment trends, Q3 2026", "cap_rate_survey",
           f"{AY}/ca/q3-2026-canadian-cap-rates-and-investment-trends-en", "2026-Q3", terms=REPORT_TERMS,
           note="A survey of market yields by type of building. It is not the cap rate of any one property."),
    source("ay-ind-2026q3", "Avison Young", "Greater Toronto industrial market report, Q3 2026", "market_report",
           f"{AY}/toronto-gta/gta-industrial-market-report-q3-2026", "2026-Q3", terms=REPORT_TERMS),
    source("ay-ind-2026q2", "Avison Young", "Greater Toronto industrial market report, Q2 2026", "market_report",
           f"{AY}/toronto-gta/gta-industrial-market-report-q2-2026-1", "2026-Q2", terms=REPORT_TERMS),
    source("ay-inv-2026q1", "Avison Young", "Greater Toronto investment review, Q1 2026", "market_report",
           f"{AY}/toronto-gta/gta-investment-review-q1-2026", "2026-Q1", terms=REPORT_TERMS),
    source("ay-ind-2025q4", "Avison Young", "Greater Toronto industrial market report, Q4 2025", "market_report",
           f"{AY}/toronto-gta/gta-industrial-market-report_q4-2025", "2025-Q4", terms=REPORT_TERMS),
    source("spear-2026q2", "Spear Realty", "GTA industrial quarterly report, Q2 2026", "market_report",
           f"{SPEAR}/2026/07/GTA-Q2-2026-Quarterly-report.pdf", "2026-Q2", terms=REPORT_TERMS),
    source("spear-2026q1", "Spear Realty", "GTA industrial quarterly report, Q1 2026", "market_report",
           f"{SPEAR}/2026/04/GTA-Quarterly-Report-Q1-2026.pdf", "2026-Q1", terms=REPORT_TERMS),
    source("spear-2025q3", "Spear Realty", "GTA industrial quarterly report, Q3 2025", "market_report",
           f"{SPEAR}/2025/10/Q3_25-GTA-Industrial-Quarterly-Market-Report_-2.pdf", "2025-Q3", terms=REPORT_TERMS),
    source("spear-2025q2", "Spear Realty", "GTA industrial quarterly report, Q2 2025", "market_report",
           f"{SPEAR}/2025/09/SPEAR-REALTY_GTA-INDUSTRIAL-MARKET-REPORT_Q2-2025_.pdf", "2025-Q2", terms=REPORT_TERMS),
    source("spear-2025q1", "Spear Realty", "GTA industrial quarterly report, Q1 2025", "market_report",
           f"{SPEAR}/2025/09/SPEAR-REALTY_GTA-INDUSTRIAL-MARKET-REPORT_Q1-2025-1.pdf", "2025-Q1", terms=REPORT_TERMS),
    source("spear-2024q2", "Spear Realty", "GTA industrial quarterly report, Q2 2024", "market_report",
           f"{SPEAR}/2024/10/SPEAR-REALTY-Q2-2024-INDUSTRIAL-MARKET-REPORT.pdf", "2024-Q2", terms=REPORT_TERMS),
    source("cbre-cap-2026q3", "CBRE", "Canadian Cap Rate Report, Q3 2026", "cap_rate_survey",
           f"{CBRE}/Reports/Cap-rate-report/Q3-2026-Canadian-Cap-Rate-Report-e", "2026-Q3", "not_read", REPORT_TERMS, CBRE_NOTE),
    source("cbre-ind-2026q3", "CBRE", "Canada Industrial Figures, Q3 2026", "market_report",
           f"{CBRE}/Figures/Industrial/Canada-Industrial-Figures-Q3-2026", "2026-Q3", "not_read", REPORT_TERMS, CBRE_NOTE),
]
for key, title, service, period, note in [
    ("city-parcels", "Parcels", "City_of_Mississauga_Parcels", None, "Tax parcels. They do not show ownership and are not a survey."),
    ("city-landuse", "Existing land use, 2025", "2025_Existing_Land_Use", "2025", None),
    ("city-zoning", "Zoning by-law", "Mississauga_Zoning_Bylaw", None, None),
    ("city-areas", "Character areas", "CharacterAreas_NewOP", None, None),
    ("city-buildings", "Building footprints, 2024", "Building_Footprints_2024", "2024", "Outlines seen from the air. Upper floors are not counted."),
    ("city-addresses", "Addresses", "Address", None, None),
    ("city-streets", "Street centrelines", "StreetCentreline", None, None),
    ("city-business", "Business directory, 2025", "2025_Mississauga_Business_Directory", "2025",
     "Businesses that took part in the city's survey. A missing name does not mean an empty building."),
    ("city-permits", "Issued building permits", "Issued_Building_Permits", None, None),
    ("city-siteplans", "Site plan applications", "Site_Plan_Applications", None, None),
    ("city-rezoning", "Rezoning applications", "Rezoning_Applications", None, None),
]:
    SOURCES.append(source(key, "City of Mississauga", title, "municipal_open_data",
                          f"{CITY}/{service}/FeatureServer", period, terms=CITY_TERMS, note=note))

MARKETS = [("gta", "Greater Toronto Area", None), ("gta-west", "GTA West", "gta"), ("gta-central", "GTA Central", "gta"),
           ("gta-north", "GTA North", "gta"), ("gta-east", "GTA East", "gta")]
MARKETS += [(n.lower().replace(" ", "-"), n, "gta-west") for n in
            ["Mississauga", "Brampton", "Oakville", "Burlington", "Milton", "Caledon", "Halton Hills"]]
MARKETS += [(n.lower().replace(" ", "-"), n, "gta-north") for n in ["Vaughan", "Markham", "Richmond Hill"]]
MARKETS += [(n.lower().replace(" ", "-"), n, "gta-central") for n in ["Etobicoke", "North York", "Scarborough"]]
MARKETS += [(n.lower().replace(" ", "-"), n, "gta-east") for n in ["Whitby", "Oshawa", "Pickering"]]

# Avison Young's own table (its data: Altus). Columns: inventory, vacancy %, availability %,
# net absorption, asking net rent, TMI, average sold price per sq ft, completed, under construction.
AY_COLUMNS = ["inventory", "vacancy", "availability", "absorption", "asking_rent", "tmi", "sold_psf", "completed", "under_construction"]
AY_TABLES = {
    ("ay-ind-2026q3", "2026-Q3", 15): """
mississauga  198499300 2.4 5.0 -279400 16.38 4.69 383 215100 925300
brampton     108586000 2.6 5.7 601300 16.22 3.77 341 0 1887400
vaughan      120946600 1.7 3.5 281900 17.64 3.82 414 510000 593900
oakville     31537900 2.8 3.5 72100 16.84 4.54 400 0 0
milton       34921600 3.7 8.4 1590700 15.81 3.04 448 0 0
caledon      24626700 1.5 5.4 -165600 16.79 3.71 395 0 0
burlington   28895000 3.1 5.1 295300 15.33 3.84 402 109000 0
halton-hills 10196500 0.6 0.8 -6200 16.25 4.03 228 0 0
etobicoke    78837700 3.2 4.4 -174300 15.65 4.26 394 0 0
gta-west     437263000 2.6 5.3 2108100 16.24 3.97 381 324100 2812700
gta          957920900 2.6 4.5 2218100 16.06 4.00 378 1285800 5933400""",
    ("ay-ind-2026q2", "2026-Q2", 15): """
mississauga  198427600 2.4 4.6 507500 16.19 4.77 301 0 1042700
brampton     108943500 3.3 6.1 484600 16.43 3.81 320 276700 1825400
vaughan      122655100 1.8 2.8 972400 17.42 3.69 308 586200 1103800
gta-west     431271400 3.0 5.3 3328600 16.26 3.98 390 1360700 7182100
gta          961169200 2.7 4.2 4504700 16.20 4.01 355 1946900 10819200""",
}
# Q4 2025 prints availability before vacancy, so its columns are given in that order.
AY_TABLES_2025 = {
    ("ay-ind-2025q4", "2025-Q4", 17): """
mississauga  198427600 4.5 3.3 816900 16.79 4.45 384 900200 215100
brampton     108943500 4.8 3.6 67000 17.01 3.84 484 1467000 1252900
vaughan      121846300 2.7 1.9 44100 17.68 3.79 451 216700 1621700
oakville     30616400 6.3 4.6 70700 17.27 4.37 394 0 0
milton       31331400 12.1 11.2 1300800 16.18 3.43 403 148400 1762200
caledon      22917300 1.6 1.1 -89400 17.83 2.67 298 911300 3213700
burlington   28434000 4.9 4.1 482900 14.71 4.22 248 0 325000
halton-hills 9951100 10.0 10.0 -250400 16.83 3.87 300 0 0
etobicoke    76855300 3.9 2.6 389400 16.80 4.31 343 47000 0
gta-west     430621400 5.3 4.1 2398400 16.76 3.91 370 3427000 6769000
gta          959377200 4.3 3.2 4190800 16.56 3.98 357 4456100 9120300""",
}
# Spear Realty counts a different set of buildings, so its series is kept apart from Avison Young's.
# Columns: inventory, availability %, vacancy %, net absorption, under construction, asking sale price, asking net rent.
SPEAR_COLUMNS = ["inventory", "availability", "vacancy", "absorption", "under_construction", "asking_psf", "asking_rent"]
SPEAR_TABLES = {
    ("spear-2024q2", "2024-Q2", 6): """
mississauga 165685489 5.26 2.44 -724500 581106 473 16.33
brampton    104258090 6.04 4.36 -1229114 1423991 478 19.72
vaughan     93182609 3.76 1.01 152957 2149717 527 18.94
gta         780918297 4.41 2.46 -1456858 15389790 460 17.48""",
    ("spear-2025q1", "2025-Q1", 5): """
mississauga 167804423 4.96 3.44 -1301084 633308 384 15.35
brampton    104528058 5.03 4.51 -283156 3310247 465 17.44
vaughan     74314072 3.51 3.53 -1210289 178337 482 17.97
gta         773710833 4.74 3.17 -3256380 10850742 405 16.29""",
    ("spear-2025q2", "2025-Q2", 5): """
mississauga 166947323 5.79 4.29 -1057904 581308 399 17.59
brampton    104439280 5.93 5.08 539033 2489557 423 18.03
vaughan     74504076 4.17 3.45 -14507 - 464 18.19
gta         770759442 5.37 4.42 -809510 8584027 393 16.68""",
    ("spear-2025q3", "2025-Q3", 5): """
mississauga 166665823 5.81 4.28 -135397 111000 405 16.69
brampton    104898482 6.17 5.32 544301 2489557 435 17.57
vaughan     75659637 4.19 3.49 498794 1640000 464 17.91
gta         775608345 5.71 4.61 975807 10773961 384 16.75""",
    ("spear-2026q1", "2026-Q1", 5): """
mississauga 167064747 4.77 3.52 1164927 689737 374 16.15
brampton    104466015 8.25 5.02 871757 2827774 605 16.02
vaughan     74689266 3.83 3.97 -209287 1521761 470 16.70
gta         775303283 5.77 4.27 3846622 9285483 406 16.10""",
    ("spear-2026q2", "2026-Q2", 5): """
mississauga 167807842 6.60 3.34 519015 1036638 313 16.61
brampton    104655570 9.72 5.18 62880 3607721 466 15.76
vaughan     75122112 4.14 4.29 -128833 1283011 439 16.38
gta         776636534 6.61 4.23 1286492 9793903 390 15.14""",
}
UNITS = {"inventory": "sf", "vacancy": "%", "availability": "%", "absorption": "sf", "asking_rent": "$/sf/yr net",
         "tmi": "$/sf/yr", "sold_psf": "$/sf", "asking_psf": "$/sf", "completed": "sf", "under_construction": "sf", "cap_rate": "%"}

# Avison Young survey, page 27, Toronto column. Outlook is the survey's expectation for Q4 2026.
CAP_RATES = [
    ("industrial", "New multi-tenant", 5.10, "Stable"), ("industrial", "New single-tenant", 5.25, "Stable"),
    ("industrial", "Mature multi-tenant", 5.35, "Stable"), ("industrial", "Mature single-tenant", 5.50, "Stable"),
    ("office", "Downtown class A", 5.75, "Down"), ("office", "Suburban class A", 8.00, "Down"),
    ("retail", "Anchored strip centre", 5.25, "Stable"), ("retail", "Single-tenant retail", 5.25, "Stable"),
    ("multifamily", "High density urban", 3.90, "Stable"), ("multifamily", "High density suburban", 4.00, "Stable"),
]


def sale(id, address, market, period, price, sf, psf, buyer, seller, sources, *, kind="building", acres=None,
         comparable=True, note=None, city_addresses=()):
    return dict(id=id, address=address, market=market, period=period, price=price, sf=sf, psf=psf, buyer=buyer,
                seller=seller, sources=sources, kind=kind, acres=acres, comparable=comparable, note=note,
                city_addresses=list(city_addresses))


SALES = [
    # Mississauga
    sale("courtneypark-240", "240 Courtneypark Dr E", "mississauga", "2026-Q1", 34_500_000, 107_214, 321.79,
         ["WP Innova"], ["Crestpoint Real Estate Investments"], [("spear-2026q1", 4)], city_addresses=["240 COURTNEYPARK DR E"]),
    sale("abilene-520", "520 Abilene Dr", "mississauga", "2026-Q1", 28_500_000, 101_421, 281.01,
         ["Grosnor Distribution Inc."], ["OK Tire"], [("spear-2026q1", 4)], city_addresses=["520 ABILENE DR"]),
    sale("shawson-5919", "5919 Shawson Dr", "mississauga", "2026-Q1", 95_000_000, None, 1866,
         ["Manitoulin Transport"], ["Reimer Group"], [("ay-inv-2026q1", 7)], comparable=False, acres=15,
         note="Truck terminal. The price per square foot includes 15 acres of land, so it says little about buildings. The report gives no building size.",
         city_addresses=["5919 SHAWSON DR"]),
    sale("carttera-cf", "Carttera to Cadillac Fairview portfolio", "gta-west", "2026-Q1", 195_240_000, None, 358,
         ["Cadillac Fairview"], ["Carttera"], [("ay-inv-2026q1", 7)], kind="portfolio", comparable=False,
         note="Several buildings in GTA West. The report names no addresses or sizes."),
    sale("matheson-400", "400 Matheson Blvd E", "mississauga", "2025-Q4", 39_700_000, 115_200, 345,
         ["Crestpoint Real Estate Investments", "Mantella Corporation"], ["Pure Industrial"], [("ay-ind-2025q4", 16), ("ay-ind-2025q4", 8)],
         note="The report's table names Crestpoint alone; its text on page 8 names Mantella and Crestpoint.",
         city_addresses=["400 MATHESON BLVD E"]),
    sale("desjardins-portfolio", "Desjardins portfolio, several addresses", "mississauga", "2025-Q2", 120_000_000, 395_567, 303,
         ["Crestpoint Real Estate Investments"], ["Desjardins"], [("spear-2025q2", 4)], kind="portfolio",
         note="Sold together. The report names no addresses, so the buildings cannot be placed on the map."),
    sale("northwest-6865", "6865 Northwest Dr", "mississauga", "2025-Q2", 44_000_000, 140_759, 313,
         ["Janda Inc."], ["Triovest"], [("spear-2025q2", 4)], city_addresses=["6865 NORTHWEST DR"]),
    sale("northwest-6435", "6435 & 6451 Northwest Dr", "mississauga", "2025-Q1", 100_000_000, 395_781, 253,
         ["Groupe Montoni"], ["Flynn Groupe"], [("spear-2025q1", 4)], city_addresses=["6435 NORTHWEST DR", "6451 NORTHWEST DR"]),
    sale("argentia-2250", "2250 - 2290 Argentia Rd", "mississauga", "2025-Q1", 44_000_000, 162_043, None,
         ["Kinvest Corporation"], ["GWL Realty Advisors"], [("spear-2025q1", 4)],
         note="The report prints the building size where the price per square foot belongs. Ours is price divided by size.",
         city_addresses=["2250 ARGENTIA RD", "2290 ARGENTIA RD"]),
    sale("hazelhurst-580", "580 Hazelhurst Rd", "mississauga", "2026-Q3", 12_000_000, None, None,
         ["Ghella Canada Ltd."], ["580 Hazelhurst Road GP Inc."], [("ay-ind-2026q3", 14)], kind="land", acres=3.78,
         comparable=False, city_addresses=["580 HAZELHURST RD"]),
    sale("hurontario-land", "Hurontario St (no number given)", "mississauga", "2026-Q2", 18_000_000, None, None,
         ["Citigroup"], ["Orlando Corporation"], [("ay-ind-2026q2", 14)], kind="land", acres=7.80, comparable=False),
    # Rest of the GTA
    sale("harvester-3100", "3100 Harvester Rd", "burlington", "2026-Q3", 35_700_000, 121_800, 293, ["CanFirst Capital Management"], ["BentallGreenOak"], [("ay-ind-2026q3", 14)]),
    sale("creditstone-750", "750 Creditstone Rd", "vaughan", "2026-Q3", 115_000_000, 346_000, 332, ["Zzen Group"], ["CPP Investments", "Dream Industrial REIT"], [("ay-ind-2026q3", 14)]),
    sale("aviva-200", "200 Aviva Park Dr", "vaughan", "2026-Q3", 62_000_000, 273_200, 227, ["Pure Industrial"], ["The ODP Group"], [("ay-ind-2026q3", 14)]),
    sale("pippin-121", "121 Pippin Rd", "vaughan", "2026-Q3", 56_900_000, 169_500, 336, ["Zzen Group"], ["Dream Industrial REIT"], [("ay-ind-2026q3", 14)]),
    sale("alden-10", "10 Alden Rd", "markham", "2026-Q3", 41_700_000, 150_000, 278, ["KingSett Capital"], ["Carestate Ltd."], [("ay-ind-2026q3", 14)]),
    sale("walker-89", "89 Walker Dr", "brampton", "2026-Q2", 100_000_000, 345_002, 289.85, ["Mapei"], ["Healthcare of Ontario Pension Plan"], [("spear-2026q2", 4)]),
    sale("airport-9273", "9273 Airport Rd", "brampton", "2026-Q2", 126_800_000, 1_118_100, 227, ["Brookfield Asset Management"], ["Concert Properties"], [("ay-ind-2026q2", 14)],
         comparable=False, note="The report's three figures do not agree: price divided by size is $113, not the $227 it prints. A part interest is one possible reason. Not used as a comparable."),
    sale("torbram-8875", "8875 Torbram Rd", "brampton", "2026-Q2", 123_000_000, 895_300, 275, ["Brookfield Asset Management"], ["Concert Properties"], [("ay-ind-2026q2", 14)],
         comparable=False, note="The report's three figures do not agree: price divided by size is $137, not the $275 it prints. A part interest is one possible reason. Not used as a comparable."),
    sale("morningside-2750", "2750 Morningside Ave", "scarborough", "2026-Q2", 112_350_000, 333_638, 336.74, ["GWL Realty Advisors"], ["Oxford Properties"], [("spear-2026q2", 4), ("ay-ind-2026q2", 14)]),
    sale("bowes-575", "575 Bowes Rd", "vaughan", "2026-Q2", 15_850_000, 140_000, 113.21, ["Talize Inc"], ["Winggold Properties Limited"], [("spear-2026q2", 4)],
         note="Far below the other sales. The report does not say why."),
    sale("administration-62", "62 Administration Rd", "vaughan", "2026-Q2", 44_650_000, 112_973, 395.23, ["Combined Metal Industries Inc"], ["Reimer World Properties Corp"], [("spear-2026q2", 4)]),
    sale("langstaff-2777", "2777 Langstaff Rd", "vaughan", "2026-Q1", 134_700_000, 471_051, 285.96, ["Toro Group of Companies"], ["Pure Industrial"], [("spear-2026q1", 4), ("ay-inv-2026q1", 7)]),
    sale("walkers-1121", "1121 Walkers Line", "burlington", "2025-Q4", 60_500_000, 288_200, 210, ["Axia Real Assets"], ["CanFirst Capital Management"], [("ay-ind-2025q4", 16)]),
    sale("precidio-5", "5 Precidio Crt", "brampton", "2025-Q4", 52_000_000, 202_800, 256, ["Pure Industrial"], ["BentallGreenOak"], [("ay-ind-2025q4", 16)]),
    sale("evans-191", "191 Evans Ave", "etobicoke", "2025-Q4", 37_000_000, 134_200, 276, ["TK Fresh Produce"], ["Transmetro Properties"], [("ay-ind-2025q4", 16)]),
    sale("steeles-11400", "11400 Steeles Ave E", "halton-hills", "2025-Q3", 143_000_000, 639_839, 223, ["Sun Life Assurance Co."], ["I.G. Investment Management"], [("spear-2025q3", 4)]),
    sale("norseman-197", "197 Norseman St", "etobicoke", "2025-Q3", 67_045_500, 251_394, 267, ["W.P. Carey Inc."], ["Barrett Family Foundation"], [("spear-2025q3", 4)]),
    sale("south-service-1218", "1218 South Service Rd", "oakville", "2025-Q2", 59_175_000, 256_101, 231, ["Dream Industrial REIT"], ["Crestpoint Real Estate Investments"], [("spear-2025q2", 4)]),
    sale("precidio-50", "50 Precidio Crt & 100 Corporation Dr", "brampton", "2025-Q2", 44_550_000, 139_759, 319, ["Lotus Capital Corp"], ["Manna Industrial"], [("spear-2025q2", 4)]),
    sale("airport-7900", "7900 Airport Rd", "brampton", "2025-Q1", 253_000_000, 744_265, 340, ["Crestpoint Real Estate Investments", "PSP Investments"], ["Unilever Canada Inc."], [("spear-2025q1", 4)]),
    sale("north-park-2600", "2600 North Park Dr", "brampton", "2024-Q2", 110_000_000, 331_027, 332, ["1000144109 Ontario Inc."], ["Oxford Properties"], [("spear-2024q2", 4)]),
    sale("precidio-15", "15 Precidio Crt", "brampton", "2024-Q2", 45_200_000, 173_975, 259, ["Pure Industrial"], ["AIMCo"], [("spear-2024q2", 4)], note="Part of a portfolio sale, so the price is a share of a larger one."),
]
