import { Trash2 } from "lucide-react";
import { Button } from "@/components/ui/Button";
import { Dialog } from "@/components/ui/Dialog";
import type { SavedConfigurationItem } from "@/lib/api/types";
import { formatPue } from "@/lib/format";

export interface DeleteDialogProps {
  target: SavedConfigurationItem | null;
  isDeleting: boolean;
  onCancel: () => void;
  onConfirm: (configId: number) => void;
}

export function DeleteDialog({ target, isDeleting, onCancel, onConfirm }: DeleteDialogProps) {
  return (
    <Dialog
      open={Boolean(target)}
      onClose={onCancel}
      title="Delete Saved Configuration"
      description="This action permanently deletes the configuration record from storage."
    >
      {target ? (
        <div className="space-y-4 text-xs">
          <p className="text-text-primary leading-relaxed">
            Confirm deletion of <strong>{target.configuration_name}</strong> (PUE{" "}
            <span className="font-mono tabular-nums">{formatPue(target.pue)}</span>)?
          </p>
          <div className="flex items-center justify-end gap-2">
            <Button variant="ghost" onClick={onCancel} disabled={isDeleting}>
              Cancel
            </Button>
            <Button
              variant="danger"
              data-testid="confirm-delete-btn"
              disabled={isDeleting}
              onClick={() => onConfirm(target.id)}
            >
              <Trash2 aria-hidden="true" className="h-3.5 w-3.5" />
              <span>{isDeleting ? "Deleting…" : "Confirm Delete"}</span>
            </Button>
          </div>
        </div>
      ) : null}
    </Dialog>
  );
}
