// Base UI alert dialog: the one place Tract stops you to confirm, for something big and hard
// to take back (undoing all of a large Claude change). Says exactly what goes; the confirm
// button names the action. Escape or Cancel leaves everything as it was; focus returns.
import { AlertDialog } from "@base-ui/react/alert-dialog";
import type * as React from "react";
import { Button } from "@/components/ui/button";

export function ConfirmDialog({
  open,
  onOpenChange,
  title,
  description,
  confirm,
  onConfirm,
  busy,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  title: string;
  description?: React.ReactNode;
  // The confirm button's words: the action, never "OK".
  confirm: string;
  onConfirm: () => void;
  busy?: boolean;
}) {
  return (
    <AlertDialog.Root open={open} onOpenChange={onOpenChange}>
      <AlertDialog.Portal>
        <AlertDialog.Backdrop className="fixed inset-0 z-overlay bg-foreground/20 transition-opacity duration-150 data-ending-style:opacity-0 data-starting-style:opacity-0" />
        <AlertDialog.Popup className="fixed inset-0 z-sheet m-auto h-fit w-[calc(100vw-2rem)] max-w-sm space-y-4 rounded-panel bg-background p-5 shadow-float ring-1 ring-border outline-hidden transition-[scale,opacity] duration-150 ease-out data-ending-style:scale-95 data-ending-style:opacity-0 data-starting-style:scale-95 data-starting-style:opacity-0">
          <div className="space-y-1.5">
            <AlertDialog.Title className="text-base font-medium text-foreground">{title}</AlertDialog.Title>
            {description && <AlertDialog.Description className="text-sm text-muted-foreground">{description}</AlertDialog.Description>}
          </div>
          <div className="flex justify-end gap-2">
            <AlertDialog.Close render={<Button variant="ghost" size="sm" />}>Cancel</AlertDialog.Close>
            <Button size="sm" variant="destructive" disabled={busy} onClick={onConfirm}>
              {confirm}
            </Button>
          </div>
        </AlertDialog.Popup>
      </AlertDialog.Portal>
    </AlertDialog.Root>
  );
}
