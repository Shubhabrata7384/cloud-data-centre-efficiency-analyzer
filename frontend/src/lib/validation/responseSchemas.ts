import {
  array,
  boolean,
  catch as zodCatch,
  config,
  enum as zodEnum,
  int,
  maximum,
  minimum,
  nonnegative,
  nullable,
  number,
  object,
  optional,
  positive,
  string,
} from "zod/mini";

config({ jitless: true });

const powerUnitSchema = zodEnum(["kW", "MW", "W"]);

export const recommendationSchema = object({
  category: string(),
  severity: string(),
  title: string(),
  message: string(),
});

export const powerCalculationResponseSchema = object({
  configuration_name: optional(nullable(string())),
  unit: powerUnitSchema,
  servers_power: optional(nullable(number())),
  storage_power: optional(nullable(number())),
  networking_power: optional(nullable(number())),
  it_equipment_power: number(),
  cooling_power: number(),
  other_facility_power: number(),
  total_facility_power: number(),
  pue: number(),
  dcie: number(),
  it_share_percent: number(),
  cooling_share_percent: number(),
  other_share_percent: number(),
  efficiency_tier: string(),
  efficiency_status: string(),
  pue_explanation: string(),
  dcie_explanation: string(),
  ideal_pue_note: string(),
  recommendations: array(recommendationSchema),
});

export const comparisonChartDataSchema = object({
  labels: array(string()),
  pue_values: array(number()),
  dcie_values: array(number()),
  it_power_values: array(number()),
  cooling_power_values: array(number()),
  other_power_values: array(number()),
});

export const compareConfigurationsResponseSchema = object({
  unit: powerUnitSchema,
  results: array(powerCalculationResponseSchema),
  best_configuration: string(),
  worst_configuration: string(),
  best_pue: number(),
  worst_pue: number(),
  best_dcie: number(),
  worst_dcie: number(),
  pue_spread: number(),
  dcie_spread: number(),
  equal_it_load: boolean(),
  facility_power_difference: optional(nullable(number())),
  is_tie: boolean(),
  chart_data: comparisonChartDataSchema,
  recommendations: array(recommendationSchema),
});

export const savedConfigurationItemSchema = object({
  id: number().check(int(), positive()),
  configuration_name: string(),
  unit: powerUnitSchema,
  servers_power: optional(nullable(number())),
  storage_power: optional(nullable(number())),
  networking_power: optional(nullable(number())),
  it_equipment_power: number(),
  cooling_power: number(),
  other_facility_power: number(),
  total_facility_power: number(),
  pue: number(),
  dcie: number(),
  it_share_percent: number(),
  cooling_share_percent: number(),
  other_share_percent: number(),
  efficiency_tier: string(),
  efficiency_status: string(),
  created_at: string(),
});

export const configurationPageResponseSchema = object({
  enabled: boolean(),
  items: array(savedConfigurationItemSchema),
  total: number().check(int(), nonnegative()),
  limit: number().check(int(), minimum(1), maximum(200)),
  offset: number().check(int(), nonnegative()),
});

export const deleteConfigurationResponseSchema = object({
  deleted: boolean(),
  id: number().check(int(), positive()),
  message: string(),
});

export const livenessResponseSchema = object({
  status: string(),
  service: string(),
  environment: string(),
});

export const apiFieldErrorSchema = object({
  field: string(),
  message: string(),
});

export const healthResponseSchema = object({
  status: string(),
  service: string(),
  environment: string(),
  database: string(),
  database_ok: boolean(),
  history_auth_required: zodCatch(boolean(), false),
  detail: optional(string()),
  code: optional(string()),
  errors: optional(array(apiFieldErrorSchema)),
});
