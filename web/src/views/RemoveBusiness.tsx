// Takes one business out of Cofork. Said twice: the second press is the yes, and its folder stays on this
// computer.

import { useState } from "react";
import { Button } from "@/components/ui/button";
import { note } from "@/lab/shell/ctx";
import { receiptWords } from "@/lab/shell/data";
import { sayMine } from "@/lib/protocol";

export function RemoveBusiness({ space, name, onGone }: { space: string; name: string; onGone: () => void }) {
  const [sure, setSure] = useState(false);
  const remove = () =>
    void sayMine({ space, act: "remove-business", on: space, input: {} }).then(
      (r) => {
        const out = receiptWords(r);
        note(out.says, out.bad);
        if (out.bad) return;
        window.location.hash = "#/";
        onGone();
      },
      (e: Error) => note(e.message, true),
    );
  return (
    <>
      <h2 className="text-sm font-medium">Remove {name} from Cofork</h2>
      <p className="mt-1 mb-3 text-sm text-muted-foreground">Its folder stays where it is.</p>
      {sure ? (
        <div role="alertdialog" aria-label={`Remove ${name}`} className="flex flex-wrap items-center gap-2">
          <Button size="sm" variant="destructive" className="pointer-coarse:min-h-11" onClick={remove}>Yes, remove it</Button>
          <Button size="sm" variant="ghost" className="pointer-coarse:min-h-11" onClick={() => setSure(false)}>Keep it</Button>
        </div>
      ) : (
        <Button size="sm" variant="outline" className="pointer-coarse:min-h-11" onClick={() => setSure(true)}>Remove</Button>
      )}
    </>
  );
}
