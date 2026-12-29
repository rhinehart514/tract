import { clsx, type ClassValue } from "clsx";
import { twMerge } from "tailwind-merge";

export const cn = (...inputs: ClassValue[]): string => twMerge(clsx(inputs));

// "1 card", "3 cards": a count with its word, singular for one.
export const plural = (n: number, word: string, many = `${word}s`): string => `${n} ${n === 1 ? word : many}`;

// A folder path as the person reads it: their home folder as "~".
export const tildeDir = (dir: string): string => dir.replace(/^\/Users\/[^/]+/, "~");
