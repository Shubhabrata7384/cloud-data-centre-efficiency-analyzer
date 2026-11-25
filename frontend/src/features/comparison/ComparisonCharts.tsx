import {
  BarController,
  BarElement,
  CategoryScale,
  Chart,
  Legend,
  LinearScale,
  Tooltip,
} from "chart.js";
import { useEffect, useRef } from "react";
import { Card, CardContent, CardHeader } from "@/components/ui/Card";
import { useTheme } from "@/context/ThemeContext";
import { usePrefersReducedMotion } from "@/hooks/usePrefersReducedMotion";
import type { CompareConfigurationsResponse } from "@/lib/api/types";

Chart.register(BarController, BarElement, CategoryScale, LinearScale, Tooltip, Legend);

export default function ComparisonCharts({
  comparison,
}: {
  comparison: CompareConfigurationsResponse;
}) {
  const { theme } = useTheme();
  const reducedMotion = usePrefersReducedMotion();
  const pueCanvasRef = useRef<HTMLCanvasElement>(null);
  const powerCanvasRef = useRef<HTMLCanvasElement>(null);

  useEffect(() => {
    const pueCanvas = pueCanvasRef.current;
    const powerCanvas = powerCanvasRef.current;
    if (!pueCanvas || !powerCanvas) return;

    const styles = getComputedStyle(document.documentElement);
    const textPrimary = styles.getPropertyValue("--color-text").trim() || "#13201e";
    const textSecondary = styles.getPropertyValue("--color-text-muted").trim() || "#5c6b68";
    const gridColor = styles.getPropertyValue("--color-border").trim() || "#d7e1df";
    const accentColor = styles.getPropertyValue("--color-primary").trim() || "#0f766e";
    const itColor = styles.getPropertyValue("--share-it").trim() || "#0f766e";
    const coolingColor = styles.getPropertyValue("--share-cooling").trim() || "#15803d";
    const otherColor = styles.getPropertyValue("--share-other").trim() || "#d97706";

    const pueChart = new Chart(pueCanvas, {
      type: "bar",
      data: {
        labels: comparison.chart_data.labels,
        datasets: [
          {
            label: "PUE Ratio",
            data: comparison.chart_data.pue_values,
            backgroundColor: accentColor,
            borderRadius: 6,
          },
        ],
      },
      options: {
        responsive: true,
        maintainAspectRatio: false,
        animation: reducedMotion ? false : { duration: 180 },
        plugins: {
          legend: { labels: { color: textPrimary } },
        },
        scales: {
          x: {
            ticks: { color: textSecondary },
            grid: { color: gridColor },
          },
          y: {
            beginAtZero: true,
            ticks: { color: textSecondary },
            grid: { color: gridColor },
          },
        },
      },
    });

    const powerChart = new Chart(powerCanvas, {
      type: "bar",
      data: {
        labels: comparison.chart_data.labels,
        datasets: [
          {
            label: `IT (${comparison.unit})`,
            data: comparison.chart_data.it_power_values,
            backgroundColor: itColor,
            borderRadius: 4,
          },
          {
            label: `Cooling (${comparison.unit})`,
            data: comparison.chart_data.cooling_power_values,
            backgroundColor: coolingColor,
            borderRadius: 4,
          },
          {
            label: `Other (${comparison.unit})`,
            data: comparison.chart_data.other_power_values,
            backgroundColor: otherColor,
            borderRadius: 4,
          },
        ],
      },
      options: {
        responsive: true,
        maintainAspectRatio: false,
        animation: reducedMotion ? false : { duration: 180 },
        plugins: {
          legend: { labels: { color: textPrimary } },
        },
        scales: {
          x: {
            stacked: true,
            ticks: { color: textSecondary },
            grid: { color: gridColor },
          },
          y: {
            stacked: true,
            beginAtZero: true,
            ticks: { color: textSecondary },
            grid: { color: gridColor },
          },
        },
      },
    });

    return () => {
      pueChart.destroy();
      powerChart.destroy();
    };
  }, [comparison, theme, reducedMotion]);

  return (
    <div className="grid grid-cols-1 gap-4 lg:grid-cols-2">
      <Card>
        <CardHeader>
          <h3 className="text-sm font-semibold text-text-primary">PUE Comparison Chart</h3>
        </CardHeader>
        <CardContent>
          <div className="relative h-64 w-full">
            <canvas
              ref={pueCanvasRef}
              role="img"
              aria-label={`PUE bar chart comparing ${comparison.chart_data.labels.join(" and ")}`}
            />
          </div>
        </CardContent>
      </Card>

      <Card>
        <CardHeader>
          <h3 className="text-sm font-semibold text-text-primary">
            Stacked Power Breakdown ({comparison.unit})
          </h3>
        </CardHeader>
        <CardContent>
          <div className="relative h-64 w-full">
            <canvas
              ref={powerCanvasRef}
              role="img"
              aria-label={`Stacked power breakdown chart in ${comparison.unit}`}
            />
          </div>
        </CardContent>
      </Card>
    </div>
  );
}
