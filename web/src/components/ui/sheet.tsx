// Base UI dialog as a sheet from the right: the board stays behind it, Escape or
// the close button returns to it. Full width on a phone.
import { Dialog } from "@base-ui/react/dialog";
import { X } from "lucide-react";
import type * as React from "react";
import { useEffect, useRef } from "react";
import { nextStop, stillThere, tabbables, useOpener } from "@/lib/focus";
import { cn } from "@/lib/utils";

// Tab and Shift+Tab wrap around inside the sheet. Base UI's own trap lets focus slip
// out through its guard after the last control, onto the page behind.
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
      // A switch's hidden checkbox (tabindex -1, aria-hidden, 1px) isn't a stop: landing on it
      // left focus where it was, so Tab never got past the first switch.
      const all = tabbables(box);
      if (!all.length) return;
      e.preventDefault();
      all[nextStop(all.length, all.indexOf(document.activeElement as HTMLElement), e.shiftKey)]?.focus();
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
  // Opened from a key or a link rather than a trigger, Base UI has nowhere to send focus back to
  // and it drops onto the page: remember what had it.
  const opener = useOpener(open);
  return (
    <Dialog.Root open={open} onOpenChange={onOpenChange}>
      <Dialog.Portal>
        <Dialog.Backdrop className="fixed inset-0 z-overlay bg-foreground/20 transition-opacity duration-200 data-ending-style:opacity-0 data-starting-style:opacity-0" />
        <Dialog.Popup
          ref={popup}
          finalFocus={() => stillThere(opener.current) ?? true}
          className={cn(
            "fixed inset-y-0 right-0 z-sheet flex w-full max-w-4xl flex-col bg-background shadow-float ring-1 ring-border outline-none transition-[translate,opacity] duration-200 ease-[cubic-bezier(0.32,0.72,0,1)] data-ending-style:translate-x-8 data-ending-style:opacity-0 data-starting-style:translate-x-8 data-starting-style:opacity-0",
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
