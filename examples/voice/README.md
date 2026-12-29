# Talk to Cofork

One HTML file that is a whole client of the [Cofork protocol](../../src/protocol/README.md). It has no build and takes no code from Cofork. Copy it, change it, host it anywhere.

## Try it

1. Run Cofork, and make a key: `cofork key add "Voice"`
2. Serve this folder: `python3 -m http.server 8080 -d examples/voice`
3. Open http://localhost:8080, paste the key, and press Connect.

Hold the button or the space bar and say "what happened". Pressing Enter on the button starts listening, and pressing it again stops. Where a browser can't listen, type instead: everything works the same.

To host it somewhere else, put `index.html` on any https site. Each person gives it their own server address and key. Some browsers ask before a site may reach a server on your own computer, and Safari may refuse.

## What is heard where

- **Your voice** goes to the browser's own speech service, only while you hold the button. In Chrome that means the sound is sent to Google, and in Safari it may go to Apple. If that isn't all right, type.
- **Answers read out loud** are spoken by the browser. Most voices are on your computer; some send the words to the browser's maker. Turn "Read answers out loud" off to stop that.
- **What you ask** goes to the server address you gave, with your key, and nowhere else.
- **The keys** stay in the open page. They aren't saved, and are gone when you close or reload it.

## Yes and no

A key from `cofork key add` can read and ask, and can't answer for a person. Without a person's key the page reads you everything that's waiting and says where to answer it.

With one (paste its private half when you connect) it can answer. It reads the whole plan first, naming every mark in it ("slash", "greater than"), asks, names what will happen, and asks once more. Only a plain yes counts. If you talk over the plan, it reads it again.

Give a person's key only to a copy of this page you trust: whoever runs the page could use it to answer for you.

Cofork has no command that hands out a person's key for a page like this yet. Its own app makes one for itself, and that one can't be taken out.

## With a screen reader

Turn off "Read answers out loud". New lines are then announced by your screen reader, so two voices don't talk at once.
