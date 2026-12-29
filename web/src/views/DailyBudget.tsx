// The one daily budget for agent work, across every product. It's the person's limit to set.

import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useState } from "react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { api } from "@/lib/api";
import { keys } from "@/lib/queries";

export function DailyBudget() {
  const qc = useQueryClient();
  const home = useQuery({ queryKey: keys.portfolio, queryFn: () => api.portfolio() });
  const [typed, setTyped] = useState<string | null>(null);
  const save = useMutation({
    mutationFn: (daily: number) => api.setBudget(daily),
    onSuccess: async () => {
      await qc.invalidateQueries({ queryKey: keys.portfolio });
      setTyped(null);
    },
  });
  const budget = home.data?.budget;
  const value = typed ?? (budget ? String(budget.daily) : "");
  const n = Number(value);
  const fine = value.trim() !== "" && Number.isFinite(n) && n >= 0 && n <= 10_000;
  return (
    <form
      className="space-y-2 px-6 py-5"
      onSubmit={(e) => {
        e.preventDefault();
        if (fine) save.mutate(n);
      }}
    >
      <label htmlFor="daily-budget" className="block text-sm font-medium">
        Most agents may spend in a day, in dollars, across every product
      </label>
      <div className="flex items-center gap-2">
        <Input id="daily-budget" inputMode="decimal" className="w-32 tabular-nums" value={value} disabled={!budget} onChange={(e) => setTyped(e.target.value)} />
        <Button type="submit" size="sm" disabled={!fine || typed === null || save.isPending}>
          Save
        </Button>
      </div>
      {budget && <p className="text-xs text-muted-foreground tabular-nums">${budget.spent.toFixed(2)} spent today, ${budget.left.toFixed(2)} left.</p>}
      {(home.error ?? save.error) && (
        <p role="alert" className="text-sm text-destructive">
          {(save.error ?? home.error)?.message}
        </p>
      )}
    </form>
  );
}
