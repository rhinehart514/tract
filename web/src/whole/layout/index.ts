// The layout, and all the rest of the screen knows of it. What's drawn is swapped by swapping what these
// three names are: the product's parts, what's known of them, who's on them, the lead card and the typed
// line don't know how any of it is arranged, and hand over the same things whatever the picture becomes.

export { Picture, type LayoutProps } from "./Picture";
// The whole of it small, and one page drawn in its own words.
export { Mini } from "./Mini";
export { Page, plain } from "./Tile";
