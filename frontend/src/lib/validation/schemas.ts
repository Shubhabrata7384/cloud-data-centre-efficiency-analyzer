import {
  boolean,
  config,
  enum as zodEnum,
  object,
  string,
  superRefine,
  type infer as ZodInfer,
} from "zod/mini";
import type { PowerCalculationRequest, PowerUnit } from "../api/types";
import {
  assertTotalCoversLoad,
  isBlankInput,
  parseStrictDecimal,
  resolveItPower,
  validatePowerBound,
} from "../decimal";

// Prevent Zod v4 from probing `new Function("")` under strict `script-src 'self'` CSP.
config({ jitless: true });

export const MAX_CONFIGURATION_NAME_LENGTH = 100;

export const powerUnitSchema = zodEnum(["kW", "MW", "W"]);

type IssueAdder = {
  addIssue: (issue: { code: "custom"; path: (string | number)[]; message: string }) => void;
};

function validateNumericField(
  raw: unknown,
  unit: PowerUnit,
  opts: { label: string; path: (string | number)[]; allowZero: boolean; optional: boolean },
  ctx: IssueAdder
): string | undefined {
  if (opts.optional && isBlankInput(raw)) {
    return undefined;
  }
  const parsed = parseStrictDecimal(raw, opts.label);
  if (!parsed.ok) {
    ctx.addIssue({ code: "custom", path: opts.path, message: parsed.reason });
    return undefined;
  }
  if (opts.allowZero ? parsed.value.lt(0) : parsed.value.lte(0)) {
    ctx.addIssue({
      code: "custom",
      path: opts.path,
      message: opts.allowZero
        ? `${opts.label} cannot be negative.`
        : `${opts.label} must be greater than zero.`,
    });
    return undefined;
  }
  const bound = validatePowerBound(parsed.value, unit, opts.label);
  if (!bound.ok) {
    ctx.addIssue({ code: "custom", path: opts.path, message: bound.error });
    return undefined;
  }
  return parsed.trimmed;
}

function validateFacilityConsistency(
  data: {
    unit: PowerUnit;
    servers_power?: unknown;
    storage_power?: unknown;
    networking_power?: unknown;
    it_equipment_power?: unknown;
    cooling_power: unknown;
    total_facility_power: unknown;
  },
  ctx: IssueAdder
): void {
  const serversValid = validateNumericField(
    data.servers_power,
    data.unit,
    { label: "Servers power", path: ["servers_power"], allowZero: true, optional: true },
    ctx
  );
  const storageValid = validateNumericField(
    data.storage_power,
    data.unit,
    { label: "Storage power", path: ["storage_power"], allowZero: true, optional: true },
    ctx
  );
  const networkingValid = validateNumericField(
    data.networking_power,
    data.unit,
    { label: "Networking power", path: ["networking_power"], allowZero: true, optional: true },
    ctx
  );
  const directItValid = validateNumericField(
    data.it_equipment_power,
    data.unit,
    { label: "IT equipment power", path: ["it_equipment_power"], allowZero: false, optional: true },
    ctx
  );
  const coolingValid = validateNumericField(
    data.cooling_power,
    data.unit,
    { label: "Cooling power", path: ["cooling_power"], allowZero: true, optional: false },
    ctx
  );
  const totalValid = validateNumericField(
    data.total_facility_power,
    data.unit,
    {
      label: "Total facility power",
      path: ["total_facility_power"],
      allowZero: false,
      optional: false,
    },
    ctx
  );

  const hasSubError =
    (!isBlankInput(data.servers_power) && serversValid === undefined) ||
    (!isBlankInput(data.storage_power) && storageValid === undefined) ||
    (!isBlankInput(data.networking_power) && networkingValid === undefined) ||
    (!isBlankInput(data.it_equipment_power) && directItValid === undefined);

  if (hasSubError) {
    return;
  }

  const itRes = resolveItPower(data.it_equipment_power, {
    unit: data.unit,
    servers: data.servers_power,
    storage: data.storage_power,
    networking: data.networking_power,
  });

  if (!itRes.ok) {
    ctx.addIssue({
      code: "custom",
      path: [itRes.field],
      message: itRes.error,
    });
    return;
  }

  if (coolingValid !== undefined && totalValid !== undefined) {
    const covers = assertTotalCoversLoad(totalValid, itRes.itPower, coolingValid, data.unit);
    if (!covers.ok) {
      ctx.addIssue({
        code: "custom",
        path: ["total_facility_power"],
        message: covers.error,
      });
    }
  }
}

export const calculatorFormSchema = object({
  configuration_name: string(),
  unit: powerUnitSchema,
  use_breakdown: boolean(),
  cross_check_direct_it: boolean(),
  servers_power: string(),
  storage_power: string(),
  networking_power: string(),
  it_equipment_power: string(),
  cooling_power: string(),
  total_facility_power: string(),
}).check(
  superRefine((data, ctx) => {
    if (data.configuration_name.length > MAX_CONFIGURATION_NAME_LENGTH) {
      ctx.addIssue({
        code: "custom",
        path: ["configuration_name"],
        message: "Configuration name cannot exceed 100 characters.",
      });
    }
    const hasSubsystems =
      data.use_breakdown &&
      (!isBlankInput(data.servers_power) ||
        !isBlankInput(data.storage_power) ||
        !isBlankInput(data.networking_power));

    validateFacilityConsistency(
      {
        unit: data.unit,
        servers_power: data.use_breakdown ? data.servers_power : undefined,
        storage_power: data.use_breakdown ? data.storage_power : undefined,
        networking_power: data.use_breakdown ? data.networking_power : undefined,
        it_equipment_power:
          !hasSubsystems || data.cross_check_direct_it ? data.it_equipment_power : undefined,
        cooling_power: data.cooling_power,
        total_facility_power: data.total_facility_power,
      },
      ctx
    );
  })
);

