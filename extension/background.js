chrome.commands.onCommand.addListener(async (command, tab) => {
  if (command !== 'snap') return;
  tab = tab || (await chrome.tabs.query({ active: true, lastFocusedWindow: true }))[0];
  if (tab) chrome.tabs.sendMessage(tab.id, { type: 'snap' }).catch(() => {});
});
