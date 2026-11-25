-- Migration 002: Rebuild configurations with exact Decimal TEXT columns, CHECK constraints, and created_at index.
CREATE TABLE configurations_new (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    configuration_name TEXT NOT NULL CHECK (length(trim(configuration_name)) > 0),
    unit TEXT NOT NULL DEFAULT 'kW' CHECK (unit IN ('kW', 'MW', 'W')),
    servers_power TEXT CHECK (servers_power IS NULL OR CAST(servers_power AS REAL) >= 0.0),
    storage_power TEXT CHECK (storage_power IS NULL OR CAST(storage_power AS REAL) >= 0.0),
    networking_power TEXT CHECK (networking_power IS NULL OR CAST(networking_power AS REAL) >= 0.0),
    it_equipment_power TEXT NOT NULL CHECK (CAST(it_equipment_power AS REAL) > 0.0),
    cooling_power TEXT NOT NULL CHECK (CAST(cooling_power AS REAL) >= 0.0),
    total_facility_power TEXT NOT NULL CHECK (CAST(total_facility_power AS REAL) > 0.0),
    other_facility_power TEXT NOT NULL CHECK (CAST(other_facility_power AS REAL) >= 0.0),
    pue TEXT NOT NULL CHECK (CAST(pue AS REAL) >= 1.0),
    dcie TEXT NOT NULL CHECK (CAST(dcie AS REAL) >= 0.0 AND CAST(dcie AS REAL) <= 100.0),
    it_share_percent TEXT NOT NULL CHECK (CAST(it_share_percent AS REAL) >= 0.0 AND CAST(it_share_percent AS REAL) <= 100.0),
    cooling_share_percent TEXT NOT NULL CHECK (CAST(cooling_share_percent AS REAL) >= 0.0 AND CAST(cooling_share_percent AS REAL) <= 100.0),
    other_share_percent TEXT NOT NULL CHECK (CAST(other_share_percent AS REAL) >= 0.0 AND CAST(other_share_percent AS REAL) <= 100.0),
    efficiency_tier TEXT NOT NULL CHECK (efficiency_tier IN ('ideal', 'very_efficient', 'efficient', 'moderate', 'inefficient')),
    efficiency_status TEXT NOT NULL CHECK (length(trim(efficiency_status)) > 0),
    created_at TEXT NOT NULL CHECK (length(trim(created_at)) > 0)
);

INSERT INTO configurations_new (
    id,
    configuration_name,
    unit,
    servers_power,
    storage_power,
    networking_power,
    it_equipment_power,
    cooling_power,
    total_facility_power,
    other_facility_power,
    pue,
    dcie,
    it_share_percent,
    cooling_share_percent,
    other_share_percent,
    efficiency_tier,
    efficiency_status,
    created_at
)
SELECT
    id,
    configuration_name,
    unit,
    CASE WHEN servers_power IS NULL THEN NULL ELSE CAST(servers_power AS TEXT) END,
    CASE WHEN storage_power IS NULL THEN NULL ELSE CAST(storage_power AS TEXT) END,
    CASE WHEN networking_power IS NULL THEN NULL ELSE CAST(networking_power AS TEXT) END,
    CAST(it_equipment_power AS TEXT),
    CAST(cooling_power AS TEXT),
    CAST(total_facility_power AS TEXT),
    CAST(other_facility_power AS TEXT),
    CAST(pue AS TEXT),
    CAST(dcie AS TEXT),
    CAST(it_share_percent AS TEXT),
    CAST(cooling_share_percent AS TEXT),
    CAST(other_share_percent AS TEXT),
    efficiency_tier,
    efficiency_status,
    created_at
FROM configurations;

DROP TABLE configurations;
ALTER TABLE configurations_new RENAME TO configurations;
CREATE INDEX IF NOT EXISTS idx_configurations_created_at ON configurations (created_at);
