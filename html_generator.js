/**
 * HTML Generator — WhatsApp Export Pro
 * Apple Messages / macOS Minimalist Design
 * Self-contained HTML with embedded multimedia, bilingual PT->ES toggle, search, and lightbox.
 */

window.WAExportHTML = (() => {
  function escapeHtml(str) {
    return String(str || "")
      .replace(/&/g, "&amp;")
      .replace(/</g, "&lt;")
      .replace(/>/g, "&gt;")
      .replace(/"/g, "&quot;")
      .replace(/'/g, "&#39;");
  }

  function formatText(str) {
    const escaped = escapeHtml(str);
    const linked = escaped.replace(
      /(https?:\/\/[^\s<]+)/g,
      '<a href="$1" target="_blank" rel="noopener noreferrer">$1</a>'
    );
    return linked.replace(/\n/g, "<br>");
  }

  const SENDER_COLORS = [
    "#007AFF",
    "#34C759",
    "#AF52DE",
    "#FF9500",
    "#FF2D55",
    "#5856D6",
    "#00C7BE"
  ];

  function getSenderColor(name) {
    let hash = 0;
    for (let i = 0; i < (name || "").length; i++) {
      hash = (hash * 31 + name.charCodeAt(i)) | 0;
    }
    return SENDER_COLORS[Math.abs(hash) % SENDER_COLORS.length];
  }

  function renderMedia(mediaList) {
    if (!mediaList || mediaList.length === 0) return "";
    return mediaList
      .map((item) => {
        if (item.type === "image") {
          return `<div class="media-wrap"><img class="chat-img" src="${item.dataUrl}" alt="Imagen" loading="lazy" onclick="openLightbox(this.src)" /></div>`;
        }
        if (item.type === "sticker") {
          return `<div class="media-wrap sticker-wrap"><img class="chat-sticker" src="${item.dataUrl}" alt="Sticker" loading="lazy" /></div>`;
        }
        if (item.type === "video") {
          return `<div class="media-wrap"><video class="chat-video" controls playsinline preload="metadata" src="${item.dataUrl}"></video></div>`;
        }
        if (item.type === "video_note") {
          return `<div class="media-card">🎬 ${escapeHtml(item.note)}</div>`;
        }
        if (item.type === "audio") {
          return `<div class="media-wrap audio-wrap"><audio controls preload="metadata" src="${item.dataUrl}"></audio></div>`;
        }
        if (item.type === "audio_placeholder") {
          return `<div class="media-card">🎙️ Nota de voz · ${escapeHtml(item.duration)}</div>`;
        }
        if (item.type === "document") {
          return `<div class="media-card">📄 ${escapeHtml(item.label)}</div>`;
        }
        return "";
      })
      .join("");
  }

  function generate({ chatTitle, exportedAt, messages, theme = "light" }) {
    const initials = (chatTitle || "W")
      .split(/\s+/)
      .slice(0, 2)
      .map((w) => w[0]?.toUpperCase() || "")
      .join("") || "W";

    let mediaCount = 0;
    let translatedCount = 0;
    messages.forEach((m) => {
      mediaCount += m.media?.length || 0;
      if (m.translatedText) translatedCount++;
    });

    let lastDate = "";
    const rowsHtml = messages
      .map((m) => {
        let datePill = "";
        if (m.date && m.date !== lastDate) {
          lastDate = m.date;
          datePill = `<div class="date-sep"><span>${escapeHtml(m.date)}</span></div>`;
        }

        const dirClass = m.isOutgoing ? "out" : "in";
        const hasMedia = (m.media?.length || 0) > 0 ? "1" : "0";
        const senderColor = getSenderColor(m.sender);

        const senderHtml = !m.isOutgoing
          ? `<div class="sender-name" style="color:${senderColor}">${escapeHtml(m.sender)}</div>`
          : "";

        const quoteHtml = m.quote
          ? `<div class="quote-box">
               <div class="quote-author">${escapeHtml(m.quote.author)}</div>
               <div class="quote-text">${formatText(m.quote.text)}</div>
             </div>`
          : "";

        const mediaHtml = renderMedia(m.media);

        let textHtml = "";
        if (m.text) {
          if (m.translatedText) {
            textHtml = `
              <div class="msg-text lang-es">${formatText(m.translatedText)}</div>
              <div class="msg-orig lang-orig">
                <span class="lang-badge">${escapeHtml((m.detectedLang || "PT").toUpperCase())}</span>
                <span>${formatText(m.text)}</span>
              </div>
            `;
          } else {
            textHtml = `<div class="msg-text">${formatText(m.text)}</div>`;
          }
        }

        const searchBlob = escapeHtml(
          `${m.sender} ${m.text || ""} ${m.translatedText || ""}`.toLowerCase()
        );

        return `
          ${datePill}
          <div class="msg-row ${dirClass}" data-media="${hasMedia}" data-search="${searchBlob}">
            <div class="bubble-wrap ${dirClass}">
              ${senderHtml}
              <div class="bubble ${dirClass}">
                ${quoteHtml}
                ${mediaHtml}
                ${textHtml}
              </div>
              <div class="msg-meta">${escapeHtml(m.time || "")}</div>
            </div>
          </div>
        `;
      })
      .join("\n");

    const langControls =
      translatedCount > 0
        ? `<select id="langMode" class="ctrl-select" title="Idioma">
             <option value="bilingual" selected>Bilingüe</option>
             <option value="es">Español</option>
             <option value="orig">Original</option>
           </select>`
        : "";

    return `<!DOCTYPE html>
<html lang="es" data-theme="${escapeHtml(theme)}">
<head>
  <meta charset="UTF-8" />
  <meta name="viewport" content="width=device-width, initial-scale=1.0" />
  <title>${escapeHtml(chatTitle)} — Chat</title>
  <style>
    :root {
      --bg-app: #ffffff;
      --bg-header: rgba(255, 255, 255, 0.78);
      --bg-in: #e9e9eb;
      --text-in: #1d1d1f;
      --bg-out: #007aff;
      --text-out: #ffffff;
      --bg-quote-in: rgba(0, 0, 0, 0.05);
      --bg-quote-out: rgba(255, 255, 255, 0.16);
      --bg-input: rgba(118, 118, 128, 0.12);
      --text-main: #1d1d1f;
      --text-muted: #86868b;
      --accent: #007aff;
      --border: rgba(0, 0, 0, 0.08);
    }

    html[data-theme="dark"] {
      --bg-app: #000000;
      --bg-header: rgba(28, 28, 30, 0.78);
      --bg-in: #262629;
      --text-in: #f5f5f7;
      --bg-out: #0a84ff;
      --text-out: #ffffff;
      --bg-quote-in: rgba(255, 255, 255, 0.07);
      --bg-quote-out: rgba(255, 255, 255, 0.16);
      --bg-input: rgba(118, 118, 128, 0.24);
      --text-main: #f5f5f7;
      --text-muted: #8e8e93;
      --accent: #0a84ff;
      --border: rgba(255, 255, 255, 0.1);
    }

    * { box-sizing: border-box; }
    body {
      margin: 0;
      font-family: -apple-system, BlinkMacSystemFont, "SF Pro Text", "SF Pro Display", "Segoe UI", Roboto, sans-serif;
      background: var(--bg-app);
      color: var(--text-main);
      -webkit-font-smoothing: antialiased;
      min-height: 100vh;
      display: flex;
      flex-direction: column;
    }

    .topbar {
      position: sticky;
      top: 0;
      z-index: 50;
      background: var(--bg-header);
      backdrop-filter: blur(22px) saturate(180%);
      -webkit-backdrop-filter: blur(22px) saturate(180%);
      border-bottom: 1px solid var(--border);
      padding: 12px 24px;
      display: flex;
      flex-wrap: wrap;
      align-items: center;
      justify-content: space-between;
      gap: 12px;
    }

    .chat-id {
      display: flex;
      align-items: center;
      gap: 12px;
    }

    .avatar {
      width: 38px;
      height: 38px;
      border-radius: 50%;
      background: linear-gradient(145deg, #8e8e93, #636366);
      color: #fff;
      font-weight: 600;
      font-size: 14px;
      display: grid;
      place-items: center;
      flex-shrink: 0;
    }

    .chat-title {
      font-size: 15.5px;
      font-weight: 600;
      letter-spacing: -0.015em;
    }

    .chat-sub {
      font-size: 11.5px;
      color: var(--text-muted);
      margin-top: 1px;
    }

    .controls {
      display: flex;
      flex-wrap: wrap;
      align-items: center;
      gap: 8px;
    }

    .ctrl-input, .ctrl-select, .ctrl-btn {
      background: var(--bg-input);
      color: var(--text-main);
      border: none;
      border-radius: 999px;
      padding: 7px 13px;
      font-size: 12.5px;
      font-family: inherit;
      outline: none;
    }

    .ctrl-input { min-width: 190px; }
    .ctrl-input::placeholder { color: var(--text-muted); }
    .ctrl-btn { cursor: pointer; font-weight: 500; transition: opacity 0.15s ease; }
    .ctrl-btn:hover { opacity: 0.85; }
    .ctrl-btn.active {
      background: var(--accent);
      color: #fff;
    }

    .chat-container {
      width: 100%;
      max-width: 820px;
      margin: 0 auto;
      padding: 24px 18px 72px;
      display: flex;
      flex-direction: column;
      gap: 8px;
    }

    .date-sep {
      display: flex;
      justify-content: center;
      margin: 18px 0 8px;
    }

    .date-sep span {
      color: var(--text-muted);
      font-size: 11.5px;
      font-weight: 500;
      letter-spacing: 0.01em;
    }

    .msg-row {
      display: flex;
      width: 100%;
    }
    .msg-row.in { justify-content: flex-start; }
    .msg-row.out { justify-content: flex-end; }
    .msg-row.hidden { display: none; }

    .bubble-wrap {
      display: flex;
      flex-direction: column;
      max-width: min(74%, 560px);
    }
    .bubble-wrap.in { align-items: flex-start; }
    .bubble-wrap.out { align-items: flex-end; }

    .sender-name {
      font-size: 11px;
      font-weight: 600;
      margin: 0 0 3px 12px;
    }

    .bubble {
      padding: 9px 14px;
      border-radius: 18px;
      word-wrap: break-word;
      overflow-wrap: anywhere;
    }

    .bubble.in {
      background: var(--bg-in);
      color: var(--text-in);
      border-bottom-left-radius: 5px;
    }

    .bubble.out {
      background: var(--bg-out);
      color: var(--text-out);
      border-bottom-right-radius: 5px;
    }

    .quote-box {
      border-radius: 10px;
      padding: 6px 10px;
      margin-bottom: 6px;
      font-size: 12px;
      border-left: 2.5px solid currentColor;
    }
    .bubble.in .quote-box { background: var(--bg-quote-in); }
    .bubble.out .quote-box { background: var(--bg-quote-out); }
    .quote-author { font-weight: 600; margin-bottom: 2px; opacity: 0.9; }
    .quote-text {
      opacity: 0.75;
      display: -webkit-box;
      -webkit-line-clamp: 3;
      -webkit-box-orient: vertical;
      overflow: hidden;
    }

    .msg-text {
      font-size: 14.5px;
      line-height: 1.42;
      letter-spacing: -0.005em;
    }
    .bubble.in a { color: var(--accent); }
    .bubble.out a { color: #ffffff; text-decoration: underline; }

    .msg-orig {
      margin-top: 7px;
      padding-top: 6px;
      border-top: 1px solid rgba(128, 128, 128, 0.22);
      font-size: 12.5px;
      opacity: 0.78;
      line-height: 1.38;
      display: flex;
      gap: 6px;
      align-items: flex-start;
    }

    .lang-badge {
      background: rgba(128, 128, 128, 0.22);
      font-size: 9.5px;
      font-weight: 700;
      padding: 2px 5px;
      border-radius: 5px;
      flex-shrink: 0;
      margin-top: 1px;
    }

    body.mode-es .lang-orig { display: none; }
    body.mode-orig .lang-es { display: none; }
    body.mode-orig .lang-orig {
      margin-top: 0;
      padding-top: 0;
      border-top: none;
      font-size: 14.5px;
      opacity: 1;
    }

    .media-wrap { margin: 2px 0 4px; }
    .chat-img {
      max-width: 100%;
      max-height: 360px;
      border-radius: 12px;
      display: block;
      cursor: zoom-in;
    }
    .chat-sticker {
      width: 130px;
      height: auto;
      display: block;
    }
    .chat-video {
      max-width: 100%;
      max-height: 360px;
      border-radius: 12px;
      display: block;
    }
    .audio-wrap audio {
      width: 240px;
      max-width: 100%;
      height: 36px;
    }
    .media-card {
      background: rgba(128, 128, 128, 0.14);
      border-radius: 10px;
      padding: 7px 10px;
      font-size: 12.5px;
      margin: 2px 0 4px;
    }

    .msg-meta {
      font-size: 10.5px;
      color: var(--text-muted);
      margin: 3px 10px 0;
    }

    #lightbox {
      position: fixed;
      inset: 0;
      background: rgba(0, 0, 0, 0.85);
      backdrop-filter: blur(12px);
      -webkit-backdrop-filter: blur(12px);
      display: none;
      align-items: center;
      justify-content: center;
      z-index: 999;
      padding: 24px;
      cursor: zoom-out;
    }
    #lightbox.open { display: flex; }
    #lightbox img {
      max-width: 94vw;
      max-height: 92vh;
      border-radius: 14px;
      box-shadow: 0 20px 60px rgba(0, 0, 0, 0.5);
    }

    @media (max-width: 640px) {
      .bubble-wrap { max-width: 86%; }
      .ctrl-input { min-width: 140px; flex: 1; }
    }
  </style>
</head>
<body>
  <header class="topbar">
    <div class="chat-id">
      <div class="avatar">${escapeHtml(initials)}</div>
      <div>
        <div class="chat-title">${escapeHtml(chatTitle)}</div>
        <div class="chat-sub">${messages.length} mensajes · ${mediaCount} multimedia${translatedCount ? ` · ${translatedCount} traducidos` : ""} · ${escapeHtml(exportedAt)}</div>
      </div>
    </div>

    <div class="controls">
      <input id="searchBox" class="ctrl-input" type="search" placeholder="Buscar" />
      <button id="mediaFilterBtn" class="ctrl-btn" type="button">Multimedia</button>
      ${langControls}
      <button id="themeBtn" class="ctrl-btn" type="button">Tema</button>
    </div>
  </header>

  <main class="chat-container" id="chatContainer">
    ${rowsHtml}
  </main>

  <div id="lightbox" onclick="this.classList.remove('open')">
    <img id="lightboxImg" src="" alt="Vista ampliada" />
  </div>

  <script>
    const searchBox = document.getElementById("searchBox");
    const mediaFilterBtn = document.getElementById("mediaFilterBtn");
    const themeBtn = document.getElementById("themeBtn");
    const langMode = document.getElementById("langMode");
    const rows = Array.from(document.querySelectorAll(".msg-row"));
    let onlyMedia = false;

    function applyFilters() {
      const q = (searchBox.value || "").trim().toLowerCase();
      rows.forEach((row) => {
        const matchText = !q || (row.dataset.search || "").includes(q);
        const matchMedia = !onlyMedia || row.dataset.media === "1";
        row.classList.toggle("hidden", !(matchText && matchMedia));
      });
    }

    searchBox.addEventListener("input", applyFilters);
    mediaFilterBtn.addEventListener("click", () => {
      onlyMedia = !onlyMedia;
      mediaFilterBtn.classList.toggle("active", onlyMedia);
      applyFilters();
    });

    themeBtn.addEventListener("click", () => {
      const html = document.documentElement;
      html.setAttribute("data-theme", html.getAttribute("data-theme") === "dark" ? "light" : "dark");
    });

    if (langMode) {
      langMode.addEventListener("change", () => {
        document.body.classList.remove("mode-es", "mode-orig");
        if (langMode.value === "es") document.body.classList.add("mode-es");
        if (langMode.value === "orig") document.body.classList.add("mode-orig");
      });
    }

    function openLightbox(src) {
      document.getElementById("lightboxImg").src = src;
      document.getElementById("lightbox").classList.add("open");
    }
  </script>
</body>
</html>`;
  }

  return { generate };
})();
