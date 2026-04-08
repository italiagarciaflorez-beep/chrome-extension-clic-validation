(function () {
  if (window !== window.top) return;
  if (window.__autoConfirmBooted) return;
  window.__autoConfirmBooted = true;

  const SELECTOR_CONFIRM = 'ion-button[data-component-id="confirmlocation_taptoconfirm_button"]';
  const SELECTOR_OKAY = 'span.alert-button-inner.sc-ion-alert-md';
  const COOLDOWN_MS = 3000;
  let lastAction = 0;
  let mode = null;

  // Posición relativa del botón "volver" en pantalla (desde la esquina inferior izquierda)
  // Ajusta solo si el botón cambia de posición vertical
  const OFFSET_FROM_BOTTOM = 40; // píxeles desde el borde inferior
  const OFFSET_FROM_LEFT = 30;   // píxeles desde el borde izquierdo

  // === Utilidades ===
  function showBadge(msg) {
    const div = document.createElement("div");
    Object.assign(div.style, {
      position: "fixed",
      right: "16px",
      bottom: "16px",
      background: "#003366",
      color: "#fff",
      padding: "6px 10px",
      borderRadius: "999px",
      fontSize: "12px",
      zIndex: 999999999,
      fontFamily: "Arial, sans-serif",
      opacity: 0.9
    });
    div.textContent = msg;
    document.body.appendChild(div);
    setTimeout(() => div.remove(), 200);
  }

  function cooldown() {
    const now = Date.now();
    if (now - lastAction < COOLDOWN_MS) return true;
    lastAction = now;
    return false;
  }

  function drawMarker(x, y, color = "red") {
    const marker = document.createElement("div");
    Object.assign(marker.style, {
      position: "fixed",
      left: `${x - 10}px`,
      top: `${y - 10}px`,
      width: "20px",
      height: "20px",
      borderRadius: "50%",
      backgroundColor: color,
      opacity: 0.9,
      zIndex: 2147483647,
      pointerEvents: "none",
      transition: "transform 0.4s ease-out, opacity 0.4s ease-out",
      transform: "scale(1)"
    });
    document.body.appendChild(marker);
    setTimeout(() => {
      marker.style.transform = "scale(2)";
      marker.style.opacity = "0";
      setTimeout(() => marker.remove(), 200);
    }, 50);
  }

  function clickPhysical(x, y, label, color = "red") {
    drawMarker(x, y, color);
    chrome.runtime.sendMessage({ action: "send_click_cdp", x, y }, (r) => {
      showBadge(r?.ok ? "Click " + label : "Error " + label);
    });
  }

  // Calcula las coordenadas visibles del botón volver según la ventana actual
  function getBackButtonCoords() {
    const viewportHeight = window.innerHeight;
    const x = OFFSET_FROM_LEFT;
    const y = viewportHeight - OFFSET_FROM_BOTTOM;
    return { x, y };
  }

  async function actOnOkaySequence() {
    if (mode && mode !== "okay") return;
    if (cooldown()) return;
    mode = "okay";

    // 1️⃣ Clic físico en OKAY
    const okayBtn = document.querySelector(SELECTOR_OKAY);
    if (okayBtn) {
      const rect = okayBtn.getBoundingClientRect();
      const x = rect.left + rect.width / 2;
      const y = rect.top + rect.height / 2;
      clickPhysical(x, y, "Okay", "blue");
      await new Promise(res => setTimeout(res, 200));
    }

    // 2️⃣ Clic físico por coordenadas (esquina inferior izquierda)
    const { x, y } = getBackButtonCoords();
    const el = document.elementFromPoint(x, y);
    if (el) {
      clickPhysical(x, y, "Botón volver (coordenadas)", "red");
    } else {
      showBadge("No se detectó ningún elemento en las coordenadas");
    }

    mode = null;
  }

  function actOnConfirmButton(btn) {
    if (mode && mode !== "confirm") return;
    if (cooldown()) return;
    mode = "confirm";
    chrome.runtime.sendMessage({ action: "send_enter_cdp" }, (r) => {
      showBadge(r?.ok ? "Enter enviado" : "Error Enter");
      mode = null;
    });
  }

  function findAndAct() {
    if (mode === "okay") return;
    const confirmBtn = document.querySelector(SELECTOR_CONFIRM);
    const okayBtn = document.querySelector(SELECTOR_OKAY);
    if (okayBtn) actOnOkaySequence();
    else if (confirmBtn) actOnConfirmButton(confirmBtn);
  }

  const observer = new MutationObserver(findAndAct);
  observer.observe(document.documentElement || document.body, { childList: true, subtree: true });
  const poll = setInterval(findAndAct, 300);

  window.addEventListener("beforeunload", () => {
    try { observer.disconnect(); } catch {}
    try { clearInterval(poll); } catch {}
  });

  showBadge("AutoConfirm por coordenadas visibles listo");
})();
