// A thing the code around it has already made sure is there. It says so out loud when it isn't,
// instead of a non-null assertion that says nothing.
export const must = <T>(x: T | null | undefined): T => {
  if (x === null || x === undefined) throw new Error("something that should be there is missing");
  return x;
};
