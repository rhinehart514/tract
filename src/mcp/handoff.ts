import { notify } from "../digest.ts";
import { decisionLink } from "../server/launch.ts";

// The person's yes comes to them (docs/adr/0001): the link that opens this one thing in Tract with
// its yes, for the agent to show where the person is working, and one notification that opens it.
// Asks made from the app (its runner sets TRACT_PRODUCT) skip the notification: the person is
// watching the app already. Notifications replace each other per product.
export const handOff = (product: string, item: string, what: string) => {
  const link = decisionLink(product, item);
  if (!process.env.TRACT_PRODUCT && !process.env.VITEST) notify({ title: "Tract", message: what, text: what, url: link }, `com.tract.decide.${product}`);
  return { decide: link, next: "Show the person this link where they're working: it opens this in Tract with its one yes. Only they can say it." };
};
