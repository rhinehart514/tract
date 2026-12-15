// A one-line text field that saves when you leave it, so typing never fights a save. Enter saves
// and keeps you in the field; Escape saves and goes on to whatever it closes (Settings), which puts
// focus back where it came from. Neither drops focus onto the page.
import type * as React from "react";
import { useState } from "react";
import { Input } from "@/components/ui/input";

export function Blur({ value, onSave, placeholder, id }: { value: string; onSave: (v: string) => void; placeholder?: string; id: string }) {
  const [v, setV] = useState(value);
  const [was, setWas] = useState(value);
  if (value !== was) {
    setWas(value);
    setV(value);
  }
  const commit = () => v.trim() !== value && onSave(v.trim());
  const done = (e: React.KeyboardEvent<HTMLInputElement>) => {
    if (e.key === "Enter") {
      e.preventDefault();
      commit();
    } else if (e.key === "Escape") commit();
  };
  return <Input id={id} value={v} placeholder={placeholder} onChange={(e) => setV(e.target.value)} onBlur={commit} onKeyDown={done} />;
}
