import { ArcElement, Chart, DoughnutController, Legend, Tooltip } from "chart.js";
import { useEffect, useRef } from "react";
import { useTheme } from "@/context/ThemeContext";
import { usePrefersReducedMotion } from "@/hooks/usePrefersReducedMotion";
import { formatSharePercent } from "@/lib/format";

Chart.register(DoughnutController, ArcElement, Tooltip, Legend);

export interface ShareDonutChartProps {
  itSharePercent: number;
  coolingSharePercent: number;
  otherSharePercent: number;
}

export default function ShareDonutChart({
  itSharePercent,
  coolingSharePercent,
  otherSharePercent,
}: ShareDonutChartProps) {
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const { theme } = useTheme();
  const reducedMotion = usePrefersReducedMotion();

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;

    const styles = getComputedStyle(document.documentElement);
    const itColor = styles.getPropertyValue("--share-it").trim() || "#0f766e";
    const coolingColor = styles.getPropertyValue("--share-cooling").trim() || "#15803d";
    const otherColor = styles.getPropertyValue("--share-other").trim() || "#d97706";
    const borderColor = styles.getPropertyValue("--color-surface").trim() || "#ffffff";
    const textColor = styles.getPropertyValue("--color-text").trim() || "#13201e";

    const chart = new Chart(canvas, {
      type: "doughnut",
      data: {
        labels: ["IT Equipment", "Cooling", "Other Facility"],
        datasets: [
          {
            data: [itSharePercent, coolingSharePercent, otherSharePercent],
            backgroundColor: [itColor, coolingColor, otherColor],
            borderColor,
            borderWidth: 2,
          },
        ],
      },
      options: {
        responsive: true,
        maintainAspectRatio: false,
        cutout: "66%",
        animation: reducedMotion ? false : { duration: 180 },
        plugins: {
          legend: {
            position: "bottom",
            labels: {
              color: textColor,
              boxWidth: 12,
              padding: 12,
            },
          },
        },
      },
    });

    return () => {
      chart.destroy();
    };
  }, [itSharePercent, coolingSharePercent, otherSharePercent, theme, reducedMotion]);

  const label = `Power share breakdown donut chart: IT Equipment ${formatSharePercent(itSharePercent)}, Cooling ${formatSharePercent(coolingSharePercent)}, Other Facility ${formatSharePercent(otherSharePercent)}`;

  return (
    <div className="relative h-56 w-full">
      <canvas ref={canvasRef} role="img" aria-label={label} />
    </div>
  );
}
