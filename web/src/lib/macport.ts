// The line to the Mac app (app/Tract.swift), when this page is in it. Undefined in any browser.

type Message = { do: "ready" } | { do: "at"; to: string } | { do: "waiting"; count: number; places: { name: string; to: string; waits: number }[] } | { do: "notify"; title: string; body: string; to: string };
export type Port = { postMessage: (m: Message) => void };
export const port = (window as { webkit?: { messageHandlers?: { tract?: Port } } }).webkit?.messageHandlers?.tract;

export const inMacApp = port !== undefined;
