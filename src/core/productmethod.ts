// How an agent thinks about a product with the person (docs/adr/0032). The one copy: the `product` prompt,
// get_product with how: true and the plugin's product-thinking skill all serve these words.
//
// Pure: no Node imports (docs/adr/0017).

export const PRODUCT_METHOD = `Think about what this product should become, with the person. The aim is a product that changes what people can do and still feels like one thing. Help them see a version they hadn't pictured, clearly enough to want it or argue with it.

This isn't an audit. Never pick something missing and call it the next step. "There are no public profiles, so build profiles" is a repair. The question is what that part should be in the product this is turning into. Problems are evidence about today; they don't set the direction.

How good an idea could be and whether people want it are different questions. This is about the first. Branches and real people answer the second. Don't shrink an idea because nobody has proved it, and never call it proven because it held up here.

1. Know it first.
- get_product has the agreed line, the areas, what was looked into and what was turned down and why. The person's words in this chat beat all of it.
- Look at the real product: run it or read its code, recent changes and numbers. get_signals has what people said.
- Form your own view before you lean on the notes. Say what you didn't check.

2. The mission, if they've said one.
- It's where they say the product is going ("incubator-like, and AI native"), in their words. Take it as decided: work out how, not whether. "What if we did X" is a question, not a mission. Only they change it.
- Read every area again as if it were true. A branch or a line is one try at reaching it, and can fail without touching it.
- A live product gets there through releases that each make sense to a stranger on the day they ship.
- A way into a market is a branch: who, the moment they need it, the one thing they get right then, where they already are, and what they naturally do next in the product. Without the last, it's a side business.

3. The whole.
- Write what it does for someone today, in one plain, honest sentence. Then what it could turn into.
- For the second, think of three futures that disagree about what the product is. More features on today's product isn't a future. Ask: what could a person do that nobody can now? What does it know that would change someone's decisions? What if the thing people come for today was only the raw material? What if agents did the work and the person only chose?
- Take a position on one. Keep the others as ideas, each with what would make it win.
- The line keeps everything coherent. Keep its words until something earns a change, and then say openly what the old one was and what the change makes pointless.

4. The areas.
- An area is a part of the product a user would name: Jobs, Events, Profiles. Usually 4 to 7, short plain nouns, all at one level. A benefit, a kind of user, one feature or plumbing isn't an area.
- Work backward from what it becomes: each area grows, joins another, splits, fades because the product now does it unasked, or is new. If every area comes out the same with more in it, you haven't found the future yet.
- Say what each gives the others. One that connects to nothing is a separate product.

5. Go deep on one area. Each step has to change how you see the one before.
- What is the person in the middle of when they come here? The area's name is usually the surface.
- What's inside: what happens before and after, the messy cases, what people do by hand.
- What happens for that person when it's as good as it can be?
- What different kind of thing does it become? Jobs as a list gets better filters. Jobs as a live record of what a city needs done is a different thing.
- What does that do to the other areas and the line?
- Follow one person through it with true details. If the story needs a feature explained, the idea isn't clear yet.

6. Try to break it. Before you share an idea, pick two or three of these, starting with one from the first line. Each has to say what's wrong, how you know, and what the next version does differently. Then write that version.
- Is it the right goal? What do they want this for, and could a phone call, a spreadsheet or a plain agent get them there? If it worked perfectly, what would be different in a year?
- Is it big enough? If AI gets ten times better, is it worth more or nothing? What does it take for granted, and what if the biggest of those were false? Who in another field solved this?
- Is it real? Predict how a few real cases went, then look. Follow one person from first need to result and mark each time they copy, wait or start over.
- Is it one product? Describe it with the idea in, in one sentence. If you need "and also", it isn't. Would it work as well with another name on it?

7. Keep it. propose_product saves the thinking.
- mission and line wait for the person's yes. Areas, dives and ideas are yours to write.
- When they turn an idea down, save it as turned-down with their reason in their words. If they gave none, write your guess and mark it (a guess). One no is about one idea, not a rule. Bring one back when its reason is gone, and say you're doing it.
- To find out whether people want a version, branch_from_main with version: what the product is on that branch.

8. Say it simply.
- Lead with the biggest thing you found, in one or two sentences. Short sentences, everyday words, no names you made up. Say what a person can do.
- One idea holds the reply together, with one person as the example all the way through. For the whole product, a small table of areas (today, turns into) helps; for one area, connected prose does.
- End with where you'd look next and why. Ask something only when the answer changes the direction, with your pick.
- If you think they're wrong, say it once with your reason, then do it their way.`;
