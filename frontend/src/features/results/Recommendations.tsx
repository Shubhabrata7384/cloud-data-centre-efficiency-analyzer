import { AlertCircle, AlertTriangle, CheckCircle2, Info, Lightbulb } from "lucide-react";
import { Card, CardContent, CardHeader } from "@/components/ui/Card";
import type { RecommendationItem } from "@/lib/api/types";

function getSeverityMeta(severity: string): {
  cls: string;
  Icon: typeof Info;
} {
  switch (severity) {
    case "critical":
      return { cls: "alert-error", Icon: AlertCircle };
    case "warning":
      return { cls: "alert-warning", Icon: AlertTriangle };
    case "success":
      return { cls: "alert-success", Icon: CheckCircle2 };
    default:
      return { cls: "alert-info", Icon: Info };
  }
}

export function Recommendations({
  recommendations,
  title = "Efficiency Recommendations",
}: {
  recommendations: readonly RecommendationItem[];
  title?: string;
}) {
  if (recommendations.length === 0) return null;

  return (
    <Card>
      <CardHeader>
        <div className="flex items-center gap-2">
          <Lightbulb aria-hidden="true" className="h-4 w-4 text-accent" />
          <h3 className="text-sm font-semibold text-text-primary">{title}</h3>
        </div>
      </CardHeader>
      <CardContent className="space-y-2.5">
        {recommendations.map((rec) => {
          const { cls, Icon } = getSeverityMeta(rec.severity);
          return (
            <article
              key={`${rec.category}-${rec.title}`}
              className={`rounded-[var(--radius-control)] border p-3.5 ${cls}`}
            >
              <div className="flex items-start gap-2.5">
                <Icon aria-hidden="true" className="mt-0.5 h-4 w-4 shrink-0" />
                <div className="min-w-0 flex-1 space-y-1">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <h4 className="text-xs font-semibold text-text-primary">{rec.title}</h4>
                    <span className="rounded border border-border-subtle bg-bg-surface px-1.5 py-0.5 font-mono text-[10px] text-text-secondary uppercase">
                      {rec.category}
                    </span>
                  </div>
                  <p className="text-xs leading-relaxed text-text-primary">{rec.message}</p>
                </div>
              </div>
            </article>
          );
        })}
      </CardContent>
    </Card>
  );
}
