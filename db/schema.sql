-- Property-centric model. Properties, companies, transactions and sources are separate, linked records.
-- Every number carries: source, page, period, unit, basis (reported / calculated / estimated), confidence.
PRAGMA foreign_keys = ON;

CREATE TABLE sources (
    id            TEXT PRIMARY KEY,
    publisher     TEXT NOT NULL,
    title         TEXT NOT NULL,
    kind          TEXT NOT NULL CHECK (kind IN ('market_report', 'cap_rate_survey', 'municipal_open_data', 'licence')),
    url           TEXT NOT NULL,
    period        TEXT,             -- what it describes, e.g. 2026-Q3
    published_on  TEXT,             -- null when the document does not say
    accessed_on   TEXT,             -- null when it could not be read
    status        TEXT NOT NULL CHECK (status IN ('read', 'not_read')),
    terms         TEXT,
    note          TEXT
);

CREATE TABLE markets (
    id        TEXT PRIMARY KEY,
    name      TEXT NOT NULL,
    parent_id TEXT REFERENCES markets
);
CREATE TABLE submarkets (
    id        TEXT PRIMARY KEY,
    market_id TEXT NOT NULL REFERENCES markets,
    name      TEXT NOT NULL,
    kind      TEXT NOT NULL,
    geometry  TEXT NOT NULL          -- GeoJSON
);

CREATE TABLE parcels (
    id            TEXT PRIMARY KEY,  -- the city's PIN; permanent
    submarket_id  TEXT REFERENCES submarkets,
    land_sf       REAL NOT NULL CHECK (land_sf > 0),
    zone_code     TEXT,
    longitude     REAL NOT NULL,
    latitude      REAL NOT NULL,
    geometry      TEXT NOT NULL,
    source_id     TEXT NOT NULL REFERENCES sources
);
CREATE TABLE properties (
    id           TEXT PRIMARY KEY,
    parcel_id    TEXT NOT NULL REFERENCES parcels,
    asset_class  TEXT NOT NULL CHECK (asset_class IN ('industrial', 'office', 'retail', 'multifamily', 'other')),
    land_use     TEXT,
    address      TEXT,               -- null when the city lists none
    address_count INTEGER NOT NULL DEFAULT 0
);
CREATE TABLE buildings (
    id            TEXT PRIMARY KEY,
    property_id   TEXT NOT NULL REFERENCES properties,
    footprint_sf  REAL NOT NULL CHECK (footprint_sf > 0),  -- outline from the air, not gross floor area
    geometry      TEXT NOT NULL,
    source_id     TEXT NOT NULL REFERENCES sources
);

CREATE TABLE companies (
    id        TEXT PRIMARY KEY,
    name      TEXT NOT NULL,
    industry  TEXT,
    website   TEXT
);
-- A named person. Empty until somebody adds one: no source here publishes them.
CREATE TABLE contacts (
    id          TEXT PRIMARY KEY,
    company_id  TEXT NOT NULL REFERENCES companies,
    name        TEXT NOT NULL,
    title       TEXT,
    source_id   TEXT NOT NULL REFERENCES sources
);
CREATE TABLE occupancies (
    property_id    TEXT NOT NULL REFERENCES properties,
    company_id     TEXT NOT NULL REFERENCES companies,
    unit           TEXT,
    employees      TEXT,
    as_of          TEXT NOT NULL,
    source_id      TEXT NOT NULL REFERENCES sources,
    PRIMARY KEY (property_id, company_id)
);

CREATE TABLE transactions (
    id                TEXT PRIMARY KEY,
    kind              TEXT NOT NULL CHECK (kind IN ('building', 'portfolio', 'land')),
    address           TEXT NOT NULL,
    market_id         TEXT NOT NULL REFERENCES markets,
    asset_class       TEXT NOT NULL,
    period            TEXT NOT NULL,  -- the quarter reported; closing dates are not published
    price             REAL NOT NULL CHECK (price > 0),
    building_sf       REAL CHECK (building_sf > 0),
    land_acres        REAL CHECK (land_acres > 0),
    reported_psf      REAL,           -- as printed, kept even when it looks wrong
    cap_rate          REAL,           -- only if disclosed
    noi               REAL,           -- only if disclosed
    confidence        TEXT NOT NULL CHECK (confidence IN ('verified', 'reported', 'estimated')),
    comparable        INTEGER NOT NULL CHECK (comparable IN (0, 1)),
    note              TEXT
);
CREATE TABLE transaction_sources (
    transaction_id TEXT NOT NULL REFERENCES transactions,
    source_id      TEXT NOT NULL REFERENCES sources,
    page           INTEGER NOT NULL,
    PRIMARY KEY (transaction_id, source_id, page)
);
CREATE TABLE transaction_parties (
    transaction_id TEXT NOT NULL REFERENCES transactions,
    company_id     TEXT NOT NULL REFERENCES companies,
    role           TEXT NOT NULL CHECK (role IN ('buyer', 'seller')),
    PRIMARY KEY (transaction_id, company_id, role)
);
CREATE TABLE transaction_properties (
    transaction_id TEXT NOT NULL REFERENCES transactions,
    property_id    TEXT NOT NULL REFERENCES properties,
    PRIMARY KEY (transaction_id, property_id)
);
-- Who holds a property, over time. A purchase in a report is evidence, not a title search.
CREATE TABLE ownerships (
    property_id    TEXT NOT NULL REFERENCES properties,
    company_id     TEXT NOT NULL REFERENCES companies,
    basis          TEXT NOT NULL CHECK (basis IN ('registered', 'reported_purchase')),
    since_period   TEXT,
    transaction_id TEXT REFERENCES transactions,
    PRIMARY KEY (property_id, company_id, basis),
    CHECK (basis <> 'reported_purchase' OR transaction_id IS NOT NULL)
);

CREATE TABLE market_metrics (
    market_id   TEXT NOT NULL REFERENCES markets,
    asset_class TEXT NOT NULL,
    segment     TEXT NOT NULL DEFAULT '',
    metric      TEXT NOT NULL,
    period      TEXT NOT NULL,
    value       REAL NOT NULL,
    unit        TEXT NOT NULL,
    basis       TEXT NOT NULL CHECK (basis IN ('reported', 'calculated', 'estimated')),
    source_id   TEXT NOT NULL REFERENCES sources,
    page        INTEGER,
    PRIMARY KEY (market_id, asset_class, segment, metric, period, source_id)
);

CREATE TABLE development (
    id           TEXT PRIMARY KEY,
    property_id  TEXT NOT NULL REFERENCES properties,
    kind         TEXT NOT NULL CHECK (kind IN ('permit', 'site_plan', 'rezoning')),
    status       TEXT,
    filed_on     TEXT,
    issued_on    TEXT,
    est_cost     REAL,
    scope        TEXT,
    description  TEXT,
    source_id    TEXT NOT NULL REFERENCES sources
);
-- A reason to look, computed by a named rule. Never a conclusion.
CREATE TABLE signals (
    property_id TEXT NOT NULL REFERENCES properties,
    rule        TEXT NOT NULL CHECK (rule IN ('sale', 'application', 'major_permit', 'no_occupant', 'low_coverage')),
    detail      TEXT NOT NULL,
    PRIMARY KEY (property_id, rule)
);
