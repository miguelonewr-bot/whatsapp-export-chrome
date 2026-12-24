/**
 * Content Script — WhatsApp Export Pro
 * Runs on https://web.whatsapp.com/*
 * Extracts messages + multimedia (Base64), translates PT -> ES via background,
 * and downloads a self-contained WhatsApp-style HTML file.
 */

(() => {
  if (window.__waExportProLoaded) return;
  window.__waExportProLoaded = true;

  let isExporting = false;
  let stopRequested = false;

  const MAX_VIDEO_BYTES = 15 * 1024 * 1024; // 15 MB cap per embedded video

  /* -------------------- Utilities -------------------- */

  function sleep(ms) {
    return new Promise((resolve) => setTimeout(resolve, ms));
  }

  function sanitizeFilename(name) {
    return (name || "whatsapp-chat")
      .replace(/[<>:"/\\|?*\x00-\x1F]/g, "_")
      .replace(/\s+/g, "_")
      .slice(0, 80);
  }

  /**
   * Convert a blob: or data: URL into a Base64 data URL.
   */
  async function urlToDataUrl(url, maxBytes = 25 * 1024 * 1024) {
    if (!url) return null;
    if (url.startsWith("data:")) return url;
    if (!url.startsWith("blob:")) return null;

    try {
      const resp = await fetch(url);
      const blob = await resp.blob();
      if (blob.size > maxBytes) {
        return { tooLarge: true, size: blob.size, mime: blob.type };
      }
      return await new Promise((resolve, reject) => {
        const reader = new FileReader();
        reader.onloadend = () => resolve(reader.result);
        reader.onerror = reject;
        reader.readAsDataURL(blob);
      });
    } catch {
      return null;
    }
  }

  /**
   * Extract text from a message node, preserving line breaks and emoji <img alt="...">.
   */
  function extractRichText(el) {
    if (!el) return "";
    let out = "";

    function walk(node) {
      if (node.nodeType === Node.TEXT_NODE) {
        out += node.nodeValue;
        return;
      }
      if (node.nodeType !== Node.ELEMENT_NODE) return;

      const tag = node.tagName.toLowerCase();
      if (tag === "br") {
        out += "\n";
        return;
      }
      if (tag === "img") {
        const alt = node.getAttribute("alt") || node.getAttribute("data-plain-text");
        if (alt) out += alt;
        return;
      }

      const isBlock = tag === "div" || tag === "p" || tag === "li";
      if (isBlock && out.length > 0 && !out.endsWith("\n")) {
        out += "\n";
      }

      for (const child of node.childNodes) {
        walk(child);
      }
    }

    walk(el);
    return out.replace(/\u200e|\u200f/g, "").trim();
  }

  /**
   * Parse WhatsApp's data-pre-plain-text:
   * e.g. "[14:32, 24/12/2026] João Silva: "
   */
  function parsePrePlainText(raw) {
    if (!raw) return { time: "", date: "", sender: "" };
    const match = raw.match(/^\[([^\]]+)\]\s*(.+?):\s*$/);
    if (!match) return { time: "", date: "", sender: "" };

    const dtPart = match[1].trim();
    const sender = match[2].trim();
    // Split "14:32, 24/12/2026" or "24/12/2026 14:32"
    const parts = dtPart.split(",").map((s) => s.trim());
    let time = "";
    let date = "";
    if (parts.length >= 2) {
      if (/\d{1,2}:\d{2}/.test(parts[0])) {
        time = parts[0];
        date = parts.slice(1).join(", ");
      } else {
        date = parts[0];
        time = parts.slice(1).join(", ");
      }
    } else {
      time = dtPart;
    }
    return { time, date, sender };
  }

  function getActiveChatInfo() {
    const main = document.querySelector("#main");
    if (!main) return null;

    const header = main.querySelector("header");
    let title = "Chat de WhatsApp";
    if (header) {
      const titleEl =
        header.querySelector('[data-testid="conversation-info-header-chat-title"]') ||
        header.querySelector('span[dir="auto"][title]') ||
        header.querySelector('span[dir="auto"]');
      if (titleEl) {
        title = (titleEl.getAttribute("title") || titleEl.textContent || "").trim() || title;
      }
    }

    // Find the scrollable container inside #main
    let scrollContainer = null;
    const sampleMsg = main.querySelector("[data-id]");
    if (sampleMsg) {
      let cur = sampleMsg.parentElement;
      while (cur && cur !== main) {
        const style = getComputedStyle(cur);
        if (
          (style.overflowY === "auto" || style.overflowY === "scroll") &&
          cur.scrollHeight >= cur.clientHeight
        ) {
          scrollContainer = cur;
          break;
        }
        cur = cur.parentElement;
      }
    }
    if (!scrollContainer) {
      scrollContainer =
        main.querySelector('[data-testid="conversation-panel-messages"]') ||
        main.querySelector('[role="application"]')?.parentElement;
    }

    return { main, title, scrollContainer };
  }

  /**
   * Extract a single message object from a DOM node with [data-id].
   */
  async function extractMessageNode(node, chatTitle, includeMedia, mediaCache) {
    const dataId = node.getAttribute("data-id") || "";
    const isOutgoing =
      dataId.startsWith("true_") ||
      Boolean(node.closest(".message-out") || node.querySelector(".message-out"));

    // Quoted message (reply)
    let quote = null;
    const quotedEl =
      node.querySelector('[data-testid="quoted-message"]') ||
      node.querySelector(".quoted-mention")?.closest("div[role='button'], div[class*='quoted']");
    if (quotedEl) {
      const qSpans = Array.from(quotedEl.querySelectorAll('span[dir="auto"], span.quoted-mention'));
      const qTexts = qSpans.map((s) => extractRichText(s)).filter(Boolean);
      if (qTexts.length >= 2) {
        quote = { author: qTexts[0], text: qTexts.slice(1).join(" ") };
      } else if (qTexts.length === 1) {
        quote = { author: "Respuesta", text: qTexts[0] };
      }
    }

    // Sender & timestamp via data-pre-plain-text
    const copyableEl = node.querySelector("[data-pre-plain-text]");
    const prePlain = copyableEl ? copyableEl.getAttribute("data-pre-plain-text") : "";
    let { time, date, sender } = parsePrePlainText(prePlain);

    // Main message text (exclude quoted block)
    let text = "";
    const textContainers = Array.from(
      node.querySelectorAll(".selectable-text.copyable-text, [data-testid='selectable-text']")
    ).filter((el) => !quotedEl || !quotedEl.contains(el));

    if (textContainers.length > 0) {
      text = textContainers.map((el) => extractRichText(el)).filter(Boolean).join("\n");
    }

    // Fallback time
    if (!time) {
      const metaEl = node.querySelector('[data-testid="msg-meta"]');
      if (metaEl) {
        const m = (metaEl.textContent || "").match(/\d{1,2}:\d{2}(?:\s*[ap]\.?\s*m\.?)?/i);
        if (m) time = m[0];
      } else {
        const spans = Array.from(node.querySelectorAll("span"));
        for (let i = spans.length - 1; i >= 0; i--) {
          const t = (spans[i].textContent || "").trim();
          if (/^\d{1,2}:\d{2}(?:\s*[ap]\.?\s*m\.?)?$/i.test(t)) {
            time = t;
            break;
          }
        }
      }
    }

    // Fallback sender
    if (!sender) {
      if (isOutgoing) {
        sender = "Tú";
      } else {
        // In group chats, sender name is often in a colored span at the top of the bubble
        const senderSpan = node.querySelector('span[aria-label]:not([aria-label=""])');
        const candidate = senderSpan?.getAttribute("aria-label")?.replace(/:\s*$/, "").trim();
        sender = candidate || chatTitle;
      }
    }

    // Links
    const links = [];
    node.querySelectorAll("a[href^='http']").forEach((a) => {
      if (!quotedEl || !quotedEl.contains(a)) {
        links.push({ href: a.href, text: a.textContent.trim() || a.href });
      }
    });

    // Multimedia
    const media = [];
    if (includeMedia) {
      // 1. Images & Stickers
      const imgs = Array.from(node.querySelectorAll("img"));
      for (const img of imgs) {
        if (quotedEl && quotedEl.contains(img)) continue;
        if (img.classList.contains("emoji") || img.hasAttribute("data-plain-text")) continue;
        const src = img.getAttribute("src") || "";
        if (!src.startsWith("blob:") && !src.startsWith("data:")) continue;
        const w = img.naturalWidth || img.width || 0;
        const h = img.naturalHeight || img.height || 0;
        if (w > 0 && w <= 42 && h > 0 && h <= 42) continue; // skip tiny icons/avatars

        let dataUrl = mediaCache.get(src);
        if (dataUrl === undefined) {
          dataUrl = await urlToDataUrl(src);
          mediaCache.set(src, dataUrl);
        }
        if (typeof dataUrl === "string") {
          const isSticker =
            Boolean(img.closest('[data-testid="sticker"]')) ||
            (img.alt === "" && w > 80 && w <= 220 && dataUrl.includes("image/webp"));
          media.push({ type: isSticker ? "sticker" : "image", dataUrl });
        }
      }

      // 2. Videos / GIFs
      const videos = Array.from(node.querySelectorAll("video"));
      for (const vid of videos) {
        if (quotedEl && quotedEl.contains(vid)) continue;
        const src = vid.getAttribute("src") || vid.querySelector("source")?.getAttribute("src") || "";
        if (!src.startsWith("blob:")) continue;

        let res = mediaCache.get(src);
        if (res === undefined) {
          res = await urlToDataUrl(src, MAX_VIDEO_BYTES);
          mediaCache.set(src, res);
        }
        if (typeof res === "string") {
          media.push({ type: "video", dataUrl: res });
        } else if (res?.tooLarge) {
          media.push({
            type: "video_note",
            note: `Video demasiado grande para incrustar (${(res.size / 1024 / 1024).toFixed(1)} MB)`
          });
        }
      }

      // 3. Audio / Voice Notes
      const audios = Array.from(node.querySelectorAll("audio"));
      let hasAudioTag = false;
      for (const aud of audios) {
        const src = aud.getAttribute("src") || "";
        if (!src.startsWith("blob:")) continue;
        hasAudioTag = true;
        let dataUrl = mediaCache.get(src);
        if (dataUrl === undefined) {
          dataUrl = await urlToDataUrl(src);
          mediaCache.set(src, dataUrl);
        }
        if (typeof dataUrl === "string") {
          media.push({ type: "audio", dataUrl });
        }
      }

      if (!hasAudioTag) {
        const voiceBtn = node.querySelector(
          '[data-testid="audio-play"], [data-icon="audio-play"], [data-icon="ptt-play"], [aria-label*="voz" i], [aria-label*="voice" i]'
        );
        if (voiceBtn) {
          const durMatch = (node.textContent || "").match(/\b\d{1,2}:\d{2}\b/);
          media.push({
            type: "audio_placeholder",
            duration: durMatch ? durMatch[0] : "Nota de voz"
          });
        }
      }

      // 4. Documents
      const docEl = node.querySelector(
        '[data-testid="document-thumb"], [data-icon*="document"]'
      );
      if (docEl) {
        const docText = (node.innerText || "")
          .split("\n")
          .map((s) => s.trim())
          .filter(Boolean)
          .slice(0, 3)
          .join(" • ");
        media.push({ type: "document", label: docText || "Documento adjunto" });
      }
    }

    // Skip empty non-media system wrappers
    if (!text && media.length === 0 && !quote && links.length === 0) {
      return null;
    }

    const key = dataId || `${sender}|${date}|${time}|${text.slice(0, 40)}|${media.length}`;
    return {
      id: key,
      isOutgoing,
      sender,
      time,
      date,
      text,
      translatedText: "",
      detectedLang: "",
      quote,
      media,
      links
    };
  }

  /**
   * Collect all currently visible messages in DOM order.
   */
  async function collectVisibleMessages(main, chatTitle, includeMedia, mediaCache, collectedMap) {
    const nodes = Array.from(main.querySelectorAll("[data-id]"));
    let added = 0;
    const newlyFound = [];

    for (const node of nodes) {
      const msg = await extractMessageNode(node, chatTitle, includeMedia, mediaCache);
      if (!msg) continue;
      if (!collectedMap.has(msg.id)) {
        collectedMap.set(msg.id, msg);
        newlyFound.push(msg);
        added++;
      }
    }
    return { added, newlyFound };
  }

  /**
   * Main export workflow: scroll up -> collect -> translate -> generate HTML -> download.
   */
  async function runExport(options, updateStatus) {
    if (isExporting) return;
    const chat = getActiveChatInfo();
    if (!chat || !chat.scrollContainer) {
      updateStatus("⚠️ Abre un chat en WhatsApp Web primero.");
      return;
    }

    isExporting = true;
    stopRequested = false;

    const { main, title, scrollContainer } = chat;
    const rawMax = options.maxMessages;
    const maxMessages =
      rawMax === "0" || rawMax === 0 || !rawMax ? Infinity : Number(rawMax) || Infinity;
    const includeMedia = options.includeMedia !== false;
    const translateMode = options.translateMode || "auto_pt"; // 'auto_pt' | 'all_to_es' | 'none'
    const theme = options.theme || "dark";

    const mediaCache = new Map();
    const collectedMap = new Map();
    // Maintain chronological order: each scroll-up prepends older messages
    let orderedMessages = [];

    try {
      updateStatus(`Iniciando captura de "${title}"...`);

      let noNewRounds = 0;
      const MAX_NO_NEW_ROUNDS = 5;

      // Start from bottom (latest) or current position and scroll up
      while (!stopRequested && orderedMessages.length < maxMessages) {
        const nodes = Array.from(main.querySelectorAll("[data-id]"));
        // Skip already-captured nodes BEFORE extracting DOM/media
        const unseenNodes = nodes.filter((node) => {
          const did = node.getAttribute("data-id");
          return !did || !collectedMap.has(did);
        });

        const extracted = await Promise.all(
          unseenNodes.map((node) =>
            extractMessageNode(node, title, includeMedia, mediaCache)
          )
        );

        const batchOrdered = [];
        for (const msg of extracted) {
          if (!msg) continue;
          if (!collectedMap.has(msg.id)) {
            collectedMap.set(msg.id, msg);
            batchOrdered.push(msg);
          }
        }

        if (batchOrdered.length > 0) {
          // Since we scroll UP, newly discovered messages are older -> prepend
          orderedMessages = [...batchOrdered, ...orderedMessages];
          noNewRounds = 0;
        } else {
          noNewRounds++;
        }

        const limitLabel = maxMessages === Infinity ? "todo el chat" : `límite ${maxMessages}`;
        updateStatus(
          `📥 Capturando mensajes: ${orderedMessages.length} (${limitLabel})...`
        );

        if (orderedMessages.length >= maxMessages || stopRequested) {
          break;
        }

        if (scrollContainer.scrollTop <= 5 && noNewRounds >= MAX_NO_NEW_ROUNDS) {
          break;
        }

        // Fast scroll up in large chunks; wait slightly longer only at top boundary
        const step = Math.max(900, Math.floor(scrollContainer.clientHeight * 1.5));
        scrollContainer.scrollTop = Math.max(0, scrollContainer.scrollTop - step);
        await sleep(scrollContainer.scrollTop <= 5 ? 550 : 280);
      }

      if (maxMessages !== Infinity && orderedMessages.length > maxMessages) {
        orderedMessages = orderedMessages.slice(orderedMessages.length - maxMessages);
      }

      if (orderedMessages.length === 0) {
        updateStatus("⚠️ No se encontraron mensajes en el chat actual.");
        return;
      }

      // Fill missing dates from neighboring messages
      let lastDate = "";
      for (const m of orderedMessages) {
        if (m.date) lastDate = m.date;
        else if (lastDate) m.date = lastDate;
      }

      // Translate if requested
      if (translateMode !== "none") {
        const toTranslateIdx = [];
        const texts = [];
        orderedMessages.forEach((m, idx) => {
          if (m.text && m.text.trim().length > 1) {
            toTranslateIdx.push(idx);
            texts.push(m.text);
          }
        });

        if (texts.length > 0) {
          const CHUNK = 80;
          for (let i = 0; i < texts.length; i += CHUNK) {
            updateStatus(
              `🌐 Traduciendo mensajes (${Math.min(i + CHUNK, texts.length)}/${texts.length})...`
            );
            const slice = texts.slice(i, i + CHUNK);
            const res = await chrome.runtime.sendMessage({
              type: "TRANSLATE_BATCH",
              texts: slice,
              mode: translateMode
            });

            if (res?.ok && Array.isArray(res.results)) {
              res.results.forEach((item, j) => {
                const msgIdx = toTranslateIdx[i + j];
                if (item?.show && item.translated) {
                  orderedMessages[msgIdx].translatedText = item.translated;
                  orderedMessages[msgIdx].detectedLang = item.detectedLang || "pt";
                }
              });
            }
          }
        }
      }

      updateStatus("🎨 Generando archivo HTML...");
      const html = window.WAExportHTML.generate({
        chatTitle: title,
        exportedAt: new Date().toLocaleString("es-ES"),
        messages: orderedMessages,
        theme
      });

      const blob = new Blob([html], { type: "text/html;charset=utf-8" });
      const blobUrl = URL.createObjectURL(blob);
      const a = document.createElement("a");
      const dateTag = new Date().toISOString().slice(0, 10);
      a.href = blobUrl;
      a.download = `WhatsApp_${sanitizeFilename(title)}_${dateTag}.html`;
      document.body.appendChild(a);
      a.click();
      a.remove();
      setTimeout(() => URL.revokeObjectURL(blobUrl), 15000);

      updateStatus(`✅ ¡Listo! ${orderedMessages.length} mensajes descargados en HTML.`);
    } catch (err) {
      updateStatus(`❌ Error: ${err.message}`);
    } finally {
      isExporting = false;
      stopRequested = false;
      syncHudButtons();
    }
  }

  /* -------------------- Floating HUD -------------------- */

  let hudPanel, statusBox, startBtn, stopBtn;

  function syncHudButtons() {
    if (!startBtn || !stopBtn) return;
    startBtn.disabled = isExporting;
    stopBtn.disabled = !isExporting;
  }

  function injectHUD() {
    if (document.getElementById("wa-export-hud")) return;

    const hud = document.createElement("div");
    hud.id = "wa-export-hud";
    hud.innerHTML = `
      <button id="wa-export-fab" title="Descargar chat en HTML">
        <span>📥</span>
        <span>Exportar HTML</span>
      </button>
      <div id="wa-export-panel">
        <div class="wa-exp-header">
          <span class="wa-exp-title">WhatsApp Export Pro</span>
          <button class="wa-exp-close" id="wa-exp-close" title="Cerrar">&times;</button>
        </div>

        <label class="wa-exp-field">
          <span>Traducción (Portugués → Español)</span>
          <select id="wa-exp-translate" class="wa-exp-select">
            <option value="auto_pt" selected>Traducir si está en portugués (Auto)</option>
            <option value="all_to_es">Traducir cualquier idioma al español</option>
            <option value="none">No traducir</option>
          </select>
        </label>

        <div class="wa-exp-row">
          <label for="wa-exp-media">Incluir multimedia (fotos/audio)</label>
          <input type="checkbox" id="wa-exp-media" checked />
        </div>

        <label class="wa-exp-field">
          <span>Cantidad de mensajes a capturar</span>
          <select id="wa-exp-max" class="wa-exp-select">
            <option value="0" selected>Todo el chat (sin límite)</option>
            <option value="500">Últimos 500 mensajes</option>
            <option value="1500">Últimos 1,500 mensajes</option>
            <option value="5000">Últimos 5,000 mensajes</option>
          </select>
        </label>

        <label class="wa-exp-field">
          <span>Tema inicial del HTML</span>
          <select id="wa-exp-theme" class="wa-exp-select">
            <option value="dark" selected>Oscuro (WhatsApp Dark)</option>
            <option value="light">Claro (WhatsApp Light)</option>
          </select>
        </label>

        <div class="wa-exp-status" id="wa-exp-status">
          Abre un chat y pulsa <b>Descargar HTML</b>.
        </div>

        <div class="wa-exp-actions">
          <button class="wa-exp-btn wa-exp-btn-primary" id="wa-exp-start">Descargar HTML</button>
          <button class="wa-exp-btn wa-exp-btn-danger" id="wa-exp-stop" disabled>Detener</button>
        </div>
      </div>
    `;

    document.body.appendChild(hud);

    const fab = document.getElementById("wa-export-fab");
    hudPanel = document.getElementById("wa-export-panel");
    statusBox = document.getElementById("wa-exp-status");
    startBtn = document.getElementById("wa-exp-start");
    stopBtn = document.getElementById("wa-exp-stop");

    fab.addEventListener("click", () => {
      hudPanel.classList.add("open");
      fab.style.display = "none";
    });

    document.getElementById("wa-exp-close").addEventListener("click", () => {
      hudPanel.classList.remove("open");
      fab.style.display = "flex";
    });

    startBtn.addEventListener("click", () => {
      const options = {
        translateMode: document.getElementById("wa-exp-translate").value,
        includeMedia: document.getElementById("wa-exp-media").checked,
        maxMessages: document.getElementById("wa-exp-max").value,
        theme: document.getElementById("wa-exp-theme").value
      };
      syncHudButtons();
      startBtn.disabled = true;
      stopBtn.disabled = false;
      runExport(options, (msg) => {
        if (statusBox) statusBox.textContent = msg;
      });
    });

    stopBtn.addEventListener("click", () => {
      stopRequested = true;
      if (statusBox) statusBox.textContent = "⏹️ Deteniendo y generando HTML...";
    });
  }

  injectHUD();

  // Also allow popup.js to trigger export
  chrome.runtime.onMessage.addListener((msg, _sender, sendResponse) => {
    if (msg?.type === "PING_WA") {
      const chat = getActiveChatInfo();
      sendResponse({ ok: true, chatTitle: chat?.title || null, isExporting });
      return;
    }
    if (msg?.type === "START_EXPORT") {
      if (hudPanel) {
        hudPanel.classList.add("open");
        const fab = document.getElementById("wa-export-fab");
        if (fab) fab.style.display = "none";
      }
      runExport(msg.options || {}, (status) => {
        if (statusBox) statusBox.textContent = status;
      });
      sendResponse({ ok: true });
    }
    if (msg?.type === "STOP_EXPORT") {
      stopRequested = true;
      sendResponse({ ok: true });
    }
  });
})();
