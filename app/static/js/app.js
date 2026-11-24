import {
  calculateEfficiency,
  compareConfigurations,
  deleteSavedConfiguration,
  fetchHealth,
  listSavedConfigurations,
  saveConfiguration,
} from "./api.js";
import { updateComparisonCharts, updateSingleCharts } from "./charts.js";

/**
 * Main frontend controller coordinating calculator, charts, comparisons, and SQLite history.
 */

const SAMPLE_CONFIGURATIONS = [
  {
    configuration_name: "Configuration A: Traditional Data Centre",
    unit: "kW",
    it_equipment_power: 500,
    cooling_power: 250,
    total_facility_power: 900,
  },
  {
    configuration_name: "Configuration B: Improved Cooling System",
    unit: "kW",
    it_equipment_power: 500,
    cooling_power: 150,
    total_facility_power: 750,
  },
  {
    configuration_name: "Configuration C: Optimized Infrastructure",
    unit: "kW",
    it_equipment_power: 500,
    cooling_power: 80,
    total_facility_power: 625,
  },
];

const state = {
  activeResult: null,
  directItMode: false,
  comparisonConfigs: SAMPLE_CONFIGURATIONS.map((item) => ({ ...item })),
  historyEnabled: true,
};

const els = {
  healthPill: document.getElementById("health-pill"),
  healthText: document.getElementById("health-text"),
  calcForm: document.getElementById("calculator-form"),
  calcName: document.getElementById("calc-name"),
  calcUnit: document.getElementById("calc-unit"),
  directItToggle: document.getElementById("direct-it-toggle"),
  itBreakdownFields: document.getElementById("it-breakdown-fields"),
  itDirectField: document.getElementById("it-direct-field"),
  calcServers: document.getElementById("calc-servers"),
  calcStorage: document.getElementById("calc-storage"),
  calcNetworking: document.getElementById("calc-networking"),
  calcItDirect: document.getElementById("calc-it-direct"),
  computedItPreview: document.getElementById("computed-it-preview"),
  calcCooling: document.getElementById("calc-cooling"),
  calcTotal: document.getElementById("calc-total"),
  calcFeedback: document.getElementById("calc-feedback"),
  btnCalculate: document.getElementById("btn-calculate"),
  btnLoadExample: document.getElementById("btn-load-example"),
  btnAddToCompare: document.getElementById("btn-add-to-compare"),
  btnSaveHistory: document.getElementById("btn-save-history"),
  activeConfigSubtitle: document.getElementById("active-config-subtitle"),
  kpiPue: document.getElementById("kpi-pue"),
  kpiStatusBadge: document.getElementById("kpi-status-badge"),
  kpiDcie: document.getElementById("kpi-dcie"),
  kpiDcieBadge: document.getElementById("kpi-dcie-badge"),
  kpiDcieProgress: document.getElementById("kpi-dcie-progress"),
  kpiTotalPower: document.getElementById("kpi-total-power"),
  kpiItSummary: document.getElementById("kpi-it-summary"),
  kpiOtherPower: document.getElementById("kpi-other-power"),
  kpiCoolingSummary: document.getElementById("kpi-cooling-summary"),
  pueExplanationText: document.getElementById("pue-explanation-text"),
  dcieExplanationText: document.getElementById("dcie-explanation-text"),
  idealPueNote: document.getElementById("ideal-pue-note"),
  singleRecommendationsList: document.getElementById("single-recommendations-list"),
  comparisonAddForm: document.getElementById("comparison-add-form"),
  cmpName: document.getElementById("cmp-name"),
  cmpIt: document.getElementById("cmp-it"),
  cmpCooling: document.getElementById("cmp-cooling"),
  cmpTotal: document.getElementById("cmp-total"),
  comparisonFeedback: document.getElementById("comparison-feedback"),
  comparisonSummary: document.getElementById("comparison-summary"),
  comparisonTableBody: document.getElementById("comparison-table-body"),
  comparisonRecommendationsList: document.getElementById("comparison-recommendations-list"),
  btnResetPresets: document.getElementById("btn-reset-presets"),
  btnRefreshHistory: document.getElementById("btn-refresh-history"),
  historyFeedback: document.getElementById("history-feedback"),
  historyTableBody: document.getElementById("history-table-body"),
};

