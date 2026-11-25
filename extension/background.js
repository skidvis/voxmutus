// Click the toolbar icon to toggle. One tab at a time.
const DELAY = 2.5; // seconds the audio lags; the video is delayed by the same amount. Tune if lips drift.

chrome.action.onClicked.addListener(async (tab) => {
  const open = await chrome.runtime.getContexts({ contextTypes: ['OFFSCREEN_DOCUMENT'] });
  if (open.length) {
    await chrome.offscreen.closeDocument(); // ends the capture, tab audio returns to normal
    chrome.action.setBadgeText({ text: '' });
    await inject(tab, 0); // ponytail: stops the video delay in the clicked tab, assumes it's the same tab
    return;
  }
  let streamId;
  try {
    streamId = await chrome.tabCapture.getMediaStreamId({ targetTabId: tab.id });
  } catch (e) {
    chrome.action.setBadgeText({ text: 'ERR' });
    chrome.action.setTitle({ title: String(e) });
    return;
  }
  await chrome.offscreen.createDocument({
    url: 'offscreen.html', reasons: ['USER_MEDIA'], justification: 'Process tab audio',
  });
  chrome.runtime.sendMessage({ streamId, delay: DELAY });
  await inject(tab, DELAY);
});

const inject = (tab, delay) => chrome.scripting.executeScript({
  target: { tabId: tab.id, allFrames: true }, files: ['delayvideo.js'],
}).then(() => chrome.scripting.executeScript({
  target: { tabId: tab.id, allFrames: true }, func: (d) => window.__svDelay(d), args: [delay],
})).catch(() => {}); // pages like chrome:// can't be scripted; audio still works

chrome.runtime.onMessage.addListener(({ status, detail }) => {
  if (!status) return;
  chrome.action.setBadgeText({ text: status });
  chrome.action.setTitle({ title: detail }); // hover the icon to read it
});
