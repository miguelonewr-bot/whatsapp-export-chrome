/**
 * HTML Generator — WhatsApp Export Pro
 * Produces a self-contained, responsive, WhatsApp-style HTML file
 * with embedded multimedia, bilingual PT->ES toggle, search, and lightbox.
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
    // Linkify URLs
    const linked = escaped.replace(
      /(https?:\/\/[^\s<]+)/g,
      '<a href="$1" target="_blank" rel="noopener noreferrer">$1</a>'
    );
    return linked.replace(/\n/g, "<br>");
  }

  const SENDER_COLORS = [
    "#53bdeb",
    "#06cf9c",
    "#e542a3",
    "#ff9a3c",
    "#a78bfa",
    "#f87171",
    "#34d399",
    "#fbbf24"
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
          return `<div class="media-card">🎙️ Nota de voz (${escapeHtml(item.duration)}) <span class="muted-hint">· Reproduce el audio en WhatsApp antes de exportar para incrustarlo</span></div>`;
        }
        if (item.type === "document") {
          return `<div class="media-card">📄 ${escapeHtml(item.label)}</div>`;
        }
        return "";
      })
      .join("");
  }

  function generate({ chatTitle, exportedAt, messages, theme = "dark" }) {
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
            <div class="bubble ${dirClass}">
              ${senderHtml}
              ${quoteHtml}
              ${mediaHtml}
              ${textHtml}
              <div class="msg-meta">
                <span>${escapeHtml(m.time || "")}</span>
                ${m.isOutgoing ? '<span class="ticks">✓✓</span>' : ""}
              </div>
            </div>
          </div>
        `;
      })
      .join("\n");

    const langControls =
      translatedCount > 0
        ? `<select id="langMode" class="ctrl-select" title="Modo de idioma">
             <option value="bilingual" selected>🌐 Bilingüe (ES + Original)</option>
             <option value="es">🇪🇸 Solo Español</option>
             <option value="orig">🇧🇷 Solo Original</option>
           </select>`
        : "";

    return `<!DOCTYPE html>
<html lang="es" data-theme="${escapeHtml(theme)}">
<head>
  <meta charset="UTF-8" />
  <meta name="viewport" content="width=device-width, initial-scale=1.0" />
  <title>WhatsApp — ${escapeHtml(chatTitle)}</title>
  <style>
    :root {
      --bg-app: #0b141a;
      --bg-header: #202c33;
      --bg-in: #202c33;
      --bg-out: #005c4b;
      --bg-quote: rgba(0, 0, 0, 0.22);
      --bg-pill: #182229;
      --bg-input: #2a3942;
      --text-main: #e9edef;
      --text-muted: #8696a0;
      --accent: #00a884;
      --border: #2a3942;
      --link: #53bdeb;
    }

    html[data-theme="light"] {
      --bg-app: #efeae2;
      --bg-header: #f0f2f5;
      --bg-in: #ffffff;
      --bg-out: #d9fdd3;
      --bg-quote: rgba(0, 0, 0, 0.06);
      --bg-pill: #ffffff;
      --bg-input: #ffffff;
      --text-main: #111b21;
      --text-muted: #667781;
      --accent: #008069;
      --border: #d1d7db;
      --link: #027eb5;
    }

    * { box-sizing: border-box; }
    body {
      margin: 0;
      font-family: -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, Helvetica, Arial, sans-serif;
      background: var(--bg-app);
      color: var(--text-main);
      min-height: 100vh;
      display: flex;
      flex-direction: column;
    }

    .topbar {
      position: sticky;
      top: 0;
      z-index: 50;
      background: var(--bg-header);
      border-bottom: 1px solid var(--border);
      padding: 12px 20px;
      display: flex;
      flex-wrap: wrap;
      align-items: center;
      justify-content: space-between;
      gap: 12px;
      box-shadow: 0 2px 10px rgba(0, 0, 0, 0.18);
    }

    .chat-id {
      display: flex;
      align-items: center;
      gap: 12px;
    }

    .avatar {
      width: 42px;
      height: 42px;
      border-radius: 50%;
      background: linear-gradient(135deg, #00a884, #008069);
      color: #fff;
      font-weight: 700;
      font-size: 16px;
      display: grid;
      place-items: center;
      flex-shrink: 0;
    }

    .chat-title {
      font-size: 16px;
      font-weight: 700;
    }

    .chat-sub {
      font-size: 12px;
      color: var(--text-muted);
      margin-top: 2px;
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
      border: 1px solid var(--border);
      border-radius: 8px;
      padding: 7px 10px;
      font-size: 13px;
      outline: none;
    }

    .ctrl-input { min-width: 200px; }
    .ctrl-btn { cursor: pointer; font-weight: 600; }
    .ctrl-btn.active {
      background: var(--accent);
      color: #fff;
      border-color: var(--accent);
    }

    .chat-container {
      width: 100%;
      max-width: 960px;
      margin: 0 auto;
      padding: 20px 16px 60px;
      display: flex;
      flex-direction: column;
      gap: 6px;
    }

    .date-sep {
      display: flex;
      justify-content: center;
      margin: 14px 0 8px;
    }

    .date-sep span {
      background: var(--bg-pill);
      color: var(--text-muted);
      font-size: 12px;
      font-weight: 600;
      padding: 5px 12px;
      border-radius: 8px;
      box-shadow: 0 1px 3px rgba(0, 0, 0, 0.15);
    }

    .msg-row {
      display: flex;
      width: 100%;
    }
    .msg-row.in { justify-content: flex-start; }
    .msg-row.out { justify-content: flex-end; }
    .msg-row.hidden { display: none; }

    .bubble {
      max-width: min(76%, 640px);
      padding: 8px 11px 6px;
      border-radius: 10px;
      position: relative;
      box-shadow: 0 1px 2px rgba(0, 0, 0, 0.18);
      word-wrap: break-word;
      overflow-wrap: anywhere;
    }

    .bubble.in {
      background: var(--bg-in);
      border-top-left-radius: 2px;
    }
    .bubble.out {
      background: var(--bg-out);
      border-top-right-radius: 2px;
    }

    .sender-name {
      font-size: 12.5px;
      font-weight: 700;
      margin-bottom: 3px;
    }

    .quote-box {
      background: var(--bg-quote);
      border-left: 3px solid var(--accent);
      border-radius: 6px;
      padding: 5px 8px;
      margin-bottom: 6px;
      font-size: 12.5px;
    }
    .quote-author {
      font-weight: 700;
      color: var(--accent);
      margin-bottom: 2px;
    }
    .quote-text {
      color: var(--text-muted);
      display: -webkit-box;
      -webkit-line-clamp: 3;
      -webkit-box-orient: vertical;
      overflow: hidden;
    }

    .msg-text {
      font-size: 14.5px;
      line-height: 1.45;
    }
    .msg-text a { color: var(--link); }

    .msg-orig {
      margin-top: 6px;
      padding-top: 5px;
      border-top: 1px dashed rgba(134, 150, 160, 0.35);
      font-size: 12.5px;
      color: var(--text-muted);
      line-height: 1.38;
      display: flex;
      gap: 6px;
      align-items: flex-start;
    }

    .lang-badge {
      background: rgba(0, 168, 132, 0.18);
      color: var(--accent);
      font-size: 10px;
      font-weight: 700;
      padding: 1px 5px;
      border-radius: 4px;
      flex-shrink: 0;
      margin-top: 2px;
    }

    /* Language display modes */
    body.mode-es .lang-orig { display: none; }
    body.mode-orig .lang-es { display: none; }
    body.mode-orig .lang-orig {
      margin-top: 0;
      padding-top: 0;
      border-top: none;
      font-size: 14.5px;
      color: var(--text-main);
    }

    .media-wrap {
      margin: 4px 0 6px;
    }
    .chat-img {
      max-width: 100%;
      max-height: 360px;
      border-radius: 8px;
      display: block;
      cursor: zoom-in;
    }
    .chat-sticker {
      width: 140px;
      height: auto;
      display: block;
    }
    .chat-video {
      max-width: 100%;
      max-height: 360px;
      border-radius: 8px;
      display: block;
    }
    .audio-wrap audio {
      width: 260px;
      max-width: 100%;
      height: 38px;
    }
    .media-card {
      background: var(--bg-quote);
      border-radius: 8px;
      padding: 8px 10px;
      font-size: 13px;
      margin: 4px 0 6px;
    }
    .muted-hint {
      color: var(--text-muted);
      font-size: 11.5px;
    }

    .msg-meta {
      display: flex;
      justify-content: flex-end;
      align-items: center;
      gap: 4px;
      font-size: 11px;
      color: var(--text-muted);
      margin-top: 4px;
    }
    .ticks { color: #53bdeb; font-weight: 700; }

    /* Lightbox */
    #lightbox {
      position: fixed;
      inset: 0;
      background: rgba(0, 0, 0, 0.88);
      display: none;
      align-items: center;
      justify-content: center;
      z-index: 999;
      padding: 20px;
      cursor: zoom-out;
    }
    #lightbox.open { display: flex; }
    #lightbox img {
      max-width: 95vw;
      max-height: 92vh;
      border-radius: 8px;
      box-shadow: 0 10px 40px rgba(0, 0, 0, 0.6);
    }

    @media (max-width: 640px) {
      .bubble { max-width: 88%; }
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
        <div class="chat-sub">${messages.length} mensajes · ${mediaCount} multimedia · ${translatedCount} traducidos · Exportado el ${escapeHtml(exportedAt)}</div>
      </div>
    </div>

    <div class="controls">
      <input id="searchBox" class="ctrl-input" type="search" placeholder="🔍 Buscar en el chat..." />
      <button id="mediaFilterBtn" class="ctrl-btn" type="button">🖼️ Solo multimedia</button>
      ${langControls}
      <button id="themeBtn" class="ctrl-btn" type="button">🌓 Tema</button>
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