function formatPower(value, unit) {
  const num = Number(value);
  const formatted = Number.isInteger(num) ? String(num) : num.toFixed(2).replace(/\.?0+$/, "");
  return `${formatted} ${unit}`;
}

function showAlert(container, message, variant = "error") {
  container.textContent = message;
  container.className = `alert alert-${variant}`;
}

function clearAlert(container) {
  container.textContent = "";
  container.className = "alert hidden";
}

function parseFiniteInput(inputEl, label, { allowZero = false } = {}) {
  const raw = inputEl.value.trim();
  if (!raw) {
    throw new Error(`${label} is required.`);
  }
  const num = Number(raw);
  if (!Number.isFinite(num)) {
    throw new Error(`${label} must be a valid finite number.`);
  }
  if (allowZero ? num < 0 : num <= 0) {
    throw new Error(
      allowZero ? `${label} cannot be negative.` : `${label} must be greater than zero.`
    );
  }
  return num;
}

function syncUnitLabels() {
  const unit = els.calcUnit.value;
  document.querySelectorAll(".unit-label").forEach((node) => {
    node.textContent = unit;
  });
  const cmpUnit =
    state.comparisonConfigs.length > 0 ? state.comparisonConfigs[0].unit : unit;
  document.querySelectorAll(".cmp-unit-label").forEach((node) => {
    node.textContent = cmpUnit;
  });
  updateItPreview();
}

function updateItPreview() {
  const unit = els.calcUnit.value;
  let previewVal = 0;

  if (state.directItMode) {
    const val = Number(els.calcItDirect.value);
    previewVal = Number.isFinite(val) && val > 0 ? val : 0;
  } else {
    const s = Number(els.calcServers.value) || 0;
    const st = Number(els.calcStorage.value) || 0;
    const n = Number(els.calcNetworking.value) || 0;
    previewVal = s + st + n;
  }

  els.computedItPreview.textContent = formatPower(Math.max(0, previewVal), unit);
}

function buildCalculatorPayload({ requireName = false } = {}) {
  const unit = els.calcUnit.value;
  const name = els.calcName.value.trim();

  if (requireName && !name) {
    throw new Error("Please enter a Configuration Name before saving or comparing.");
  }

  const cooling = parseFiniteInput(els.calcCooling, "Cooling equipment power", { allowZero: true });
  const total = parseFiniteInput(els.calcTotal, "Total facility power", { allowZero: false });

  const payload = {
    unit,
    cooling_power: cooling,
    total_facility_power: total,
  };

  if (name) {
    payload.configuration_name = name;
  }

  let itPower = 0;
  if (state.directItMode) {
    itPower = parseFiniteInput(els.calcItDirect, "IT equipment power", { allowZero: false });
    payload.it_equipment_power = itPower;
  } else {
    const servers = parseFiniteInput(els.calcServers, "Servers power", { allowZero: true });
    const storage = parseFiniteInput(els.calcStorage, "Storage power", { allowZero: true });
    const networking = parseFiniteInput(els.calcNetworking, "Networking power", { allowZero: true });
    itPower = servers + storage + networking;
    if (itPower <= 0) {
      throw new Error(
        "Combined IT equipment power (servers + storage + networking) must be greater than zero."
      );
    }
    payload.servers_power = servers;
    payload.storage_power = storage;
    payload.networking_power = networking;
  }

  if (total < itPower + cooling) {
    throw new Error(
      `Total facility power (${total} ${unit}) must be greater than or equal to IT + Cooling power (${itPower + cooling} ${unit}).`
    );
  }

  return payload;
}

function createStatusBadge(statusText, tier) {
  const span = document.createElement("span");
  span.className = `status-badge tier-${tier}`;
  span.textContent = statusText;
  return span;
}

