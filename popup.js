const chatLabel = document.getElementById("chatLabel");
const statusBox = document.getElementById("statusBox");
const startBtn = document.getElementById("startBtn");
const stopBtn = document.getElementById("stopBtn");
const verTag = document.getElementById("verTag");
const updateBanner = document.getElementById("updateBanner");

let activeTabId = null;

async function checkUpdate() {
  try {
    const manifest = chrome.runtime.getManifest();
    if (verTag) verTag.textContent = `v${manifest.version}`;
    const res = await chrome.runtime.sendMessage({ type: "CHECK_UPDATE" });
    if (res?.ok && res.hasUpdate && updateBanner) {
      updateBanner.classList.add("visible");
      updateBanner.innerHTML =
        `🚀 <b>Nueva versión v${res.latestVersion} disponible</b><br>` +
        `Ejecuta <b>ACTUALIZAR.bat</b> o <a href="${res.repoUrl}" target="_blank">ver en GitHub</a>.`;
    }
  } catch {
    // ignore offline errors
  }
}

async function init() {
  checkUpdate();
  const [tab] = await chrome.tabs.query({ active: true, currentWindow: true });
  if (!tab || !tab.url || !tab.url.startsWith("https://web.whatsapp.com")) {
    chatLabel.textContent = "Abre web.whatsapp.com para usar";
    statusBox.textContent = "⚠️ Esta pestaña no es WhatsApp Web.";
    return;
  }

  activeTabId = tab.id;
  try {
    const res = await chrome.tabs.sendMessage(activeTabId, { type: "PING_WA" });
    if (res?.chatTitle) {
      chatLabel.textContent = `Chat activo: ${res.chatTitle}`;
      startBtn.disabled = Boolean(res.isExporting);
      stopBtn.disabled = !res.isExporting;
    } else {
      chatLabel.textContent = "WhatsApp Web abierto";
      statusBox.textContent = "Abre cualquier chat y pulsa Descargar HTML.";
      startBtn.disabled = false;
    }
  } catch {
    chatLabel.textContent = "Recarga WhatsApp Web";
    statusBox.textContent = "⚠️ Recarga la pestaña de WhatsApp Web (F5) tras instalar la extensión.";
  }
}

startBtn.addEventListener("click", async () => {
  if (!activeTabId) return;
  const options = {
    translateMode: document.getElementById("translateMode").value,
    includeMedia: document.getElementById("includeMedia").checked,
    maxMessages: document.getElementById("maxMessages").value,
    theme: document.getElementById("theme").value
  };
  startBtn.disabled = true;
  stopBtn.disabled = false;
  statusBox.textContent = "📥 Exportando... mira el progreso en la esquina inferior derecha de WhatsApp Web.";
  await chrome.tabs.sendMessage(activeTabId, { type: "START_EXPORT", options });
});

stopBtn.addEventListener("click", async () => {
  if (!activeTabId) return;
  await chrome.tabs.sendMessage(activeTabId, { type: "STOP_EXPORT" });
  statusBox.textContent = "⏹️ Deteniendo y generando HTML...";
  stopBtn.disabled = true;
});

init();
