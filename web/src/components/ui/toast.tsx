// Base UI toast: one quiet pill near the foot of the window that says what just happened, with
// at most one action (Undo). Call `toast.show()` from anywhere; render <Toaster /> once in the
// tree that shows them. F6 jumps into it from the keyboard; it pauses while hovered.
import { Toast } from "@base-ui/react/toast";
import { cn } from "@/lib/utils";

const manager = Toast.createToastManager();

export const toast = {
  // Replaces whatever toast is showing, so an Undo never outlives the edit it undoes. `timeout` 0
  // keeps it until it's replaced or closed: a held decision's Undo stays until the hold ends.
  show(text: string, action?: { label: string; run: () => void }, timeout = 6000): string {
    toast.clear();
    const id = manager.add({
      title: text,
      timeout,
      ...(action ? { actionProps: { children: action.label, onClick: action.run } } : {}),
    });
    shown.add(id);
    return id;
  },
  clear() {
    for (const id of shown) manager.close(id);
    shown.clear();
  },
};
const shown = new Set<string>();

function List() {
  const { toasts } = Toast.useToastManager();
  return toasts.map((t) => (
    <Toast.Root
      key={t.id}
      toast={t}
      swipeDirection={["down", "up"]}
      className={cn(
        "pointer-events-auto absolute inset-x-0 bottom-0 mx-auto flex w-fit max-w-full items-center gap-3 rounded-panel bg-foreground py-1.5 pr-1.5 pl-4 text-sm text-background shadow-float outline-none select-none",
        "translate-y-(--toast-swipe-movement-y) transition-[translate,opacity] duration-200 ease-out focus-visible:ring-2 focus-visible:ring-ring",
        "data-ending-style:translate-y-3 data-ending-style:opacity-0 data-limited:opacity-0 data-starting-style:translate-y-3 data-starting-style:opacity-0",
      )}
    >
      <Toast.Title className="min-w-0 py-0.5 whitespace-normal text-pretty" />
      {t.actionProps ? (
        <Toast.Action className="shrink-0 rounded-full bg-background/15 px-3 py-1 font-medium transition-colors duration-150 outline-none hover:bg-background/25 focus-visible:ring-2 focus-visible:ring-background/60" />
      ) : (
        <span className="pr-2.5" />
      )}
    </Toast.Root>
  ));
}

// The viewport: bottom centre, above the board's floating bar and its hint line, so it never covers
// the top bar's controls (the layout switcher, the pill) right after the click that made it. It lets
// clicks through and only a showing toast takes them.
export function Toaster() {
  return (
    <Toast.Provider toastManager={manager} limit={1}>
      <Toast.Portal>
        <Toast.Viewport className="pointer-events-none fixed inset-x-4 bottom-28 z-toast mx-auto h-9 max-w-xl outline-none">
          <List />
        </Toast.Viewport>
      </Toast.Portal>
    </Toast.Provider>
  );
}
