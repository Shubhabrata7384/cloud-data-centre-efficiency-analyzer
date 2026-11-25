import { execFileSync } from "node:child_process";
import { existsSync, readFileSync } from "node:fs";
import { resolve } from "node:path";

const REPO_ROOT = resolve(process.cwd(), "..");
const VENV_PYTHON = resolve(REPO_ROOT, ".venv/bin/python");
const PYTHON_BIN = existsSync(VENV_PYTHON) ? VENV_PYTHON : "python3";

const pyScript = `
import json
from app.main import create_app
from app.config import Settings
app = create_app(Settings(app_env="development", enable_docs=True))
print(json.dumps(app.openapi()))
`;

const rawOpenApi = execFileSync(PYTHON_BIN, ["-c", pyScript], {
  cwd: REPO_ROOT,
  encoding: "utf8",
});
const openapi = JSON.parse(rawOpenApi);

const requiredPaths = [
  "/api/v1/calculate",
  "/api/v1/compare",
  "/api/v1/configurations",
  "/api/v1/configurations/{config_id}",
  "/health/live",
  "/health/ready",
  "/health",
];

for (const path of requiredPaths) {
  if (!openapi.paths?.[path]) {
    throw new Error(`Missing expected backend endpoint in OpenAPI schema: ${path}`);
  }
}

const schemaExpectations = {
  PowerCalculationRequest: [
    "configuration_name",
    "unit",
    "servers_power",
    "storage_power",
    "networking_power",
    "it_equipment_power",
    "cooling_power",
    "total_facility_power",
  ],
  PowerCalculationResponse: [
    "unit",
    "it_equipment_power",
    "cooling_power",
    "other_facility_power",
    "total_facility_power",
    "pue",
    "dcie",
    "it_share_percent",
    "cooling_share_percent",
    "other_share_percent",
    "efficiency_tier",
    "efficiency_status",
    "pue_explanation",
    "dcie_explanation",
    "ideal_pue_note",
    "recommendations",
  ],
  CompareConfigurationsResponse: [
    "unit",
    "results",
    "best_configuration",
    "worst_configuration",
    "best_pue",
    "worst_pue",
    "best_dcie",
    "worst_dcie",
    "pue_spread",
    "dcie_spread",
    "equal_it_load",
    "facility_power_difference",
    "is_tie",
    "chart_data",
    "recommendations",
  ],
  ConfigurationPageResponse: ["enabled", "items", "total", "limit", "offset"],
  HealthResponse: [
    "status",
    "service",
    "environment",
    "database",
    "database_ok",
    "history_auth_required",
  ],
};

const schemas = openapi.components?.schemas ?? {};
for (const [name, fields] of Object.entries(schemaExpectations)) {
  const schema = schemas[name];
  if (!schema) {
    throw new Error(`Missing OpenAPI schema component: ${name}`);
  }
  const props = Object.keys(schema.properties ?? {});
  for (const field of fields) {
    if (!props.includes(field)) {
      throw new Error(`OpenAPI drift detected: ${name} missing property '${field}'`);
    }
  }
}

// Verify frontend types & Zod schemas reference the same fields
const typesSource = readFileSync(resolve(process.cwd(), "src/lib/api/types.ts"), "utf8");
const schemasSource =
  readFileSync(resolve(process.cwd(), "src/lib/validation/schemas.ts"), "utf8") +
  "\n" +
  readFileSync(resolve(process.cwd(), "src/lib/validation/responseSchemas.ts"), "utf8");

for (const fields of Object.values(schemaExpectations)) {
  for (const field of fields) {
    if (!typesSource.includes(field)) {
      throw new Error(`Frontend types.ts missing field '${field}'`);
    }
    if (!schemasSource.includes(field)) {
      throw new Error(`Frontend schemas.ts missing field '${field}'`);
    }
  }
}

console.log("OpenAPI contract parity verified across all /api/v1/* and /health/* schemas.");
