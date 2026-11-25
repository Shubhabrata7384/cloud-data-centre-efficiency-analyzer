export type PowerUnit = "kW" | "MW" | "W";

export type EfficiencyTier = "ideal" | "very_efficient" | "efficient" | "moderate" | "inefficient";

export type DashboardTab = "calculate" | "compare" | "history";

export type ThemeMode = "light" | "dark";

export interface PowerCalculationRequest {
  configuration_name?: string | null;
  unit: PowerUnit;
  servers_power?: string | number | null;
  storage_power?: string | number | null;
  networking_power?: string | number | null;
  it_equipment_power?: string | number | null;
  cooling_power: string | number;
  total_facility_power: string | number;
}

export interface NamedConfigurationInput extends PowerCalculationRequest {
  configuration_name: string;
}

export interface CompareConfigurationsRequest {
  configurations: NamedConfigurationInput[];
}

export interface RecommendationItem {
  category: string;
  severity: string;
  title: string;
  message: string;
}

export interface PowerCalculationResponse {
  configuration_name?: string | null;
  unit: PowerUnit;
  servers_power?: number | null;
  storage_power?: number | null;
  networking_power?: number | null;
  it_equipment_power: number;
  cooling_power: number;
  other_facility_power: number;
  total_facility_power: number;
  pue: number;
  dcie: number;
  it_share_percent: number;
  cooling_share_percent: number;
  other_share_percent: number;
  efficiency_tier: EfficiencyTier | string;
  efficiency_status: string;
  pue_explanation: string;
  dcie_explanation: string;
  ideal_pue_note: string;
  recommendations: RecommendationItem[];
}

export interface ComparisonChartData {
  labels: string[];
  pue_values: number[];
  dcie_values: number[];
  it_power_values: number[];
  cooling_power_values: number[];
  other_power_values: number[];
}

export interface CompareConfigurationsResponse {
  unit: PowerUnit;
  results: PowerCalculationResponse[];
  best_configuration: string;
  worst_configuration: string;
  best_pue: number;
  worst_pue: number;
  best_dcie: number;
  worst_dcie: number;
  pue_spread: number;
  dcie_spread: number;
  equal_it_load: boolean;
  facility_power_difference?: number | null;
  is_tie: boolean;
  chart_data: ComparisonChartData;
  recommendations: RecommendationItem[];
}

export interface SavedConfigurationItem {
  id: number;
  configuration_name: string;
  unit: PowerUnit;
  servers_power?: number | null;
  storage_power?: number | null;
  networking_power?: number | null;
  it_equipment_power: number;
  cooling_power: number;
  other_facility_power: number;
  total_facility_power: number;
  pue: number;
  dcie: number;
  it_share_percent: number;
  cooling_share_percent: number;
  other_share_percent: number;
  efficiency_tier: EfficiencyTier | string;
  efficiency_status: string;
  created_at: string;
}

export interface ConfigurationPageResponse {
  enabled: boolean;
  items: SavedConfigurationItem[];
  total: number;
  limit: number;
  offset: number;
}

export interface DeleteConfigurationResponse {
  deleted: boolean;
  id: number;
  message: string;
}

export interface LivenessResponse {
  status: string;
  service: string;
  environment: string;
}

export interface HealthResponse {
  status: string;
  service: string;
  environment: string;
  database: string;
  database_ok: boolean;
  history_auth_required: boolean;
  detail?: string;
  code?: string;
  errors?: ApiFieldError[];
}

export interface ApiFieldError {
  field: string;
  message: string;
}

export interface ApiErrorEnvelope {
  detail: string;
  code: string;
  errors: ApiFieldError[];
}
