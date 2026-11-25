import { ChevronLeft, ChevronRight } from "lucide-react";
import { Button } from "@/components/ui/Button";
import { ALLOWED_PAGE_SIZES, type PageSize } from "@/query/queryClient";

export interface PaginationProps {
  total: number;
  limit: PageSize;
  offset: number;
  isFetching?: boolean;
  onLimitChange: (nextLimit: PageSize) => void;
  onOffsetChange: (nextOffset: number) => void;
}

export function Pagination({
  total,
  limit,
  offset,
  isFetching,
  onLimitChange,
  onOffsetChange,
}: PaginationProps) {
  const currentPage = Math.floor(offset / limit) + 1;
  const totalPages = Math.max(1, Math.ceil(total / limit));
  const rangeStart = total === 0 ? 0 : offset + 1;
  const rangeEnd = Math.min(total, offset + limit);

  return (
    <div className="flex flex-wrap items-center justify-between gap-4 border-t border-border-subtle pt-3 text-xs">
      <p data-testid="pagination-summary" className="text-text-secondary tabular-nums">
        Showing <strong className="text-text-primary">{rangeStart}</strong>–
        <strong className="text-text-primary">{rangeEnd}</strong> of{" "}
        <strong className="text-text-primary">{total}</strong> configurations
      </p>

      <div className="flex flex-wrap items-center gap-3">
        <div className="flex items-center gap-2">
          <label htmlFor="history-page-size" className="text-xs text-text-secondary">
            Per page
          </label>
          <select
            id="history-page-size"
            value={limit}
            onChange={(e) => onLimitChange(Number(e.target.value) as PageSize)}
            className="h-10 w-20 rounded-[var(--radius-control)] border border-border-strong bg-bg-surface px-2.5 text-xs text-text-primary tabular-nums cursor-pointer hover:border-text-muted"
          >
            {ALLOWED_PAGE_SIZES.map((sz) => (
              <option key={sz} value={sz}>
                {sz}
              </option>
            ))}
          </select>
        </div>

        <div className="flex items-center gap-1.5">
          <Button
            variant="secondary"
            size="sm"
            disabled={offset <= 0 || isFetching}
            onClick={() => onOffsetChange(Math.max(0, offset - limit))}
            aria-label="Previous page"
          >
            <ChevronLeft aria-hidden="true" className="h-3.5 w-3.5" />
            <span>Previous</span>
          </Button>
          <span className="px-2 text-text-secondary tabular-nums">
            Page {currentPage} / {totalPages}
          </span>
          <Button
            variant="secondary"
            size="sm"
            disabled={offset + limit >= total || isFetching}
            onClick={() => onOffsetChange(offset + limit)}
            aria-label="Next page"
          >
            <span>Next</span>
            <ChevronRight aria-hidden="true" className="h-3.5 w-3.5" />
          </Button>
        </div>
      </div>
    </div>
  );
}
