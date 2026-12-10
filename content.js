// YouTube Auto Skip — presses the "Skip" button the moment it becomes clickable.
// It never force-ends an ad that has no Skip button: unskippable ads just play.
(() => {
  // YouTube renames these classes now and then, so several known variants are checked.
  const SKIP_SELECTORS = [
    '.ytp-skip-ad-button',
    '.ytp-ad-skip-button',
    '.ytp-ad-skip-button-modern',
    '.ytp-ad-skip-button-slot button',
    '.ytp-ad-skip-button-container button',
    'button[id^="skip-button"]',
    'button[class*="skip-ad"]',
    'button[class*="ad-skip"]'
  ];
  // Fallback: an English "Skip" / "Skip ad" / "Skip ads" button inside a player that is showing an ad.
  const SKIP_TEXT = /^skip( ads?)?$/i;

  const CHECK_EVERY_MS = 250;   // background tabs get slowed to about once a second by Chrome; that's fine
  const RETRY_AFTER_MS = 1500;  // if the button is still there after a press, try again after this

  let enabled = true;
  let lastPressAt = 0;
  let pending = false;
  let lastButton = null;
  let triesOnButton = 0;

  try {
    chrome.storage.sync.get({ enabled: true }, (res) => { enabled = res.enabled; });
    chrome.storage.onChanged.addListener((changes, area) => {
      if (area === 'sync' && changes.enabled) enabled = changes.enabled.newValue;
    });
  } catch (_) { /* storage unavailable: stay enabled */ }

  function isClickable(el) {
    if (!el || !el.isConnected || el.disabled) return false;
    const style = getComputedStyle(el);
    if (style.display === 'none' || style.visibility === 'hidden' || style.pointerEvents === 'none') return false;
    if (parseFloat(style.opacity) === 0) return false;
    const r = el.getBoundingClientRect(); // 0×0 if any ancestor is hidden
    if (r.width <= 0 || r.height <= 0) return false;
    return true;
  }

  function inViewport(el) {
    const r = el.getBoundingClientRect();
    const cx = r.left + r.width / 2, cy = r.top + r.height / 2;
    return cx >= 0 && cy >= 0 && cx <= innerWidth && cy <= innerHeight;
  }

  function findSkipButton() {
    for (const sel of SKIP_SELECTORS) {
      for (const el of document.querySelectorAll(sel)) {
        if (isClickable(el)) return el;
      }
    }
    const adPlayer = document.querySelector('.html5-video-player.ad-showing, .html5-video-player.ad-interrupting');
    if (adPlayer) {
      for (const el of adPlayer.querySelectorAll('button')) {
        if (SKIP_TEXT.test((el.textContent || '').trim()) && isClickable(el)) return el;
      }
    }
    return null;
  }

  // Last resort for a background window, used only while a Skip button is showing
  // (so only for ads YouTube already lets you skip): jump the ad video to its end.
  function jumpAdToEnd() {
    const player = document.querySelector('.html5-video-player.ad-showing');
    const video = player && player.querySelector('video');
    if (video && isFinite(video.duration) && video.duration > 0) {
      video.currentTime = video.duration;
      return true;
    }
    return false;
  }

  function send(msg, done) {
    try {
      chrome.runtime.sendMessage(msg, (res) => { void chrome.runtime.lastError; done && done(res); });
    } catch (_) {
      done && done(null); // extension was reloaded; this old script is orphaned
    }
  }

  function watchForSkip(btn) {
    // Count the skip once the button goes away.
    const started = Date.now();
    const timer = setInterval(() => {
      if (!btn.isConnected || !isClickable(btn)) {
        clearInterval(timer);
        send({ type: 'skipped' });
      } else if (Date.now() - started > 10000) {
        clearInterval(timer);
      }
    }, 300);
  }

  function tick() {
    if (!enabled || pending) return;
    if (Date.now() - lastPressAt < RETRY_AFTER_MS) return;
    const btn = findSkipButton();
    if (!btn) { lastButton = null; triesOnButton = 0; return; }

    if (btn !== lastButton) { lastButton = btn; triesOnButton = 0; }
    triesOnButton++;
    lastPressAt = Date.now();

    // Window in front and focused → real mouse click (doesn't move keyboard focus,
    // so it won't interrupt you if you're typing a comment).
    // Window minimized, covered or not focused → focus the button and send a real Enter.
    const inBackground = document.hidden || !document.hasFocus();

    if (!inBackground && inViewport(btn)) {
      const r = btn.getBoundingClientRect();
      pending = true;
      send({ type: 'skip', mode: 'mouse', x: r.left + r.width / 2, y: r.top + r.height / 2 },
        () => { pending = false; });
      if (triesOnButton === 1) watchForSkip(btn);
      return;
    }

    if (inBackground) {
      if (triesOnButton >= 3 && jumpAdToEnd()) return; // Enter didn't work twice; use the fallback
      const previous = document.activeElement;
      btn.focus({ preventScroll: true });
      pending = true;
      send({ type: 'skip', mode: 'key' }, () => {
        pending = false;
        // Put focus back where it was if that element is still around.
        if (previous && previous !== document.body && previous.isConnected && previous !== btn) {
          try { previous.focus({ preventScroll: true }); } catch (_) {}
        }
      });
      if (triesOnButton === 1) watchForSkip(btn);
    }
    // Window in front but player scrolled out of view: wait until it's visible.
  }

  // A cheap poll is more reliable on YouTube (a single-page app that rebuilds the player)
  // than watching the whole DOM with a MutationObserver.
  setInterval(tick, CHECK_EVERY_MS);
})();
