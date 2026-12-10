// YouTube ignores clicks made by page scripts (it checks event.isTrusted), so the
// content script asks this worker to make a real input event through Chrome's
// debugger protocol. It attaches only for the moment of the event, then detaches.
//
// Two ways to press the button:
//  - "mouse": a real click at the button's position. Used when the window is in front.
//  - "key":   a real Enter key press on the (already focused) button. Used when the
//             window is minimized, covered or not focused. Chrome doesn't draw hidden
//             windows, and a mouse click can't be matched to a spot on an undrawn page,
//             so it would wait until the window is shown again. Key presses go straight
//             to the focused element and don't need the page to be drawn.
const busy = new Set();
const STEP_TIMEOUT_MS = 2000;

function withTimeout(promise, ms) {
  return Promise.race([
    promise,
    new Promise((_, reject) => setTimeout(() => reject(new Error('timed out')), ms))
  ]);
}

function send(target, method, params) {
  return withTimeout(new Promise((resolve, reject) => {
    chrome.debugger.sendCommand(target, method, params, (res) => {
      if (chrome.runtime.lastError) reject(chrome.runtime.lastError);
      else resolve(res);
    });
  }), STEP_TIMEOUT_MS);
}

function attach(target) {
  return withTimeout(new Promise((resolve, reject) => {
    chrome.debugger.attach(target, '1.3', () => {
      if (chrome.runtime.lastError) reject(chrome.runtime.lastError);
      else resolve();
    });
  }), STEP_TIMEOUT_MS);
}

function detach(target) {
  return new Promise((resolve) => chrome.debugger.detach(target, () => {
    void chrome.runtime.lastError; // already detached is fine
    resolve();
  }));
}

async function mouseClick(target, x, y) {
  const base = { x, y, button: 'left', clickCount: 1 };
  await send(target, 'Input.dispatchMouseEvent', { type: 'mouseMoved', x, y });
  await send(target, 'Input.dispatchMouseEvent', { type: 'mousePressed', ...base });
  await send(target, 'Input.dispatchMouseEvent', { type: 'mouseReleased', ...base });
}

async function enterKey(target) {
  // Let the page behave as if its window had focus, so the key press is handled.
  try { await send(target, 'Emulation.setFocusEmulationEnabled', { enabled: true }); } catch (_) {}
  const key = { key: 'Enter', code: 'Enter', windowsVirtualKeyCode: 13, nativeVirtualKeyCode: 13 };
  try {
    await send(target, 'Input.dispatchKeyEvent', { type: 'keyDown', text: '\r', unmodifiedText: '\r', ...key });
    await send(target, 'Input.dispatchKeyEvent', { type: 'keyUp', ...key });
  } finally {
    try { await send(target, 'Emulation.setFocusEmulationEnabled', { enabled: false }); } catch (_) {}
  }
}

async function press(tabId, msg) {
  if (busy.has(tabId)) return false;
  busy.add(tabId);
  const target = { tabId };
  try {
    await attach(target);
    if (msg.mode === 'key') await enterKey(target);
    else await mouseClick(target, msg.x, msg.y);
    return true;
  } catch (e) {
    console.warn('YouTube Auto Skip: press failed', e && e.message);
    return false;
  } finally {
    await detach(target);
    busy.delete(tabId);
  }
}

chrome.runtime.onMessage.addListener((msg, sender, sendResponse) => {
  if (msg && msg.type === 'skip' && sender.tab && sender.frameId === 0) {
    press(sender.tab.id, msg).then((ok) => sendResponse({ ok }));
    return true; // async response
  }
  if (msg && msg.type === 'skipped') {
    chrome.storage.local.get({ skipped: 0 }, (r) =>
      chrome.storage.local.set({ skipped: (r.skipped || 0) + 1 }));
  }
});