function renderRecommendationCards(container, recommendations) {
  container.replaceChildren();
  if (!recommendations || recommendations.length === 0) {
    const empty = document.createElement("p");
    empty.className = "section-desc";
    empty.textContent = "No recommendations available.";
    container.appendChild(empty);
    return;
  }

  recommendations.forEach((rec) => {
    const card = document.createElement("article");
    card.className = `rec-card severity-${rec.severity || "info"}`;

    const title = document.createElement("h4");
    title.className = "rec-title";
    title.textContent = rec.title;

    const msg = document.createElement("p");
    msg.className = "rec-message";
    msg.textContent = rec.message;

    card.append(title, msg);
    container.appendChild(card);
  });
}

function renderCalculationResult(result) {
  state.activeResult = result;
  const unit = result.unit;

  const label = result.configuration_name || "Current Calculation";
  els.activeConfigSubtitle.textContent =
    `${label}: ${formatPower(result.it_equipment_power, unit)} IT, ` +
    `${formatPower(result.cooling_power, unit)} Cooling, ` +
    `${formatPower(result.total_facility_power, unit)} Total Facility Power`;

  els.kpiPue.textContent = result.pue.toFixed(2);
  els.kpiStatusBadge.textContent = result.efficiency_status;
  els.kpiStatusBadge.className = `status-badge tier-${result.efficiency_tier}`;

  els.kpiDcie.textContent = `${result.dcie.toFixed(1)}%`;
  els.kpiDcieBadge.textContent = `${result.dcie.toFixed(1)}%`;
  els.kpiDcieBadge.className = `status-badge tier-${result.efficiency_tier}`;
  els.kpiDcieProgress.style.width = `${Math.min(100, Math.max(0, result.dcie))}%`;

  els.kpiTotalPower.textContent = formatPower(result.total_facility_power, unit);
  els.kpiItSummary.replaceChildren(
    document.createTextNode("IT Equipment: "),
    Object.assign(document.createElement("strong"), {
      textContent: formatPower(result.it_equipment_power, unit),
    }),
    document.createTextNode(` (${result.it_share_percent.toFixed(1)}% of total)`)
  );

  els.kpiOtherPower.textContent = formatPower(result.other_facility_power, unit);
  els.kpiCoolingSummary.replaceChildren(
    document.createTextNode("Cooling: "),
    Object.assign(document.createElement("strong"), {
      textContent: formatPower(result.cooling_power, unit),
    }),
    document.createTextNode(` (${result.cooling_share_percent.toFixed(1)}%) • Other: `),
    Object.assign(document.createElement("strong"), {
      textContent: `${result.other_share_percent.toFixed(1)}%`,
    })
  );

  els.pueExplanationText.textContent = result.pue_explanation;
  els.dcieExplanationText.textContent = result.dcie_explanation;
  els.idealPueNote.textContent = result.ideal_pue_note;

  renderRecommendationCards(els.singleRecommendationsList, result.recommendations);
  updateSingleCharts(result);
}

async function runCalculation() {
  clearAlert(els.calcFeedback);
  els.btnCalculate.disabled = true;
  els.btnCalculate.textContent = "Calculating…";

  try {
    const payload = buildCalculatorPayload();
    const result = await calculateEfficiency(payload);
    renderCalculationResult(result);
  } catch (err) {
    showAlert(els.calcFeedback, err.message, "error");
  } finally {
    els.btnCalculate.disabled = false;
    els.btnCalculate.textContent = "Calculate Efficiency";
  }
}

function addConfigToComparisonList(config) {
  const targetUnit = config.unit || "kW";
  if (state.comparisonConfigs.length > 0 && state.comparisonConfigs[0].unit !== targetUnit) {
    throw new Error(
      `Comparison currently uses ${state.comparisonConfigs[0].unit}. Use matching units or remove existing entries first.`
    );
  }

  let candidateName = config.configuration_name.trim();
  const existingNames = new Set(
    state.comparisonConfigs.map((item) => item.configuration_name.toLowerCase())
  );
  if (existingNames.has(candidateName.toLowerCase())) {
    let suffix = 2;
    while (existingNames.has(`${candidateName} (${suffix})`.toLowerCase())) {
      suffix += 1;
    }
    candidateName = `${candidateName} (${suffix})`;
  }

  state.comparisonConfigs.push({
    ...config,
    configuration_name: candidateName,
  });
}

