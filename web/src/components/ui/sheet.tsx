// Base UI dialog as a sheet from the right: the board stays behind it, Escape or
// the close button returns to it. Full width on a phone.
import { Dialog } from "@base-ui/react/dialog";
import { X } from "lucide-react";
import type * as React from "react";
import { useEffect, useRef } from "react";
import { cn } from "@/lib/utils";

// Tab and Shift+Tab wrap around inside the sheet. Base UI's own trap lets focus slip
// out through its guard after the last control, onto the page behind.
const TABBABLE = 'a[href], button:not([disabled]), input:not([disabled]), select:not([disabled]), textarea:not([disabled]), [contenteditable]:not([contenteditable="false"]), [tabindex]:not([tabindex="-1"])';
// Listens on the document, so it also catches focus that started outside the sheet
// (a sheet opened from a link).
function useFocusInside(open: boolean, popup: React.RefObject<HTMLDivElement | null>) {
  useEffect(() => {
    if (!open) return;
    const on = (e: KeyboardEvent) => {
      const box = popup.current;
      if (e.key !== "Tab" || !box || e.defaultPrevented) return;
      // Only the sheet on top handles it, and a menu open inside it keeps its own keys.
      const dialogs = document.querySelectorAll('[role="dialog"]');
      if (dialogs[dialogs.length - 1] !== box || document.activeElement?.closest('[role="menu"]')) return;
      // Every Tab is moved here, in document order, so nothing outside (Base UI's focus
      // guards included) can take focus while the sheet is open.
      const all = [...box.querySelectorAll<HTMLElement>(TABBABLE)].filter((el) => el.getClientRects().length > 0 && !el.matches(":disabled") && !el.hasAttribute("data-base-ui-focus-guard") && !el.closest("[inert]"));
      if (!all.length) return;
      e.preventDefault();
      const at = all.indexOf(document.activeElement as HTMLElement);
      const step = e.shiftKey ? -1 : 1;
      // Nothing inside focused yet: Shift+Tab starts from the end, Tab from the start.
      const from = at !== -1 ? at : Number(e.shiftKey) - 1;
      const next = (from + step + all.length) % all.length;
      all[next]?.focus();
    };
    document.addEventListener("keydown", on);
    return () => document.removeEventListener("keydown", on);
  }, [open, popup]);
}

export function Sheet({
  open,
  onOpenChange,
  title,
  className,
  children,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  title: string;
  className?: string;
  children: React.ReactNode;
}) {
  const popup = useRef<HTMLDivElement>(null);
  useFocusInside(open, popup);
  return (
    <Dialog.Root open={open} onOpenChange={onOpenChange}>
      <Dialog.Portal>
        <Dialog.Backdrop className="fixed inset-0 z-overlay bg-foreground/20 transition-opacity duration-200 data-ending-style:opacity-0 data-starting-style:opacity-0" />
        <Dialog.Popup
          ref={popup}
          className={cn(
            "fixed inset-y-0 right-0 z-sheet flex w-full max-w-4xl flex-col bg-background shadow-float ring-1 ring-border outline-none transition-transform duration-200 ease-out data-ending-style:translate-x-8 data-ending-style:opacity-0 data-starting-style:translate-x-8 data-starting-style:opacity-0",
            className,
          )}
        >
          <header className="flex h-14 shrink-0 items-center gap-3 border-b border-border px-4 md:px-5">
            <Dialog.Title className="min-w-0 flex-1 truncate text-sm font-medium text-foreground">{title}</Dialog.Title>
            <Dialog.Close
              aria-label="Back to the board"
              className="grid size-8 place-items-center rounded-item text-muted-foreground transition-colors duration-150 outline-none hover:bg-muted hover:text-foreground focus-visible:ring-2 focus-visible:ring-ring/60"
            >
              <X className="size-4" />
            </Dialog.Close>
          </header>
          <div className="flex min-h-0 flex-1 flex-col">{children}</div>
        </Dialog.Popup>
      </Dialog.Portal>
    </Dialog.Root>
  );
}
