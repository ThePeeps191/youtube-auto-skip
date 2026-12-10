# YouTube Auto Skip

A small Chrome extension that clicks YouTube's **Skip** button as soon as it appears.

**Website:** https://thepeeps191.github.io/youtube-auto-skip

It is **not an ad blocker**. Ads still load and play; when an ad has no Skip button (an unskippable ad), the extension simply waits for it to finish.

## How it works

- `content.js` checks the YouTube player four times a second for a visible Skip button.
- YouTube ignores clicks made by page scripts (it checks `event.isTrusted`), so when the button is found, `background.js` presses it with real input through Chrome's debugger protocol, attaching only for that moment:
  - **Window in front:** a real mouse click on the button.
  - **Window minimized, covered or unfocused:** Chrome doesn't draw hidden windows, so a mouse click would wait until the window is shown again. Instead the button is focused and a real Enter key press is sent. If that fails twice while the Skip button is showing, the ad video is jumped to its end.
- The popup has an on/off switch and a count of ads skipped.

## Install

1. Download or clone this repo.
2. Open `chrome://extensions` and turn on **Developer mode**.
3. Click **Load unpacked** and select this folder.
4. Refresh any open YouTube tabs.

## Notes

- Chrome briefly shows a "started debugging this browser" bar each time an ad is skipped. That's Chrome's own notice for the `debugger` permission and can't be hidden by an extension.
- When the window is in front, the player must be on screen for the click to land; if you've scrolled it out of view, the extension waits.
- Works on youtube.com, not on YouTube videos embedded in other sites.
- YouTube changes its player markup from time to time. If skipping stops working, the selectors at the top of `content.js` probably need updating.

## Website

The product page lives in `docs/` and is served by GitHub Pages (Settings → Pages → Deploy from a branch → `main` / `/docs`).