function renderSinglePendingComparison() {
  els.comparisonTableBody.replaceChildren();
  els.comparisonSummary.textContent =
    "Add at least two configurations to run a side-by-side efficiency comparison and render comparison charts.";
  els.comparisonRecommendationsList.replaceChildren();
  updateComparisonCharts(null);

  if (state.comparisonConfigs.length === 1) {
    const item = state.comparisonConfigs[0];
    const tr = document.createElement("tr");
    const cells = [
      item.configuration_name,
      formatPower(item.it_equipment_power ?? ((item.servers_power || 0) + (item.storage_power || 0) + (item.networking_power || 0)), item.unit),
      formatPower(item.cooling_power, item.unit),
      "—",
      formatPower(item.total_facility_power, item.unit),
      "—",
      "—",
      "Need 1 more",
    ];
    cells.forEach((val) => {
      const td = document.createElement("td");
      td.textContent = val;
      tr.appendChild(td);
    });
    const actionTd = document.createElement("td");
    const removeBtn = document.createElement("button");
    removeBtn.type = "button";
    removeBtn.className = "btn btn-danger-outline";
    removeBtn.textContent = "Remove";
    removeBtn.addEventListener("click", () => {
      state.comparisonConfigs.splice(0, 1);
      runComparison();
    });
    actionTd.appendChild(removeBtn);
    tr.appendChild(actionTd);
    els.comparisonTableBody.appendChild(tr);
  } else {
    const tr = document.createElement("tr");
    const td = document.createElement("td");
    td.colSpan = 9;
    td.className = "empty-state";
    td.textContent = "No configurations in comparison. Add at least two or reset sample presets.";
    tr.appendChild(td);
    els.comparisonTableBody.appendChild(tr);
  }
}

function renderComparisonResponse(data) {
  const unit = data.unit;
  const savingsDetail =
    data.equal_it_load && data.facility_power_difference !== null
      ? ` • Savings at equal IT load: ${formatPower(data.facility_power_difference, unit)}`
      : "";

  els.comparisonSummary.replaceChildren(
    Object.assign(document.createElement("strong"), {
      textContent: `Most Efficient: ${data.best_configuration} (PUE ${data.best_pue.toFixed(2)}, DCiE ${data.best_dcie.toFixed(1)}%)`,
    }),
    document.createTextNode(
      ` vs ${data.worst_configuration} (PUE ${data.worst_pue.toFixed(2)}, DCiE ${data.worst_dcie.toFixed(1)}%)` +
        ` • PUE improvement: ${data.pue_spread.toFixed(2)}${savingsDetail}`
    )
  );

  els.comparisonTableBody.replaceChildren();
  data.results.forEach((res, idx) => {
    const tr = document.createElement("tr");
    const isBest = res.configuration_name === data.best_configuration;
    if (isBest) {
      tr.classList.add("best-row");
    }

    const nameTd = document.createElement("td");
    nameTd.textContent = res.configuration_name || `Config ${idx + 1}`;
    if (isBest) {
      const tag = document.createElement("span");
      tag.className = "status-badge tier-very_efficient";
      tag.style.marginLeft = "0.45rem";
      tag.textContent = "Best";
      nameTd.appendChild(tag);
    }

    const itTd = document.createElement("td");
    itTd.className = "tabular-nums";
    itTd.textContent = formatPower(res.it_equipment_power, unit);

    const coolTd = document.createElement("td");
    coolTd.className = "tabular-nums";
    coolTd.textContent = formatPower(res.cooling_power, unit);

    const otherTd = document.createElement("td");
    otherTd.className = "tabular-nums";
    otherTd.textContent = formatPower(res.other_facility_power, unit);

    const totalTd = document.createElement("td");
    totalTd.className = "tabular-nums";
    totalTd.textContent = formatPower(res.total_facility_power, unit);

    const pueTd = document.createElement("td");
    pueTd.className = "tabular-nums";
    pueTd.style.fontWeight = "700";
    pueTd.textContent = res.pue.toFixed(2);

    const dcieTd = document.createElement("td");
    dcieTd.className = "tabular-nums";
    dcieTd.textContent = `${res.dcie.toFixed(1)}%`;

    const statusTd = document.createElement("td");
    statusTd.appendChild(createStatusBadge(res.efficiency_status, res.efficiency_tier));

    const actionTd = document.createElement("td");
    const removeBtn = document.createElement("button");
    removeBtn.type = "button";
    removeBtn.className = "btn btn-danger-outline";
    removeBtn.textContent = "Remove";
    removeBtn.addEventListener("click", () => {
      state.comparisonConfigs.splice(idx, 1);
      runComparison();
    });
    actionTd.appendChild(removeBtn);

    tr.append(nameTd, itTd, coolTd, otherTd, totalTd, pueTd, dcieTd, statusTd, actionTd);
    els.comparisonTableBody.appendChild(tr);
  });

  renderRecommendationCards(els.comparisonRecommendationsList, data.recommendations);
  updateComparisonCharts(data);
}

