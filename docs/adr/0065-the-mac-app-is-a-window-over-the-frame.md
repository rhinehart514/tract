# The Mac app is a window over the frame

Date: 2027-01-02

The Mac app was built on 2026-12-28 and used since, but never merged. The app it was made for has since been replaced, so its page code no longer fitted: the window's buttons sat on the name, and nothing counted, notified or dragged.

## Decided

1. **A small native shell over the same page** (`app/Tract.swift`). It keeps Cofork running and gives the page a window, menus, a Dock count, notifications and `tract://` links. It holds no product logic.
2. **Compiled on the person's Mac** by `tract setup` (`src/macapp.ts`), so there's nothing to download or notarize. Without Xcode's command line tools it opens a browser window, as before.
3. **The page's side is in the frame, never in a screen.** A bar with `data-bar` moves the window; `lights` and `sheet` are the ones its buttons can sit on, and `styles.css` leaves the room only under `html[data-mac]`. A browser gets none of it. Whatever Home becomes, this holds.
4. **The Dock's number is Home's number**, sent from where the frame works it out (`useDock` in `web/src/lib/mac.ts`).
5. **A closed window still counts.** A hidden tab stops asking after 30 seconds. In the Mac app, what waits and what agents are doing is still asked for, every 15 seconds.
6. **The one that's kept on is the only one.** When nothing answers, the app brings up `com.tract.on` if it's set, and starts its own only when it isn't.
7. **The key that signs a yes is only ever in the page's memory.** Kept in a web view it sits under the Keychain, which can hold the page for a password after the app is made again. Each opening turns the same key to a new private half (`turnKey`), so what was said stays the person's.

## Not yet

An app someone can download without a terminal. That takes an Apple developer account, signing and an updater.
