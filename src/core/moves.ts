// Moves: what would change a card's number, worked out by Claude ahead of time, so opening a card
// shows what to do instead of a list of what Tract knows. One thing with one life:
//
//   worked out (a brief's moves)  ·  being done (a request)  ·  waiting on you (keep or undo)  ·  done
//
// Each stage already lives somewhere (the brief, the request, the run's changes); the card's window
// shows them together. Doing a move takes it off the brief and files the request that does it, and
// that run writes the card's moves again before it ends, so what's left stays right.
// Prompt strings stay in backticks (an apostrophe broke a build twice).

import type { ArchNode, Brief, Move } from "./types.ts";

export const MOVES_MAX = 3;
// Every "work out the moves" request starts with this, so a running one is found again.
export const WORK_OUT = "Work out the moves for";
// A card's moves are looked at again once they're this old.
export const MOVES_STALE_MS = 7 * 86_400_000;
// The most cards one daily pass works out, so it fits one run's spend cap.
export const MOVES_PER_PASS = 6;

type Card = Pick<ArchNode, "id" | "label">;

const rules =
  `Up to ${MOVES_MAX} moves per card, best first: each a sentence starting with a verb that names the exact change, and a why grounded in what you read (a count, a failing source, a quote, a file), never a guess presented as fact. ` +
  `Only moves that would change the card's number or unblock the bet. Changes to the board, drafts, lists to fill, facts to fix and changes to the product's code all count. ` +
  `Call write_brief with node_id set to the card and moves set to the list (and text, one or two sentences on why the card matters now). Pass moves [] when nothing is worth doing. Don't make any of the changes yourself, and never send anything.`;

export const workOutInstruction = (cards: Card[]): string =>
  cards.length === 1 && cards[0]
    ? `${WORK_OUT} "${cards[0].label}" (card ${cards[0].id}). Read the card, its numbers, its finds, its live page and the code behind it, then decide what would move it. ${rules}`
    : `${WORK_OUT} ${cards.length} cards: ${cards.map((c) => `"${c.label}" (card ${c.id})`).join(", ")}. For each, read the card, its numbers, its finds, its live page and the code behind it, then decide what would move it. ${rules}`;

export const workOutAsked = (cards: Card[]): string => (cards.length === 1 && cards[0] ? `Work out moves for “${cards[0].label}”` : `Work out moves for ${cards.length} cards`);

export const doInstruction = (card: Card, m: Move): string =>
  `On "${card.label}" (card ${card.id}), do this move: ${m.text}${m.why ? ` Why: ${m.why}` : ""} ` +
  `Read the code and the board first. Make it as proposals the person can keep or undo: a change to the board, a draft (add_signal, then suggest_asset), a list fill, or propose_code_change for the product's code. Never send or publish anything. ` +
  `Then call write_brief for "${card.id}" with the moves still worth doing (this one left out), and answer in one line with what you did.`;

// The cards a daily pass works out: not notes, never worked out or worked out a week ago (an empty
// list counts as worked out: Claude found nothing worth doing). Never worked out first.
export const movesDue = (nodes: Pick<ArchNode, "id" | "label" | "kind">[], briefs: Record<string, Brief>, now: number): Card[] =>
  nodes
    .filter((n) => n.kind !== "note")
    .filter((n) => {
      const b = briefs[n.id];
      return !b?.moves || now - Date.parse(b.at) >= MOVES_STALE_MS;
    })
    .sort((a, b) => Number(Boolean(briefs[a.id]?.moves)) - Number(Boolean(briefs[b.id]?.moves)))
    .slice(0, MOVES_PER_PASS)
    .map((n) => ({ id: n.id, label: n.label }));
