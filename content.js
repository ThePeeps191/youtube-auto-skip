// YouTube Auto Skip — clicks the "Skip" button the moment it becomes clickable.
// It never force-ends an ad: if there's no skip button (unskippable ad), the ad just plays.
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

  const CHECK_EVERY_MS = 250;
  const RETRY_AFTER_MS = 1500; // if the button is still there after a click, try again after this

  let enabled = true;
  let lastClickAt = 0;
  let pending = false;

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
    // Must be inside the visible window, or a real click can't land on it.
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

  function tick() {
    if (!enabled || pending) return;
    if (Date.now() - lastClickAt < RETRY_AFTER_MS) return;
    const btn = findSkipButton();
    if (!btn) return;

    const r = btn.getBoundingClientRect();
    lastClickAt = Date.now();
    pending = true;
    try {
      chrome.runtime.sendMessage(
        { type: 'skip', x: r.left + r.width / 2, y: r.top + r.height / 2 },
        () => { void chrome.runtime.lastError; pending = false; }
      );
    } catch (_) {
      pending = false; // extension was reloaded; this old script is orphaned
    }
  }

  // A cheap poll is more reliable on YouTube (a single-page app that rebuilds the player)
  // than watching the whole DOM with a MutationObserver.
  setInterval(tick, CHECK_EVERY_MS);
})();