export type CalculatorFormValues = ZodInfer<typeof calculatorFormSchema>;

export const DEFAULT_CALCULATOR_VALUES: CalculatorFormValues = {
  configuration_name: "Reference Data Centre",
  unit: "kW",
  use_breakdown: true,
  cross_check_direct_it: false,
  servers_power: "350",
  storage_power: "100",
  networking_power: "50",
  it_equipment_power: "500",
  cooling_power: "200",
  total_facility_power: "800",
};

export const EMPTY_CALCULATOR_VALUES: CalculatorFormValues = {
  configuration_name: "",
  unit: "kW",
  use_breakdown: false,
  cross_check_direct_it: false,
  servers_power: "",
  storage_power: "",
  networking_power: "",
  it_equipment_power: "",
  cooling_power: "",
  total_facility_power: "",
};

/**
 * Serialize calculator form fields into trimmed Decimal numeric strings, omitting blank subsystems.
 */
export function toCalculationPayload(values: CalculatorFormValues): PowerCalculationRequest {
  const payload: PowerCalculationRequest = {
    unit: values.unit,
    cooling_power: values.cooling_power.trim(),
    total_facility_power: values.total_facility_power.trim(),
  };

  const trimmedName = values.configuration_name.trim();
  if (trimmedName.length > 0) {
    payload.configuration_name = trimmedName;
  }

  const hasSubsystems =
    values.use_breakdown &&
    (!isBlankInput(values.servers_power) ||
      !isBlankInput(values.storage_power) ||
      !isBlankInput(values.networking_power));

  if (hasSubsystems) {
    if (!isBlankInput(values.servers_power)) {
      payload.servers_power = values.servers_power.trim();
    }
    if (!isBlankInput(values.storage_power)) {
      payload.storage_power = values.storage_power.trim();
    }
    if (!isBlankInput(values.networking_power)) {
      payload.networking_power = values.networking_power.trim();
    }
    if (values.cross_check_direct_it && !isBlankInput(values.it_equipment_power)) {
      payload.it_equipment_power = values.it_equipment_power.trim();
    }
  } else {
    payload.it_equipment_power = values.it_equipment_power.trim();
  }

  return payload;
}

export const comparisonEntrySchema = /* @__PURE__ */ (() =>
  object({
    configuration_name: string(),
    unit: powerUnitSchema,
    it_equipment_power: string(),
    cooling_power: string(),
    total_facility_power: string(),
  }).check(
    superRefine((entry, ctx) => {
      const trimmed = entry.configuration_name.trim();
      if (trimmed.length === 0) {
        ctx.addIssue({
          code: "custom",
          path: ["configuration_name"],
          message: "Configuration name is required.",
        });
      } else if (trimmed.length > MAX_CONFIGURATION_NAME_LENGTH) {
        ctx.addIssue({
          code: "custom",
          path: ["configuration_name"],
          message: "Configuration name cannot exceed 100 characters.",
        });
      }
    })
  ))();

function withPrefix(ctx: IssueAdder, prefix: string): IssueAdder {
  return {
    addIssue(issue) {
      ctx.addIssue({
        ...issue,
        path: [prefix, ...issue.path],
      });
    },
  };
}

export const comparisonFormSchema = /* @__PURE__ */ (() =>
  object({
    unit: powerUnitSchema,
    configA: comparisonEntrySchema,
    configB: comparisonEntrySchema,
  }).check(
    superRefine((data, ctx) => {
      validateFacilityConsistency(
        {
          unit: data.unit,
          it_equipment_power: data.configA.it_equipment_power,
          cooling_power: data.configA.cooling_power,
          total_facility_power: data.configA.total_facility_power,
        },
        withPrefix(ctx, "configA")
      );

      validateFacilityConsistency(
        {
          unit: data.unit,
          it_equipment_power: data.configB.it_equipment_power,
          cooling_power: data.configB.cooling_power,
          total_facility_power: data.configB.total_facility_power,
        },
        withPrefix(ctx, "configB")
      );

      const nameA = data.configA.configuration_name.trim().toLowerCase();
      const nameB = data.configB.configuration_name.trim().toLowerCase();
      if (nameA && nameB && nameA === nameB) {
        ctx.addIssue({
          code: "custom",
          path: ["configB", "configuration_name"],
          message: "Duplicate configuration name. Use distinct names for Configuration A and B.",
        });
      }
    })
  ))();

export type ComparisonFormValues = ZodInfer<typeof comparisonFormSchema>;

export const operatorApiKeySchema = /* @__PURE__ */ (() =>
  object({
    apiKey: string().check(
      superRefine((val, ctx) => {
        if (val.trim().length === 0) {
          ctx.addIssue({ code: "custom", path: [], message: "Enter an API key." });
        }
      })
    ),
  }))();

export type OperatorApiKeyValues = ZodInfer<typeof operatorApiKeySchema>;
