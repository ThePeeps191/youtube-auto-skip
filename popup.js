const toggle = document.getElementById('enabled');
const skipped = document.getElementById('skipped');

chrome.storage.sync.get({ enabled: true }, (res) => { toggle.checked = res.enabled; });
chrome.storage.local.get({ skipped: 0 }, (res) => { skipped.textContent = res.skipped; });

toggle.addEventListener('change', () => {
  chrome.storage.sync.set({ enabled: toggle.checked });
});

document.getElementById('reset').addEventListener('click', () => {
  chrome.storage.local.set({ skipped: 0 });
  skipped.textContent = 0;
});

chrome.storage.onChanged.addListener((changes, area) => {
  if (area === 'local' && changes.skipped) skipped.textContent = changes.skipped.newValue;
});
