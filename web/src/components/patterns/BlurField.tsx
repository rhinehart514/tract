// A one-line text field that saves when you leave it, so typing never fights a save. Enter
// and Escape keep what you typed and leave the field.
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
  // Enter and Escape both keep what you typed and leave the field.
  const done = (e: React.KeyboardEvent<HTMLInputElement>) => {
    if (e.key === "Escape" || e.key === "Enter") {
      e.preventDefault();
      e.stopPropagation();
      e.currentTarget.blur();
    }
  };
  return <Input id={id} value={v} placeholder={placeholder} onChange={(e) => setV(e.target.value)} onBlur={commit} onKeyDown={done} />;
}
