// Before there's a business: the one thing to say, and where to say it.

import { useEffect } from "react";
import { Button } from "@/components/ui/button";
import { askInput } from "@/lab/shell/ctx";

export function First() {
  useEffect(() => {
    document.title = "Cofork";
  }, []);
  return (
    <div className="mx-auto w-full max-w-2xl px-4 pt-16 sm:px-8">
      <h1 className="text-2xl font-medium tracking-tight">What are you working on?</h1>
      <p className="mt-2 text-base text-muted-foreground">Give a web address, the folder its code is in, or a sentence. It's drawn in front of you, with what nobody counts left open.</p>
      <Button className="mt-5 pointer-coarse:min-h-11" onClick={() => askInput("New business: ")}>Start one</Button>
    </div>
  );
}
