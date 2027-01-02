// What each sign is worth when putting a change on a part (./placing.ts). Learned, not chosen: from merged
// changes in public Next.js projects, each labelled from its author's own words. They were fitted so that
// "0.7 sure" is right about seven times in ten. Refit them together, never one at a time.
export const PLACING = {
  ways: { own: 3.09, folder: 2.06, inFolder: 2.69, first: 0.1, file: 3.25, inFile: 2.47, users: 4.23, talk: 3.64, most: 1.04, app: 2.91, hasPage: 0.03, says: 1.57 },
  // What makes it likelier to be about no part at all.
  none: { always: 1.62, quiet: 1.35, sweep: 0.73, spread: 0.39, packages: 1.39, small: 0.32 },
};
