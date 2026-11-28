// Preview only: stands in for the chrome.* extension APIs so the concept opens as a normal web page.
// Not part of the extension. To ship a concept, copy its popup.html into extension/ (popup.js is shared).
if (!window.chrome || !window.chrome.storage) {
  window.chrome = {
    storage: { sync: { get: (d, cb) => cb({ ...d, sensitivity: 6, duration: 3, direction: 'right' }), set: () => {} } },
    tabs: { query: async () => [{ id: 1 }], sendMessage: async () => { throw new Error('preview'); } },
    commands: { getAll: (cb) => cb([{ name: 'snap', shortcut: 'Alt+Shift+S' }]) },
  };
}