async function runComparison() {
  clearAlert(els.comparisonFeedback);
  syncUnitLabels();
  if (state.comparisonConfigs.length < 2) {
    renderSinglePendingComparison();
    return;
  }

  try {
    const data = await compareConfigurations(state.comparisonConfigs);
    renderComparisonResponse(data);
  } catch (err) {
    showAlert(els.comparisonFeedback, err.message, "error");
  }
}

function loadConfigurationIntoCalculator(item) {
  els.calcName.value = item.configuration_name || "";
  els.calcUnit.value = item.unit || "kW";

  const hasBreakdown =
    item.servers_power !== null &&
    item.servers_power !== undefined &&
    item.storage_power !== null &&
    item.storage_power !== undefined &&
    item.networking_power !== null &&
    item.networking_power !== undefined;

  if (hasBreakdown) {
    state.directItMode = false;
    els.directItToggle.checked = false;
    els.itBreakdownFields.classList.remove("hidden");
    els.itDirectField.classList.add("hidden");
    els.calcServers.value = String(item.servers_power);
    els.calcStorage.value = String(item.storage_power);
    els.calcNetworking.value = String(item.networking_power);
  } else {
    state.directItMode = true;
    els.directItToggle.checked = true;
    els.itBreakdownFields.classList.add("hidden");
    els.itDirectField.classList.remove("hidden");
    els.calcItDirect.value = String(item.it_equipment_power);
  }

  els.calcCooling.value = String(item.cooling_power);
  els.calcTotal.value = String(item.total_facility_power);
  syncUnitLabels();
  runCalculation();
  document.getElementById("dashboard").scrollIntoView({ behavior: "smooth" });
}

