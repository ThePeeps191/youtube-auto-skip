// YouTube ignores clicks made by page scripts (it checks event.isTrusted), so the
// content script asks this worker to make a real click through Chrome's debugger
// protocol. It attaches only for the instant of the click, then detaches.
const busy = new Set();

function send(target, method, params) {
  return new Promise((resolve, reject) => {
    chrome.debugger.sendCommand(target, method, params, (res) => {
      if (chrome.runtime.lastError) reject(chrome.runtime.lastError);
      else resolve(res);
    });
  });
}

function attach(target) {
  return new Promise((resolve, reject) => {
    chrome.debugger.attach(target, '1.3', () => {
      if (chrome.runtime.lastError) reject(chrome.runtime.lastError);
      else resolve();
    });
  });
}

function detach(target) {
  return new Promise((resolve) => chrome.debugger.detach(target, () => {
    void chrome.runtime.lastError; // already detached is fine
    resolve();
  }));
}

async function realClick(tabId, x, y) {
  if (busy.has(tabId)) return false;
  busy.add(tabId);
  const target = { tabId };
  try {
    await attach(target);
    const base = { x, y, button: 'left', clickCount: 1 };
    await send(target, 'Input.dispatchMouseEvent', { type: 'mouseMoved', x, y });
    await send(target, 'Input.dispatchMouseEvent', { type: 'mousePressed', ...base });
    await send(target, 'Input.dispatchMouseEvent', { type: 'mouseReleased', ...base });
    return true;
  } catch (e) {
    console.warn('YouTube Auto Skip: click failed', e && e.message);
    return false;
  } finally {
    await detach(target);
    busy.delete(tabId);
  }
}

chrome.runtime.onMessage.addListener((msg, sender, sendResponse) => {
  if (msg && msg.type === 'skip' && sender.tab && sender.frameId === 0) {
    realClick(sender.tab.id, msg.x, msg.y).then((ok) => {
      if (ok) {
        chrome.storage.local.get({ skipped: 0 }, (r) =>
          chrome.storage.local.set({ skipped: (r.skipped || 0) + 1 }));
      }
      sendResponse({ ok });
    });
    return true; // async response
  }
});
