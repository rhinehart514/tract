# 0051: What somebody is after composes its own place

2026-12-31. Accepted. Design: [the business laboratory](../specs/business-lab.md).

A sentence is read into concerns (`src/core/intent.ts`), each concern raises questions, and each question is answered by
a surface filled from the record (`src/core/intentenv.ts`). There's no template per task and no model call: a sentence
nobody planned for raises what it can and says which words it didn't read.

It says no where Tract doesn't do something: acting in the world or taking something back makes no page. A question about
money is answered "none counted" unless a payment is counted, and recurring money is never reached by a one-off sale.
A meeting with no name asks who, and picks nobody.

Protocol: kinds `intent` and `possible` (worked out on read), act `intend` keeps one as a workspace.
