// What each sign is worth when putting a change on a part (./placing.ts). Learned, not chosen: from merged
// changes in public Next.js projects, each labelled from its author's own words. They were fitted so that
// "0.7 sure" is right about seven times in ten. Refit them together, never one at a time.
export const PLACING = {
  ways: { own: 2.76, folder: 2.02, inFolder: 1.44, first: -0.15, file: 2.83, inFile: 1.84, users: 2.67, talk: 2.48, most: 0.21, app: 2.41, share: 1.63, talkShare: 0.63, hasPage: -0.11, says: 1.33 },
  // What makes it likelier to be about no part at all.
  none: { always: 1.89, quiet: 0.97, sweep: 0.81, spread: -0.17, packages: 0.92, small: 0.26 },
};
