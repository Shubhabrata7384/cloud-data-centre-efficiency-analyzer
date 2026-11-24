/**
 * Chart.js visualization manager for single-configuration and comparison charts.
 */

const chartInstances = {
  itVsCooling: null,
  facilityDistribution: null,
  pueComparison: null,
  dcieComparison: null,
};

function getTierColor(tier) {
  const palette = {
    ideal: "#16a34a",
    very_efficient: "#059669",
    efficient: "#0d9488",
    moderate: "#d97706",
    inefficient: "#dc2626",
  };
  return palette[tier] || "#2563eb";
}

function upsertChart(key, canvasId, config) {
  if (typeof window.Chart !== "function") {
    return;
  }
  const canvas = document.getElementById(canvasId);
  if (!canvas) {
    return;
  }

  if (chartInstances[key]) {
    chartInstances[key].destroy();
  }
  chartInstances[key] = new window.Chart(canvas.getContext("2d"), config);
}

/**
 * Update IT vs Cooling bar chart and Facility Power Distribution doughnut chart.
 */
export function updateSingleCharts(result) {
  const unit = result.unit;

  upsertChart("itVsCooling", "chart-it-vs-cooling", {
    type: "bar",
    data: {
      labels: ["IT Equipment Power", "Cooling Equipment Power"],
      datasets: [
        {
          label: `Power (${unit})`,
          data: [result.it_equipment_power, result.cooling_power],
          backgroundColor: ["#2563eb", "#06b6d4"],
          borderRadius: 6,
          maxBarThickness: 72,
        },
      ],
    },
    options: {
      responsive: true,
      maintainAspectRatio: false,
      plugins: {
        legend: { display: false },
        tooltip: {
          callbacks: {
            label: (ctx) => `${ctx.parsed.y} ${unit}`,
          },
        },
      },
      scales: {
        y: {
          beginAtZero: true,
          title: {
            display: true,
            text: `Power (${unit})`,
          },
        },
      },
    },
  });

  upsertChart("facilityDistribution", "chart-facility-distribution", {
    type: "doughnut",
    data: {
      labels: [
        `IT Equipment (${result.it_share_percent.toFixed(1)}%)`,
        `Cooling (${result.cooling_share_percent.toFixed(1)}%)`,
        `Other Facility (${result.other_share_percent.toFixed(1)}%)`,
      ],
      datasets: [
        {
          data: [
            result.it_equipment_power,
            result.cooling_power,
            result.other_facility_power,
          ],
          backgroundColor: ["#2563eb", "#06b6d4", "#f59e0b"],
          borderColor: "#ffffff",
          borderWidth: 2,
        },
      ],
    },
    options: {
      responsive: true,
      maintainAspectRatio: false,
      cutout: "58%",
      plugins: {
        legend: {
          position: "bottom",
        },
        tooltip: {
          callbacks: {
            label: (ctx) => `${ctx.label}: ${ctx.parsed} ${unit}`,
          },
        },
      },
    },
  });
}

/**
 * Update PUE and DCiE comparison bar charts across configurations.
 */
export function updateComparisonCharts(comparison) {
  if (!comparison || !comparison.results || comparison.results.length === 0) {
    ["pueComparison", "dcieComparison"].forEach((key) => {
      if (chartInstances[key]) {
        chartInstances[key].destroy();
        chartInstances[key] = null;
      }
    });
    return;
  }

  const labels = comparison.chart_data.labels;
  const pueValues = comparison.chart_data.pue_values;
  const dcieValues = comparison.chart_data.dcie_values;
  const barColors = comparison.results.map((item) => getTierColor(item.efficiency_tier));

  upsertChart("pueComparison", "chart-pue-comparison", {
    type: "bar",
    data: {
      labels,
      datasets: [
        {
          label: "Calculated PUE",
          data: pueValues,
          backgroundColor: barColors,
          borderRadius: 6,
          maxBarThickness: 64,
        },
      ],
    },
    options: {
      responsive: true,
      maintainAspectRatio: false,
      plugins: {
        legend: { display: false },
        tooltip: {
          callbacks: {
            label: (ctx) => `PUE: ${Number(ctx.parsed.y).toFixed(2)} (Ideal = 1.00)`,
          },
        },
      },
      scales: {
        y: {
          beginAtZero: true,
          suggestedMax: Math.max(2.2, ...pueValues) + 0.15,
          title: {
            display: true,
            text: "PUE Ratio (Lower is Better)",
          },
        },
      },
    },
  });

  upsertChart("dcieComparison", "chart-dcie-comparison", {
    type: "bar",
    data: {
      labels,
      datasets: [
        {
          label: "Calculated DCiE (%)",
          data: dcieValues,
          backgroundColor: "#2563eb",
          borderRadius: 6,
          maxBarThickness: 64,
        },
      ],
    },
    options: {
      responsive: true,
      maintainAspectRatio: false,
      plugins: {
        legend: { display: false },
        tooltip: {
          callbacks: {
            label: (ctx) => `DCiE: ${Number(ctx.parsed.y).toFixed(1)}%`,
          },
        },
      },
      scales: {
        y: {
          beginAtZero: true,
          max: 100,
          title: {
            display: true,
            text: "DCiE % (Higher is Better)",
          },
        },
      },
    },
  });
}
