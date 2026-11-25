-- Migration 001: Initial configurations table (matches legacy unversioned schema)
CREATE TABLE IF NOT EXISTS configurations (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    configuration_name TEXT NOT NULL,
    unit TEXT NOT NULL DEFAULT 'kW',
    servers_power REAL,
    storage_power REAL,
    networking_power REAL,
    it_equipment_power REAL NOT NULL,
    cooling_power REAL NOT NULL,
    total_facility_power REAL NOT NULL,
    other_facility_power REAL NOT NULL,
    pue REAL NOT NULL,
    dcie REAL NOT NULL,
    it_share_percent REAL NOT NULL,
    cooling_share_percent REAL NOT NULL,
    other_share_percent REAL NOT NULL,
    efficiency_tier TEXT NOT NULL,
    efficiency_status TEXT NOT NULL,
    created_at TEXT NOT NULL
);
