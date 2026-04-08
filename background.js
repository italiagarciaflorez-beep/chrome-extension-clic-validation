// background.js — Maneja acciones CDP: focus bajo punto, click físico y Enter físico
// Requiere permiso "debugger" en manifest.

const attachedTabs = new Map(); // tabId -> true

async function ensureAttached(tabId) {
  if (attachedTabs.has(tabId)) return;
  await new Promise((res, rej) => {
    chrome.debugger.attach({ tabId }, "1.3", () => {
      if (chrome.runtime.lastError) return rej(chrome.runtime.lastError);
      res();
    });
  });
  // Habilitar dominios necesarios
  await sendCDP(tabId, "Runtime.enable", {});
  await sendCDP(tabId, "Page.enable", {});
  await sendCDP(tabId, "DOM.enable", {});
  attachedTabs.set(tabId, true);
}

function detach(tabId) {
  if (!attachedTabs.has(tabId)) return;
  try {
    chrome.debugger.detach({ tabId });
  } catch {}
  attachedTabs.delete(tabId);
}

function sendCDP(tabId, method, params) {
  return new Promise((res, rej) => {
    chrome.debugger.sendCommand({ tabId }, method, params, (result) => {
      if (chrome.runtime.lastError) return rej(chrome.runtime.lastError);
      res(result);
    });
  });
}

chrome.tabs.onRemoved.addListener((tabId) => detach(tabId));
chrome.runtime.onSuspend.addListener(() => {
  for (const tabId of attachedTabs.keys()) detach(tabId);
});

// Util: convertir a número seguro
const n = (v, def) => (Number.isFinite(v) ? v : def);

// Hace focus en el elemento bajo las coordenadas (viewport) usando Runtime.evaluate
async function focusUnderPoint(tabId, x, y) {
  await ensureAttached(tabId);
  const expr = `
    (function(){
      const x=${Math.round(n(x,0))}, y=${Math.round(n(y,0))};
      let el = document.elementFromPoint(x, y);
      if (!el) return false;
      try { if (el.focus) el.focus({preventScroll:true}); } catch {}
      return !!el;
    })()
  `;
  await sendCDP(tabId, "Runtime.evaluate", { expression: expr, returnByValue: true });
}

// Click físico (mouse) en coordenadas (centro del botón)
async function clickPhysical(tabId, x, y) {
  await ensureAttached(tabId);
  const px = n(x, 0), py = n(y, 0);
  // move
  await sendCDP(tabId, "Input.dispatchMouseEvent", { type: "mouseMoved", x: px, y: py, button: "none" });
  // down
  await sendCDP(tabId, "Input.dispatchMouseEvent", { type: "mousePressed", x: px, y: py, button: "left", clickCount: 1 });
  // up
  await sendCDP(tabId, "Input.dispatchMouseEvent", { type: "mouseReleased", x: px, y: py, button: "left", clickCount: 1 });
}

// Enter físico (tecla real) al foco actual
async function enterPhysical(tabId) {
  await ensureAttached(tabId);
  const base = {
    key: "Enter",
    code: "Enter",
    windowsVirtualKeyCode: 13,
    nativeVirtualKeyCode: 13,
    text: "\r", // algunas apps esperan CR
    unmodifiedText: "\r"
  };
  await sendCDP(tabId, "Input.dispatchKeyEvent", { type: "keyDown",  ...base });
  await sendCDP(tabId, "Input.dispatchKeyEvent", { type: "keyUp",    ...base });
}

chrome.runtime.onMessage.addListener((msg, sender, sendResponse) => {
  (async () => {
    try {
      const tabId = sender.tab?.id;
      if (!tabId) throw new Error("No tabId en sender.");

      if (msg.action === "focus_under_point") {
        await focusUnderPoint(tabId, msg.x, msg.y);
        sendResponse({ ok: true });
      } else if (msg.action === "send_enter_cdp") {
        await enterPhysical(tabId);
        sendResponse({ ok: true });
      } else if (msg.action === "send_click_cdp") {
        await clickPhysical(tabId, msg.x, msg.y);
        sendResponse({ ok: true });
      } else {
        sendResponse({ ok: false, error: "acción desconocida" });
      }
    } catch (e) {
      sendResponse({ ok: false, error: String(e?.message || e) });
    }
  })();
  return true; // responder async
});