function renderHistoryTable(data) {
  state.historyEnabled = data.enabled;
  els.historyTableBody.replaceChildren();

  if (!data.enabled) {
    els.btnSaveHistory.disabled = true;
    els.btnSaveHistory.title = "Disabled via ENABLE_HISTORY_DB=false";
    const tr = document.createElement("tr");
    const td = document.createElement("td");
    td.colSpan = 10;
    td.className = "empty-state";
    td.textContent = "Configuration history storage is disabled (ENABLE_HISTORY_DB=false).";
    tr.appendChild(td);
    els.historyTableBody.appendChild(tr);
    return;
  }

  els.btnSaveHistory.disabled = false;
  if (!data.configurations || data.configurations.length === 0) {
    const tr = document.createElement("tr");
    const td = document.createElement("td");
    td.colSpan = 10;
    td.className = "empty-state";
    td.textContent = "No saved configurations yet. Use 'Save to History' in the calculator to persist one.";
    tr.appendChild(td);
    els.historyTableBody.appendChild(tr);
    return;
  }

  data.configurations.forEach((item) => {
    const tr = document.createElement("tr");
    const unit = item.unit;

    const nameTd = document.createElement("td");
    nameTd.style.fontWeight = "600";
    nameTd.textContent = item.configuration_name;

    const itTd = document.createElement("td");
    itTd.className = "tabular-nums";
    itTd.textContent = formatPower(item.it_equipment_power, unit);

    const coolTd = document.createElement("td");
    coolTd.className = "tabular-nums";
    coolTd.textContent = formatPower(item.cooling_power, unit);

    const otherTd = document.createElement("td");
    otherTd.className = "tabular-nums";
    otherTd.textContent = formatPower(item.other_facility_power, unit);

    const totalTd = document.createElement("td");
    totalTd.className = "tabular-nums";
    totalTd.textContent = formatPower(item.total_facility_power, unit);

    const pueTd = document.createElement("td");
    pueTd.className = "tabular-nums";
    pueTd.style.fontWeight = "700";
    pueTd.textContent = item.pue.toFixed(2);

    const dcieTd = document.createElement("td");
    dcieTd.className = "tabular-nums";
    dcieTd.textContent = `${item.dcie.toFixed(1)}%`;

    const statusTd = document.createElement("td");
    statusTd.appendChild(createStatusBadge(item.efficiency_status, item.efficiency_tier));

    const dateTd = document.createElement("td");
    dateTd.className = "tabular-nums";
    dateTd.textContent = item.created_at.replace("T", " ").replace("+00:00", "");

    const actionsTd = document.createElement("td");
    const btnGroup = document.createElement("div");
    btnGroup.className = "btn-row";
    btnGroup.style.marginTop = "0";

    const loadBtn = document.createElement("button");
    loadBtn.type = "button";
    loadBtn.className = "btn btn-secondary btn-sm";
    loadBtn.textContent = "Load";
    loadBtn.addEventListener("click", () => loadConfigurationIntoCalculator(item));

    const compareBtn = document.createElement("button");
    compareBtn.type = "button";
    compareBtn.className = "btn btn-secondary btn-sm";
    compareBtn.textContent = "Compare";
    compareBtn.addEventListener("click", async () => {
      clearAlert(els.comparisonFeedback);
      try {
        addConfigToComparisonList({
          configuration_name: item.configuration_name,
          unit: item.unit,
          it_equipment_power: item.it_equipment_power,
          cooling_power: item.cooling_power,
          total_facility_power: item.total_facility_power,
        });
        await runComparison();
        document.getElementById("comparison").scrollIntoView({ behavior: "smooth" });
      } catch (err) {
        showAlert(els.historyFeedback, err.message, "error");
      }
    });

    const delBtn = document.createElement("button");
    delBtn.type = "button";
    delBtn.className = "btn btn-danger-outline";
    delBtn.textContent = "Delete";
    delBtn.addEventListener("click", async () => {
      clearAlert(els.historyFeedback);
      delBtn.disabled = true;
      try {
        await deleteSavedConfiguration(item.id);
        await loadHistory();
        showAlert(els.historyFeedback, `Deleted '${item.configuration_name}'.`, "info");
      } catch (err) {
        showAlert(els.historyFeedback, err.message, "error");
      }
    });

    btnGroup.append(loadBtn, compareBtn, delBtn);
    actionsTd.appendChild(btnGroup);
    tr.append(nameTd, itTd, coolTd, otherTd, totalTd, pueTd, dcieTd, statusTd, dateTd, actionsTd);
    els.historyTableBody.appendChild(tr);
  });
}

async function loadHistory() {
  clearAlert(els.historyFeedback);
  try {
    const data = await listSavedConfigurations();
    renderHistoryTable(data);
  } catch (err) {
    showAlert(els.historyFeedback, `Could not load history: ${err.message}`, "error");
  }
}

async function refreshHealthStatus() {
  try {
    const health = await fetchHealth();
    const dbLabel =
      health.database === "enabled"
        ? "SQLite Ready"
        : health.database === "disabled"
        ? "History Disabled"
        : "DB Error";

    els.healthPill.classList.toggle("degraded", health.status !== "healthy");
    els.healthText.textContent = `API ${health.status === "healthy" ? "Healthy" : "Degraded"} • ${dbLabel}`;
  } catch {
    els.healthPill.classList.add("degraded");
    els.healthText.textContent = "API Unreachable";
  }
}

