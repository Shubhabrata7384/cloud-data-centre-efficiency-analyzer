import { Scale } from "lucide-react";
import { Badge } from "@/components/ui/Badge";

export function TieBadge({ className }: { className?: string }) {
  return (
    <Badge tone="info" data-testid="tie-badge" className={className}>
      <Scale aria-hidden="true" className="h-3.5 w-3.5" />
      <span>Identical Efficiency (Tie)</span>
    </Badge>
  );
}
