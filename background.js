/**
 * Background Service Worker — WhatsApp Export Pro
 * Handles batch translation (Portuguese / auto -> Spanish) with caching.
 */

const translationCache = new Map();

/**
 * Translate a single text using Google Translate public endpoint.
 * Returns { translated, detectedLang }.
 */
async function translateOne(text) {
  const clean = (text || "").trim();
  if (!clean) {
    return { translated: "", detectedLang: "" };
  }

  if (translationCache.has(clean)) {
    return translationCache.get(clean);
  }

  const url =
    "https://translate.googleapis.com/translate_a/single?client=gtx&sl=auto&tl=es&dt=t&q=" +
    encodeURIComponent(clean);

  try {
    const res = await fetch(url);
    if (!res.ok) {
      throw new Error(`HTTP ${res.status}`);
    }
    const data = await res.json();
    const segments = Array.isArray(data?.[0]) ? data[0] : [];
    const translated = segments.map((seg) => seg?.[0] || "").join("");
    const detectedLang = typeof data?.[2] === "string" ? data[2].toLowerCase() : "";

    const result = { translated: translated || clean, detectedLang };
    if (translationCache.size > 5000) {
      translationCache.clear();
    }
    translationCache.set(clean, result);
    return result;
  } catch (err) {
    return { translated: "", detectedLang: "", error: err.message };
  }
}

/**
 * Translate an array of texts with bounded concurrency.
 */
async function translateBatch(texts, mode = "auto_pt") {
  const results = new Array(texts.length);
  const CONCURRENCY = 15;

  for (let i = 0; i < texts.length; i += CONCURRENCY) {
    const slice = texts.slice(i, i + CONCURRENCY);
    const batchOut = await Promise.all(
      slice.map(async (orig) => {
        const trimmed = (orig || "").trim();
        // Skip messages with no letters (only emojis, numbers, punctuation, or pure URLs)
        if (!trimmed || !/\p{L}/u.test(trimmed) || /^https?:\/\/\S+$/i.test(trimmed)) {
          return { translated: "", detectedLang: "", show: false };
        }
        const { translated, detectedLang, error } = await translateOne(orig);
        if (error || !translated) {
          return { translated: "", detectedLang: "", show: false };
        }
        const sameText =
          translated.trim().toLowerCase() === trimmed.toLowerCase();

        let show = false;
        if (mode === "all_to_es") {
          show = !sameText && detectedLang !== "es";
        } else if (mode === "force_pt") {
          show = !sameText;
        } else {
          // auto_pt: show if detected as Portuguese (or Portuguese-like) and different
          show = !sameText && detectedLang === "pt";
        }

        return { translated, detectedLang, show };
      })
    );

    for (let j = 0; j < batchOut.length; j++) {
      results[i + j] = batchOut[j];
    }

    if (i + CONCURRENCY < texts.length) {
      await new Promise((r) => setTimeout(r, 15));
    }
  }

  return results;
}

const VERSION_CHECK_URL =
  "https://raw.githubusercontent.com/miguelonewr-bot/whatsapp-export-chrome/main/version.json";

function compareSemver(a, b) {
  const pa = String(a || "0").split(".").map((n) => parseInt(n, 10) || 0);
  const pb = String(b || "0").split(".").map((n) => parseInt(n, 10) || 0);
  for (let i = 0; i < Math.max(pa.length, pb.length); i++) {
    const diff = (pa[i] || 0) - (pb[i] || 0);
    if (diff !== 0) return diff;
  }
  return 0;
}

async function checkForUpdate() {
  const currentVersion = chrome.runtime.getManifest().version;
  try {
    const res = await fetch(`${VERSION_CHECK_URL}?t=${Date.now()}`, { cache: "no-store" });
    if (!res.ok) throw new Error(`HTTP ${res.status}`);
    const remote = await res.json();
    const hasUpdate = compareSemver(remote.version, currentVersion) > 0;
    return {
      ok: true,
      currentVersion,
      latestVersion: remote.version || currentVersion,
      hasUpdate,
      notes: remote.notes || "",
      downloadUrl: remote.downloadUrl || "",
      repoUrl: remote.repoUrl || ""
    };
  } catch (err) {
    return { ok: false, currentVersion, error: err.message };
  }
}

chrome.runtime.onMessage.addListener((msg, _sender, sendResponse) => {
  if (msg?.type === "CHECK_UPDATE") {
    checkForUpdate().then(sendResponse);
    return true;
  }

  if (msg?.type === "TRANSLATE_BATCH") {
    translateBatch(msg.texts || [], msg.mode || "auto_pt")
      .then((results) => sendResponse({ ok: true, results }))
      .catch((err) => sendResponse({ ok: false, error: err.message }));
    return true; // keep channel open for async response
  }

  if (msg?.type === "DOWNLOAD_DATA_URL") {
    chrome.downloads.download(
      {
        url: msg.url,
        filename: msg.filename || "whatsapp-chat.html",
        saveAs: true
      },
      (downloadId) => {
        if (chrome.runtime.lastError) {
          sendResponse({ ok: false, error: chrome.runtime.lastError.message });
        } else {
          sendResponse({ ok: true, downloadId });
        }
      }
    );
    return true;
  }
});