function bindEvents() {
  els.calcUnit.addEventListener("change", syncUnitLabels);

  els.directItToggle.addEventListener("change", () => {
    state.directItMode = els.directItToggle.checked;
    els.itBreakdownFields.classList.toggle("hidden", state.directItMode);
    els.itDirectField.classList.toggle("hidden", !state.directItMode);

    if (state.directItMode) {
      const sum =
        (Number(els.calcServers.value) || 0) +
        (Number(els.calcStorage.value) || 0) +
        (Number(els.calcNetworking.value) || 0);
      if (sum > 0) {
        els.calcItDirect.value = String(sum);
      }
    }
    updateItPreview();
  });

  [els.calcServers, els.calcStorage, els.calcNetworking, els.calcItDirect].forEach((input) => {
    input.addEventListener("input", updateItPreview);
  });

  els.calcForm.addEventListener("submit", (event) => {
    event.preventDefault();
    runCalculation();
  });

  els.btnLoadExample.addEventListener("click", () => {
    els.calcName.value = "Reference Data Centre";
    els.calcUnit.value = "kW";
    els.directItToggle.checked = false;
    state.directItMode = false;
    els.itBreakdownFields.classList.remove("hidden");
    els.itDirectField.classList.add("hidden");
    els.calcServers.value = "350";
    els.calcStorage.value = "100";
    els.calcNetworking.value = "50";
    els.calcItDirect.value = "500";
    els.calcCooling.value = "200";
    els.calcTotal.value = "800";
    syncUnitLabels();
    runCalculation();
  });

  els.btnAddToCompare.addEventListener("click", async () => {
    clearAlert(els.calcFeedback);
    clearAlert(els.comparisonFeedback);
    try {
      const payload = buildCalculatorPayload({ requireName: true });
      await calculateEfficiency(payload);
      addConfigToComparisonList(payload);
      await runComparison();
      showAlert(
        els.calcFeedback,
        `Added '${payload.configuration_name}' to Configuration Comparison.`,
        "success"
      );
    } catch (err) {
      showAlert(els.calcFeedback, err.message, "error");
    }
  });

  els.btnSaveHistory.addEventListener("click", async () => {
    clearAlert(els.calcFeedback);
    els.btnSaveHistory.disabled = true;
    try {
      const payload = buildCalculatorPayload({ requireName: true });
      const saved = await saveConfiguration(payload);
      await loadHistory();
      showAlert(
        els.calcFeedback,
        `Saved '${saved.configuration_name}' (PUE ${saved.pue.toFixed(2)}, DCiE ${saved.dcie.toFixed(1)}%) to SQLite history.`,
        "success"
      );
    } catch (err) {
      showAlert(els.calcFeedback, err.message, "error");
    } finally {
      if (state.historyEnabled) {
        els.btnSaveHistory.disabled = false;
      }
    }
  });

  els.comparisonAddForm.addEventListener("submit", async (event) => {
    event.preventDefault();
    clearAlert(els.comparisonFeedback);
    try {
      const name = els.cmpName.value.trim();
      if (!name) {
        throw new Error("Configuration Name is required.");
      }
      const unit =
        state.comparisonConfigs.length > 0
          ? state.comparisonConfigs[0].unit
          : els.calcUnit.value;
      const itPower = parseFiniteInput(els.cmpIt, "IT power", { allowZero: false });
      const cooling = parseFiniteInput(els.cmpCooling, "Cooling power", { allowZero: true });
      const total = parseFiniteInput(els.cmpTotal, "Total facility power", { allowZero: false });

      if (total < itPower + cooling) {
        throw new Error(
          `Total facility power (${total} ${unit}) must be >= IT + Cooling (${itPower + cooling} ${unit}).`
        );
      }

      addConfigToComparisonList({
        configuration_name: name,
        unit,
        it_equipment_power: itPower,
        cooling_power: cooling,
        total_facility_power: total,
      });

      els.comparisonAddForm.reset();
      await runComparison();
    } catch (err) {
      showAlert(els.comparisonFeedback, err.message, "error");
    }
  });

  els.btnResetPresets.addEventListener("click", async () => {
    state.comparisonConfigs = SAMPLE_CONFIGURATIONS.map((item) => ({ ...item }));
    await runComparison();
  });

  els.btnRefreshHistory.addEventListener("click", loadHistory);
}

async function init() {
  bindEvents();
  syncUnitLabels();
  await Promise.all([
    refreshHealthStatus(),
    runCalculation(),
    runComparison(),
    loadHistory(),
  ]);
}

init();
