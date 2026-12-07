export function setup(ctx) {
  if (typeof window.__spindleLumiTalkCleanup === "function") {
    try {
      window.__spindleLumiTalkCleanup();
    } catch (_) {}
  }

  const READ_COUNT_PREFIX = "spindle_lumitalk_read_v1_";
  let queuedMessages = [];
  let activeRoomKey = "";
  let lastReadCount = 0;
  let cachedCharAvatarUrl = "";
  let cachedCharName = "";

  function detectCharacterName() {
    try {
      const blacklisted = /^(자료|메뉴|설정|채팅|목록|검색|프로필|추론|프리셋|연결|탐색기|배경화면|정규식|분기|테마|확장|횟수|weaver|loom|lumiverse|openrouter|gemini|claude|gpt|gemma)$/i;
      const isInvalid = (str) => {
        if (!str || str.length < 2 || str.length > 20) return true;
        if (blacklisted.test(str)) return true;
        if (/^[\d\s.,:/"'=\-+#@!?()[\]{}]+$/.test(str)) return true;
        return false;
      };

      const topTexts = Array.from(document.querySelectorAll("header *, nav *, div, span, h1, h2, h3, p")).filter((el) => {
        if (el.children.length > 0) return false;
        if (el.closest("article, [data-message-id], [class*='message' i], #spindle-lumitalk-overlay, textarea")) return false;
        const r = el.getBoundingClientRect();
        return r.width > 0 && r.height > 0 && r.top >= 2 && r.top <= 56 && r.left >= 32 && r.left <= window.innerWidth * 0.65;
      });

      for (const el of topTexts) {
        const txt = (el.textContent || "").trim();
        if (isInvalid(txt)) continue;
        const parentTxt = (el.parentElement?.parentElement?.innerText || "").trim();
        if (parentTxt.includes("·") || /gemini|claude|gpt|argon|flash|carbon|gemma/i.test(parentTxt)) {
          return txt;
        }
      }
      if (document.title) {
        const t = document.title.split(/[-|·]/)[0].trim();
        if (!isInvalid(t)) return t;
      }
      for (const el of topTexts) {
        const txt = (el.textContent || "").trim();
        if (!isInvalid(txt) && /[가-힣a-zA-Z]/.test(txt)) return txt;
      }
    } catch (_) {}
    return "상대방";
  }

  function getRoomKey() {
    const pathPart = `${window.location.pathname || ""}${window.location.search || ""}${window.location.hash || ""}`.trim();
    const charName = detectCharacterName();
    return READ_COUNT_PREFIX + encodeURIComponent(`${pathPart}::${charName}`);
  }

  function loadSavedReadCount(roomKey) {
    try {
      const n = parseInt(localStorage.getItem(roomKey) || "0", 10);
      return Number.isNaN(n) ? 0 : Math.max(0, n);
    } catch (_) {
      return 0;
    }
  }

  function saveReadCount(roomKey, count) {
    if (!roomKey) return;
    try {
      localStorage.setItem(roomKey, String(Math.max(0, count)));
    } catch (_) {}
  }

  function syncRoomState() {
    const key = getRoomKey();
    if (key !== activeRoomKey) {
      activeRoomKey = key;
      queuedMessages = [];
      lastReadCount = loadSavedReadCount(activeRoomKey);
    }
  }

  function format24ToKorean(hh, mm) {
    const h = parseInt(hh, 10);
    if (Number.isNaN(h)) return `${hh}:${mm}`;
    const ampm = h < 12 ? "오전" : "오후";
    const hour12 = h % 12 === 0 ? 12 : h % 12;
    return `${ampm} ${hour12}:${mm}`;
  }

  function extractStoryTimeFromText(text) {
    if (!text) return "";
    const ampmMatch = text.match(/(?:⏰\s*)?시간\s*[:：]\s*(오전|오후)\s*(\d{1,2})\s*[:：]\s*(\d{2})/);
    if (ampmMatch) {
      return `${ampmMatch[1]} ${parseInt(ampmMatch[2], 10)}:${ampmMatch[3]}`;
    }
    const h24Match = text.match(/(?:⏰\s*)?시간\s*[:：]\s*(\d{1,2})\s*[:：]\s*(\d{2})/);
    if (h24Match) {
      return format24ToKorean(h24Match[1], h24Match[2]);
    }
    return "";
  }

  function extractStoryDateFromText(text) {
    if (!text) return "";
    const krDateMatch = text.match(/(?:📅\s*)?날짜\s*[:：]\s*(\d{4}년\s*\d{1,2}월\s*\d{1,2}일(?:\s*[월화수목금토일]요일)?)/);
    if (krDateMatch) return krDateMatch[1].trim();
    const isoDateMatch = text.match(/(?:📅\s*)?날짜\s*[:：]\s*(\d{4}[-/.]\d{1,2}[-/.]\d{1,2})/);
    if (isoDateMatch) return isoDateMatch[1].trim();
    return "";
  }

  function scanAvatarFromDom() {
    try {
      const headerImgs = Array.from(document.querySelectorAll("header img, nav img, div img")).filter((img) => {
        if (img.closest("#spindle-lumitalk-overlay, .slt-inline-card, textarea")) return false;
        const src = img.currentSrc || img.src || "";
        if (!src || src.startsWith("data:image/svg")) return false;
        const r = img.getBoundingClientRect();
        return r.width >= 20 && r.width <= 52 && r.height >= 20 && r.height <= 52 && r.top >= 2 && r.top <= 62 && r.left <= window.innerWidth * 0.55;
      });
      if (headerImgs.length > 0) return headerImgs[0].currentSrc || headerImgs[0].src;

      const msgBlocks = Array.from(document.querySelectorAll("article, [data-message-id], [class*='message' i]")).filter((el) => {
        if (el.closest("#spindle-lumitalk-overlay, textarea")) return false;
        const isUser =
          el.getAttribute("is_user") === "true" ||
          el.classList.contains("user") ||
          el.dataset?.role === "user";
        return !isUser;
      });

      for (let i = msgBlocks.length - 1; i >= 0; i--) {
        const imgs = Array.from(msgBlocks[i].querySelectorAll("img")).filter((img) => {
          if (img.closest(".slt-inline-card, textarea")) return false;
          const src = img.currentSrc || img.src || "";
          if (!src || src.startsWith("data:image/svg")) return false;
          const r = img.getBoundingClientRect();
          return r.width >= 24 && r.width <= 68 && r.height >= 24 && r.height <= 68 && Math.abs(r.width - r.height) <= 10;
        });
        if (imgs.length > 0) return imgs[0].currentSrc || imgs[0].src;
      }
    } catch (_) {}
    return "";
  }

  async function resolveCharacterAvatar() {
    const currentName = detectCharacterName();
    if (currentName !== cachedCharName) {
      cachedCharName = currentName;
      cachedCharAvatarUrl = "";
    }

    const domUrl = scanAvatarFromDom();
    if (domUrl) {
      cachedCharAvatarUrl = domUrl;
      applyAvatarToRenderedCards(domUrl);
    }

    try {
      let activeChat = null;
      if (typeof ctx?.getActiveChat === "function") {
        activeChat = await ctx.getActiveChat().catch(() => null);
      }
      const charId = activeChat?.characterId || activeChat?.character_id;
      if (charId && typeof ctx?.characters?.get === "function") {
        const charObj = await ctx.characters.get(charId).catch(() => null);
        if (charObj) {
          const directUrl = charObj.avatarUrl || charObj.avatar_url || charObj.avatar;
          if (typeof directUrl === "string" && (directUrl.startsWith("http") || directUrl.startsWith("/") || directUrl.startsWith("data:"))) {
            cachedCharAvatarUrl = directUrl;
            applyAvatarToRenderedCards(directUrl);
            return directUrl;
          }
          const imgId = charObj.image_id || charObj.avatarImageId || charObj.avatar_image_id;
          if (imgId && typeof ctx?.images?.get === "function") {
            const imgObj = await ctx.images.get(imgId, { specificity: "thumb" }).catch(() => null);
            if (imgObj?.url) {
              cachedCharAvatarUrl = imgObj.url;
              applyAvatarToRenderedCards(imgObj.url);
              return imgObj.url;
            }
          }
        }
      }
    } catch (_) {}

    return cachedCharAvatarUrl;
  }

  function applyAvatarToRenderedCards(url) {
    if (!url) return;
    document.querySelectorAll(".slt-inline-avatar, .slt-msg-avatar").forEach((box) => {
      if (box.dataset.avatarApplied === url) return;
      box.dataset.avatarApplied = url;
      box.innerHTML = `<img src="${escapeHtml(url)}" alt="프로필" />`;
    });
  }

  function renderAvatarHtml(sender, avatarClass) {
    const isMainChar =
      sender !== "나" &&
      (!cachedCharName ||
        cachedCharName === "상대방" ||
        sender.includes(cachedCharName) ||
        cachedCharName.includes(sender));
    if (isMainChar && cachedCharAvatarUrl) {
      return `<div class="${avatarClass}" data-avatar-applied="${escapeHtml(cachedCharAvatarUrl)}"><img src="${escapeHtml(cachedCharAvatarUrl)}" alt="${escapeHtml(sender)}" /></div>`;
    }
    return `<div class="${avatarClass}">${escapeHtml(sender.charAt(0))}</div>`;
  }

  function injectStyles() {
    if (document.getElementById("spindle-lumitalk-style")) return;
    const style = document.createElement("style");
    style.id = "spindle-lumitalk-style";
    style.textContent = `
      #spindle-lumitalk-btn {
        position: relative;
        background: transparent;
        border: 1px solid transparent;
        border-radius: 8px;
        width: 32px;
        height: 32px;
        padding: 0;
        margin-right: 4px;
        display: inline-flex;
        align-items: center;
        justify-content: center;
        vertical-align: middle;
        cursor: pointer;
        flex-shrink: 0;
        touch-action: manipulation;
        transition: background 0.15s;
      }
      #spindle-lumitalk-btn:hover {
        background: rgba(254, 229, 0, 0.16);
      }
      #spindle-lumitalk-badge {
        position: absolute;
        top: 1px;
        right: 1px;
        min-width: 14px;
        height: 14px;
        padding: 0 3px;
        border-radius: 99px;
        background: #ff4d4f;
        color: #fff;
        font-size: 9.5px;
        font-weight: 800;
        line-height: 14px;
        text-align: center;
        display: none;
        pointer-events: none;
      }

      /* 지문 내 인라인 카드 (날짜 배지 없이 깔끔하게 표시) */
      .slt-inline-card {
        margin: 12px 0;
        padding: 12px 13px;
        border-radius: 16px;
        background: #bacee0;
        box-shadow: 0 4px 16px rgba(0, 0, 0, 0.32);
        font-family: -apple-system, BlinkMacSystemFont, "Apple SD Gothic Neo", "Malgun Gothic", sans-serif;
        cursor: pointer;
        transition: transform 0.12s;
      }
      .slt-inline-card:active {
        transform: scale(0.99);
      }
      .slt-inline-group {
        display: flex;
        align-items: flex-start;
        gap: 8px;
      }
      .slt-inline-group.is-me {
        justify-content: flex-end;
      }
      .slt-inline-avatar {
        width: 36px;
        height: 36px;
        border-radius: 14px;
        background: #ffffff;
        color: #191919;
        font-weight: 800;
        font-size: 14px;
        display: flex;
        align-items: center;
        justify-content: center;
        flex-shrink: 0;
        overflow: hidden;
        box-shadow: 0 1px 2px rgba(0,0,0,0.12);
      }
      .slt-inline-avatar img {
        width: 100%;
        height: 100%;
        object-fit: cover;
        display: block;
      }
      .slt-inline-col {
        display: flex;
        flex-direction: column;
        gap: 5px;
        max-width: 82%;
      }
      .slt-inline-name {
        font-size: 11.5px;
        font-weight: 600;
        color: rgba(0, 0, 0, 0.72);
        margin-bottom: -1px;
      }
      .slt-inline-row {
        display: flex;
        align-items: flex-end;
        gap: 5px;
      }
      .slt-inline-group.is-me .slt-inline-row {
        flex-direction: row-reverse;
      }
      .slt-inline-bubble {
        padding: 8px 12px;
        border-radius: 14px;
        background: #ffffff;
        color: #191919;
        font-size: 13.5px;
        line-height: 1.42;
        word-break: break-word;
        box-shadow: 0 1px 1px rgba(0, 0, 0, 0.06);
      }
      .slt-inline-group.is-me .slt-inline-bubble {
        background: #fee500;
      }
      .slt-inline-time {
        font-size: 10px;
        color: rgba(0, 0, 0, 0.55);
        white-space: nowrap;
        flex-shrink: 0;
      }

      /* 카톡 팝업 창 */
      #spindle-lumitalk-overlay {
        position: fixed !important;
        inset: 0 !important;
        z-index: 2147483646 !important;
        background: rgba(0, 0, 0, 0.65) !important;
        backdrop-filter: blur(4px) !important;
        display: none;
        align-items: center;
        justify-content: center;
        padding: 12px;
        box-sizing: border-box;
      }
      #spindle-lumitalk-modal {
        width: 100%;
        max-width: 390px;
        height: 84vh;
        max-height: 700px;
        border-radius: 22px;
        background: #bacee0;
        display: flex;
        flex-direction: column;
        overflow: hidden;
        box-shadow: 0 22px 54px rgba(0, 0, 0, 0.75);
        font-family: -apple-system, BlinkMacSystemFont, "Apple SD Gothic Neo", "Malgun Gothic", sans-serif;
      }

      .slt-kakao-header {
        display: flex;
        align-items: center;
        justify-content: space-between;
        padding: 12px 14px;
        background: #bacee0;
        color: #191919;
        flex-shrink: 0;
      }
      .slt-kh-left {
        display: flex;
        align-items: center;
        gap: 10px;
        min-width: 0;
      }
      .slt-kh-back {
        border: none;
        background: transparent;
        color: #191919;
        padding: 4px;
        cursor: pointer;
        display: flex;
        align-items: center;
        justify-content: center;
      }
      .slt-kh-title {
        font-size: 16px;
        font-weight: 700;
        color: #191919;
        white-space: nowrap;
        overflow: hidden;
        text-overflow: ellipsis;
      }
      .slt-kh-right {
        display: flex;
        align-items: center;
        gap: 12px;
        color: #191919;
        opacity: 0.85;
      }

      .slt-modal-body {
        flex: 1;
        overflow-y: auto;
        overscroll-behavior: contain;
        -webkit-overflow-scrolling: touch;
        padding: 6px 12px 14px 12px;
        display: flex;
        flex-direction: column;
        gap: 10px;
      }
      .slt-date-divider {
        align-self: center;
        margin: 4px 0;
        padding: 4px 12px;
        border-radius: 999px;
        background: rgba(0, 0, 0, 0.16);
        color: #ffffff;
        font-size: 11px;
        font-weight: 600;
      }
      .slt-empty-notice {
        margin: auto;
        text-align: center;
        color: rgba(0, 0, 0, 0.68);
        font-size: 12.5px;
        line-height: 1.55;
        background: rgba(255, 255, 255, 0.45);
        padding: 15px 18px;
        border-radius: 14px;
      }

      .slt-msg-group {
        display: flex;
        align-items: flex-start;
        gap: 8px;
      }
      .slt-msg-group.is-me {
        justify-content: flex-end;
      }
      .slt-msg-avatar {
        width: 36px;
        height: 36px;
        border-radius: 14px;
        background: #ffffff;
        color: #191919;
        font-weight: 800;
        font-size: 14px;
        display: flex;
        align-items: center;
        justify-content: center;
        flex-shrink: 0;
        overflow: hidden;
        box-shadow: 0 1px 2px rgba(0,0,0,0.08);
      }
      .slt-msg-avatar img {
        width: 100%;
        height: 100%;
        object-fit: cover;
        display: block;
      }
      .slt-msg-col {
        display: flex;
        flex-direction: column;
        gap: 5px;
        max-width: 78%;
      }
      .slt-msg-sender {
        font-size: 12px;
        font-weight: 500;
        color: rgba(0, 0, 0, 0.72);
        margin-bottom: -1px;
      }
      .slt-msg-bubble-row {
        display: flex;
        align-items: flex-end;
        gap: 5px;
      }
      .slt-msg-group.is-me .slt-msg-bubble-row {
        flex-direction: row-reverse;
      }
      .slt-msg-bubble {
        padding: 8px 12px;
        border-radius: 14px;
        background: #ffffff;
        color: #191919;
        font-size: 13.5px;
        line-height: 1.42;
        word-break: break-word;
        box-shadow: 0 1px 1px rgba(0, 0, 0, 0.05);
      }
      .slt-msg-group.is-me .slt-msg-bubble {
        background: #fee500;
      }
      .slt-msg-group.is-queued .slt-msg-bubble {
        opacity: 0.9;
        border: 1.5px dashed rgba(0, 0, 0, 0.35);
      }
      .slt-msg-time {
        font-size: 10px;
        color: rgba(0, 0, 0, 0.55);
        white-space: nowrap;
        flex-shrink: 0;
        margin-bottom: 1px;
      }
      .slt-del-queue {
        border: none;
        background: rgba(0, 0, 0, 0.16);
        color: #191919;
        border-radius: 50%;
        width: 17px;
        height: 17px;
        font-size: 10px;
        line-height: 17px;
        text-align: center;
        cursor: pointer;
        padding: 0;
        flex-shrink: 0;
      }

      .slt-modal-footer {
        background: #ffffff;
        padding: 7px 10px 10px 10px;
        display: flex;
        flex-direction: column;
        gap: 6px;
        flex-shrink: 0;
      }
      .slt-queue-bar {
        display: none;
        align-items: center;
        justify-content: space-between;
        background: #fff9db;
        border: 1px solid #fcc419;
        border-radius: 10px;
        padding: 6px 10px;
        font-size: 12px;
        font-weight: 600;
        color: #191919;
      }
      .slt-send-batch-btn {
        border: none;
        background: #fee500;
        color: #191919;
        font-weight: 800;
        font-size: 12px;
        padding: 5px 11px;
        border-radius: 7px;
        cursor: pointer;
      }
      .slt-kakao-input-bar {
        display: flex;
        align-items: center;
        gap: 8px;
      }
      .slt-plus-btn {
        width: 30px;
        height: 30px;
        border-radius: 50%;
        border: none;
        background: #f1f3f5;
        color: #495057;
        font-size: 20px;
        line-height: 1;
        display: flex;
        align-items: center;
        justify-content: center;
        flex-shrink: 0;
        cursor: default;
      }
      .slt-capsule {
        flex: 1;
        display: flex;
        align-items: center;
        background: #f1f3f5;
        border-radius: 20px;
        padding: 4px 6px 4px 13px;
        gap: 6px;
      }
      #slt-input {
        flex: 1;
        border: none;
        background: transparent;
        font-size: 13.5px;
        color: #191919;
        outline: none;
        min-width: 0;
      }
      #slt-input::placeholder {
        color: #adb5bd;
      }
      .slt-emoji-icon {
        color: #868e96;
        display: flex;
        align-items: center;
        flex-shrink: 0;
      }
      #slt-add-btn {
        border: none;
        border-radius: 14px;
        padding: 5px 11px;
        background: #fee500;
        color: #191919;
        font-weight: 800;
        font-size: 12px;
        cursor: pointer;
        white-space: nowrap;
        flex-shrink: 0;
      }
    `;
    document.head.appendChild(style);
  }

  function escapeHtml(str) {
    return (str || "")
      .replace(/&/g, "&amp;")
      .replace(/</g, "&lt;")
      .replace(/>/g, "&gt;")
      .replace(/"/g, "&quot;");
  }

  function getBottomTextarea() {
    const vw = window.innerWidth;
    const vh = window.innerHeight;
    const textareas = Array.from(document.querySelectorAll("textarea")).filter((el) => {
      if (el.closest("#spindle-ghost-panel, #spindle-ghost-cfg-modal, #spindle-lumitalk-overlay")) {
        return false;
      }
      if (el.offsetParent === null && window.getComputedStyle(el).position !== "fixed") return false;
      const r = el.getBoundingClientRect();
      return r.width > 120 && r.height > 0 && r.top > vh * 0.4 && r.bottom <= vh + 10 && r.left >= -5 && r.right <= vw + 5;
    });
    if (textareas.length === 0) return null;
    textareas.sort((a, b) => a.getBoundingClientRect().top - b.getBoundingClientRect().top);
    return textareas[textareas.length - 1];
  }

  function isEditableTarget(el) {
    if (!el) return false;
    if (el.tagName === "TEXTAREA" || el.tagName === "INPUT" || el.isContentEditable) return true;
    if (el.closest("textarea, input, [contenteditable='true'], [role='dialog']")) return true;
    return false;
  }

  function getNarrativeOnlyText(el) {
    const clone = el.cloneNode(true);
    clone.querySelectorAll(".slt-inline-card, textarea, input").forEach((n) => n.remove());
    return clone.textContent || "";
  }

  function parseTalkGroupsFromText(rawText, storyTime, storyDate, isUserMsg) {
    if (!rawText) return [];
    const groups = [];
    const defaultChar = isUserMsg ? "나" : detectCharacterName();

    const bracketRegex = /\[카톡(?:\s*:\s*([^\]]+))?\]([\s\S]*?)\[\/카톡\]/gi;
    let match;
    while ((match = bracketRegex.exec(rawText)) !== null) {
      const sender = (match[1] || defaultChar).trim();
      const body = match[2].trim();
      const lines = body
        .split(/\n+|\|\|/)
        .map((s) => s.trim())
        .filter(Boolean);
      if (lines.length > 0) {
        groups.push({
          sender,
          isMe: sender === "나" || isUserMsg,
          lines,
          time: storyTime,
          date: storyDate
        });
      }
    }

    if (groups.length === 0 && rawText.includes("||")) {
      const paras = rawText.split(/\n+/);
      for (const p of paras) {
        if (p.includes("||")) {
          const lines = p
            .split(/\|\|/)
            .map((s) => s.trim())
            .filter(Boolean);
          if (lines.length >= 2) {
            groups.push({
              sender: defaultChar,
              isMe: isUserMsg,
              lines,
              time: storyTime,
              date: storyDate
            });
          }
        }
      }
    }

    return groups;
  }

  function collectCurrentRoomTalkGroups() {
    syncRoomState();

    const allGroups = [];
    const blocks = Array.from(
      document.querySelectorAll("article, [data-message-id], [class*='message' i]")
    ).filter((el) => {
      if (el.closest("#spindle-lumitalk-overlay, #spindle-ghost-panel")) return false;
      if (el.parentElement?.closest("article, [data-message-id]")) return false;
      const r = el.getBoundingClientRect();
      return r.width > 80 && r.height > 15;
    });

    const seenNodes = new Set();
    let latestStoryTime = "";
    let latestStoryDate = "";

    for (const el of blocks) {
      if (seenNodes.has(el)) continue;
      seenNodes.add(el);

      const isUserMsg =
        el.getAttribute("is_user") === "true" ||
        el.classList.contains("user") ||
        el.dataset?.role === "user";

      const narrativeTxt = getNarrativeOnlyText(el);
      const foundTime = extractStoryTimeFromText(narrativeTxt);
      const foundDate = extractStoryDateFromText(narrativeTxt);
      if (foundTime) latestStoryTime = foundTime;
      if (foundDate) latestStoryDate = foundDate;

      const effectiveTime = foundTime || latestStoryTime;
      const effectiveDate = foundDate || latestStoryDate;

      const renderedCards = el.querySelectorAll(".slt-inline-card");
      if (renderedCards.length > 0) {
        renderedCards.forEach((card) => {
          const sender =
            card.dataset.sender ||
            card.querySelector(".slt-inline-name")?.textContent?.trim() ||
            (card.querySelector(".slt-inline-group.is-me") ? "나" : detectCharacterName());
          const lines = Array.from(card.querySelectorAll(".slt-inline-bubble"))
            .map((b) => (b.textContent || "").trim())
            .filter(Boolean);
          if (lines.length > 0) {
            allGroups.push({
              sender,
              isMe: sender === "나" || isUserMsg,
              lines,
              time: effectiveTime,
              date: card.dataset.date || effectiveDate
            });
          }
        });
      }

      if (narrativeTxt.includes("[카톡") || narrativeTxt.includes("||")) {
        const parsed = parseTalkGroupsFromText(narrativeTxt, effectiveTime, effectiveDate, isUserMsg);
        allGroups.push(...parsed);
      }
    }
    return allGroups;
  }

  // 지문 인라인 카드에는 날짜 배지를 출력하지 않고 시간만 표기 (날짜는 data-date에만 보관해 카톡방에서만 표시)
  function buildCardHtml(sender, lines, storyTime, storyDate) {
    const isMe = sender === "나";

    const rowsHtml = lines
      .map((line, idx) => {
        const isLast = idx === lines.length - 1;
        return `
          <div class="slt-inline-row">
            <div class="slt-inline-bubble">${escapeHtml(line)}</div>
            ${isLast && storyTime ? `<span class="slt-inline-time">${escapeHtml(storyTime)}</span>` : ""}
          </div>
        `;
      })
      .join("");

    return `
      <div class="slt-inline-card" data-sender="${escapeHtml(sender)}" data-date="${escapeHtml(storyDate || "")}" onclick="window.__openSpindleLumiTalk && window.__openSpindleLumiTalk()">
        <div class="slt-inline-group ${isMe ? "is-me" : ""}">
          ${!isMe ? renderAvatarHtml(sender, "slt-inline-avatar") : ""}
          <div class="slt-inline-col">
            ${!isMe ? `<div class="slt-inline-name">${escapeHtml(sender)}</div>` : ""}
            ${rowsHtml}
          </div>
        </div>
      </div>
    `;
  }

  function renderInlineTalkCards() {
    if (document.querySelector("textarea:focus, [role='dialog'] textarea")) {
      updateBadge();
      return;
    }

    const containers = Array.from(
      document.querySelectorAll("article, [data-message-id], [class*='message' i]")
    ).filter((el) => {
      if (isEditableTarget(el)) return false;
      if (el.querySelector("textarea, input")) return false;
      if (el.closest("#spindle-lumitalk-overlay, #spindle-ghost-panel")) return false;
      if (el.parentElement?.closest("article, [data-message-id]")) return false;
      const r = el.getBoundingClientRect();
      return r.width > 80 && r.height > 15;
    });

    const defaultChar = detectCharacterName();
    let latestStoryTime = "";
    let latestStoryDate = "";

    for (const el of containers) {
      const isUserMsg =
        el.getAttribute("is_user") === "true" ||
        el.classList.contains("user") ||
        el.dataset?.role === "user";

      const narrativeTxt = getNarrativeOnlyText(el);
      const foundTime = extractStoryTimeFromText(narrativeTxt);
      const foundDate = extractStoryDateFromText(narrativeTxt);
      if (foundTime) latestStoryTime = foundTime;
      if (foundDate) latestStoryDate = foundDate;

      const storyTime = foundTime || latestStoryTime;
      const storyDate = foundDate || latestStoryDate;

      const existingCards = el.querySelectorAll(".slt-inline-card");
      if (existingCards.length > 0) {
        existingCards.forEach((card) => {
          // 혹시 이전 버전에서 지문 카드 안에 붙어 있던 날짜 배지가 있다면 제거
          card.querySelector(".slt-inline-date-badge")?.remove();
          if (storyDate && !card.dataset.date) {
            card.dataset.date = storyDate;
          }
          if (storyTime) {
            const lastRow = card.querySelector(".slt-inline-row:last-child");
            if (lastRow) {
              let timeSpan = lastRow.querySelector(".slt-inline-time");
              if (!timeSpan) {
                timeSpan = document.createElement("span");
                timeSpan.className = "slt-inline-time";
                lastRow.appendChild(timeSpan);
              }
              if (timeSpan.textContent !== storyTime) {
                timeSpan.textContent = storyTime;
              }
            }
          }
        });
      }

      if (!narrativeTxt.includes("[카톡") && !narrativeTxt.includes("||")) continue;

      const fallbackSender = isUserMsg ? "나" : defaultChar;
      const html = el.innerHTML;
      let replaced = html.replace(
        /\[카톡(?:\s*:\s*([^\]]+))?\]([\s\S]*?)\[\/카톡\]/gi,
        (_, senderRaw, bodyRaw) => {
          const sender = (senderRaw || fallbackSender).trim();
          const cleanText = bodyRaw
            .replace(/<br\s*\/?>/gi, "\n")
            .replace(/<[^>]+>/g, "")
            .trim();
          const lines = cleanText
            .split(/\n+|\|\|/)
            .map((s) => s.trim())
            .filter(Boolean);
          if (!lines.length) return "";
          return buildCardHtml(sender, lines, storyTime, storyDate);
        }
      );

      if (replaced === html && narrativeTxt.includes("||")) {
        const pTags = el.querySelectorAll("p");
        pTags.forEach((p) => {
          if (p.closest(".slt-inline-card, textarea, input")) return;
          const pTxt = (p.textContent || "").trim();
          if (pTxt.includes("||")) {
            const lines = pTxt
              .split(/\|\|/)
              .map((s) => s.trim())
              .filter(Boolean);
            if (lines.length >= 2) {
              const wrapper = document.createElement("div");
              wrapper.innerHTML = buildCardHtml(fallbackSender, lines, storyTime, storyDate);
              p.replaceWith(wrapper.firstElementChild);
            }
          }
        });
      } else if (replaced !== html) {
        el.innerHTML = replaced;
      }
    }

    updateBadge();
  }

  function getIncomingLineCount(groups) {
    return groups
      .filter((g) => !g.isMe)
      .reduce((acc, g) => acc + g.lines.length, 0);
  }

  function updateBadge() {
    syncRoomState();
    const badge = document.getElementById("spindle-lumitalk-badge");
    if (!badge) return;

    const groups = collectCurrentRoomTalkGroups();
    const incomingCount = getIncomingLineCount(groups);

    if (incomingCount < lastReadCount) {
      lastReadCount = incomingCount;
      saveReadCount(activeRoomKey, lastReadCount);
    }

    const unread = Math.max(0, incomingCount - lastReadCount);
    if (unread > 0) {
      badge.textContent = String(unread);
      badge.style.display = "block";
    } else {
      badge.style.display = "none";
    }
  }

  function ensureModal() {
    if (document.getElementById("spindle-lumitalk-overlay")) return;

    const overlay = document.createElement("div");
    overlay.id = "spindle-lumitalk-overlay";
    overlay.innerHTML = `
      <div id="spindle-lumitalk-modal">
        <div class="slt-kakao-header">
          <div class="slt-kh-left">
            <button type="button" class="slt-kh-back" id="slt-close-btn" title="닫기">
              <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round">
                <path d="M19 12H5"/><path d="M12 19l-7-7 7-7"/>
              </svg>
            </button>
            <span class="slt-kh-title" id="slt-room-title">카카오톡</span>
          </div>
          <div class="slt-kh-right">
            <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round">
              <circle cx="11" cy="11" r="8"/><path d="m21 21-4.35-4.35"/>
            </svg>
            <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round">
              <path d="M22 16.92v3a2 2 0 0 1-2.18 2 19.79 19.79 0 0 1-8.63-3.07 19.5 19.5 0 0 1-6-6 19.79 19.79 0 0 1-3.07-8.67A2 2 0 0 1 4.11 2h3a2 2 0 0 1 2 1.72 12.84 12.84 0 0 0 .7 2.81 2 2 0 0 1-.45 2.11L8.09 9.91a16 16 0 0 0 6 6l1.27-1.27a2 2 0 0 1 2.11-.45 12.84 12.84 0 0 0 2.81.7A2 2 0 0 1 22 16.92z"/>
            </svg>
            <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round">
              <line x1="3" y1="6" x2="21" y2="6"/><line x1="3" y1="12" x2="21" y2="12"/><line x1="3" y1="18" x2="21" y2="18"/>
            </svg>
          </div>
        </div>

        <div class="slt-modal-body" id="slt-modal-body"></div>

        <div class="slt-modal-footer">
          <div class="slt-queue-bar" id="slt-queue-bar">
            <span id="slt-queue-count">보낼 카톡 0개 대기 중</span>
            <button type="button" class="slt-send-batch-btn" id="slt-send-batch-btn">한 번에 보내고 답장 받기 ✦</button>
          </div>
          <div class="slt-kakao-input-bar">
            <button type="button" class="slt-plus-btn" title="첨부">+</button>
            <div class="slt-capsule">
              <input type="text" id="slt-input" placeholder="메시지 입력" autocomplete="off" />
              <span class="slt-emoji-icon">
                <svg width="19" height="19" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round">
                  <circle cx="12" cy="12" r="10"/><path d="M8 14s1.5 2 4 2 4-2 4-2"/><line x1="9" y1="9" x2="9.01" y2="9"/><line x1="15" y1="9" x2="15.01" y2="9"/>
                </svg>
              </span>
              <button type="button" id="slt-add-btn">추가</button>
            </div>
          </div>
        </div>
      </div>
    `;
    document.documentElement.appendChild(overlay);

    overlay.addEventListener("click", (e) => {
      if (e.target === overlay) closeModal();
    });
    overlay.querySelector("#slt-close-btn").addEventListener("click", closeModal);

    const input = overlay.querySelector("#slt-input");
    const addBtn = overlay.querySelector("#slt-add-btn");

    const pushToQueue = () => {
      const val = input.value.trim();
      if (!val) return;
      queuedMessages.push(val);
      input.value = "";
      renderModalBody();
      input.focus();
    };

    addBtn.addEventListener("click", pushToQueue);
    input.addEventListener("keydown", (e) => {
      if (e.key === "Enter" && !e.isComposing) {
        e.preventDefault();
        pushToQueue();
      }
    });

    overlay.querySelector("#slt-send-batch-btn").addEventListener("click", sendQueuedMessages);
  }

  function renderModalBody() {
    syncRoomState();
    const body = document.getElementById("slt-modal-body");
    const titleEl = document.getElementById("slt-room-title");
    const queueBar = document.getElementById("slt-queue-bar");
    const queueCount = document.getElementById("slt-queue-count");
    if (!body) return;

    const charName = detectCharacterName();
    if (titleEl) {
      titleEl.textContent = charName;
    }

    const groups = collectCurrentRoomTalkGroups();
    lastReadCount = getIncomingLineCount(groups);
    saveReadCount(activeRoomKey, lastReadCount);
    updateBadge();

    body.innerHTML = "";

    if (groups.length === 0 && queuedMessages.length === 0) {
      body.innerHTML = `
        <div class="slt-empty-notice">
          아직 주고받은 카톡이 없습니다.<br/><br/>
          아래 입력창에서 보낼 말을 여러 번 <b>[추가]</b>한 뒤<br/>
          <b>[한 번에 보내고 답장 받기 ✦]</b>를 누르면<br/>
          1턴 비용으로 연속 카톡을 보낼 수 있습니다.
        </div>
      `;
    } else {
      let lastRenderedDate = "";
      for (const grp of groups) {
        if (grp.date && grp.date !== lastRenderedDate) {
          lastRenderedDate = grp.date;
          const dateDiv = document.createElement("div");
          dateDiv.className = "slt-date-divider";
          dateDiv.textContent = grp.date;
          body.appendChild(dateDiv);
        }

        const groupEl = document.createElement("div");
        groupEl.className = `slt-msg-group ${grp.isMe ? "is-me" : ""}`;

        const rowsHtml = grp.lines
          .map((line, idx) => {
            const isLast = idx === grp.lines.length - 1;
            return `
              <div class="slt-msg-bubble-row">
                <div class="slt-msg-bubble">${escapeHtml(line)}</div>
                ${isLast && grp.time ? `<span class="slt-msg-time">${escapeHtml(grp.time)}</span>` : ""}
              </div>
            `;
          })
          .join("");

        if (grp.isMe) {
          groupEl.innerHTML = `<div class="slt-msg-col">${rowsHtml}</div>`;
        } else {
          groupEl.innerHTML = `
            ${renderAvatarHtml(grp.sender, "slt-msg-avatar")}
            <div class="slt-msg-col">
              <div class="slt-msg-sender">${escapeHtml(grp.sender)}</div>
              ${rowsHtml}
            </div>
          `;
        }
        body.appendChild(groupEl);
      }

      if (queuedMessages.length > 0) {
        const qGroup = document.createElement("div");
        qGroup.className = "slt-msg-group is-me is-queued";
        const col = document.createElement("div");
        col.className = "slt-msg-col";

        queuedMessages.forEach((text, idx) => {
          const row = document.createElement("div");
          row.className = "slt-msg-bubble-row";
          row.innerHTML = `
            <div class="slt-msg-bubble">${escapeHtml(text)}</div>
            <button type="button" class="slt-del-queue" title="삭제">✕</button>
          `;
          row.querySelector(".slt-del-queue").addEventListener("click", (e) => {
            e.stopPropagation();
            queuedMessages.splice(idx, 1);
            renderModalBody();
          });
          col.appendChild(row);
        });

        qGroup.appendChild(col);
        body.appendChild(qGroup);
      }
    }

    if (queuedMessages.length > 0) {
      queueBar.style.display = "flex";
      queueCount.textContent = `보낼 카톡 ${queuedMessages.length}개 대기 중`;
    } else {
      queueBar.style.display = "none";
    }

    requestAnimationFrame(() => {
      body.scrollTop = body.scrollHeight;
    });
  }

  function sendQueuedMessages() {
    if (queuedMessages.length === 0) return;
    const packed = `[카톡: 나]${queuedMessages.join(" || ")}[/카톡]`;
    queuedMessages = [];
    closeModal();

    const textarea = getBottomTextarea();
    if (!textarea) return;

    const proto = Object.getOwnPropertyDescriptor(window.HTMLTextAreaElement.prototype, "value");
    if (proto && proto.set) {
      proto.set.call(textarea, packed);
    } else {
      textarea.value = packed;
    }
    textarea.dispatchEvent(new Event("input", { bubbles: true }));
    textarea.dispatchEvent(new Event("change", { bubbles: true }));

    setTimeout(() => {
      const tRect = textarea.getBoundingClientRect();
      const buttons = Array.from(document.querySelectorAll("button, [role='button']")).filter((btn) => {
        if (btn.closest("#spindle-lumitalk-overlay, #spindle-ghost-panel")) return false;
        const bRect = btn.getBoundingClientRect();
        return (
          bRect.width > 0 &&
          bRect.top >= tRect.top - 20 &&
          bRect.bottom <= tRect.bottom + 25 &&
          bRect.left >= Math.min(tRect.right - 20, window.innerWidth * 0.75)
        );
      });
      if (buttons.length > 0) {
        buttons[buttons.length - 1].click();
      }
    }, 90);
  }

  async function openModal() {
    ensureModal();
    renderModalBody();
    const overlay = document.getElementById("spindle-lumitalk-overlay");
    if (overlay) overlay.style.display = "flex";
    await resolveCharacterAvatar();
  }

  function closeModal() {
    const overlay = document.getElementById("spindle-lumitalk-overlay");
    if (overlay) overlay.style.display = "none";
  }

  window.__openSpindleLumiTalk = openModal;

  function injectIntoTopHeader() {
    injectStyles();
    void resolveCharacterAvatar();
    renderInlineTalkCards();

    const existingBtn = document.getElementById("spindle-lumitalk-btn");
    if (existingBtn) {
      const er = existingBtn.getBoundingClientRect();
      const parentTxt = (existingBtn.parentElement?.innerText || "").trim();
      const isInsideDrawerTabs = /배경화면|정규식|테마|확장/.test(parentTxt);
      const isInsideMessage = Boolean(existingBtn.closest("article, [data-message-id], [class*='message' i]"));
      if (!isInsideDrawerTabs && !isInsideMessage && er.top >= 0 && er.top <= 58) {
        return;
      }
      existingBtn.remove();
    }

    if (!getBottomTextarea()) return;

    const topSvgs = Array.from(document.querySelectorAll("svg")).filter((svg) => {
      if (svg.closest("#spindle-lumitalk-btn, textarea")) return false;
      if (svg.closest("article, [data-message-id], [class*='message' i]")) return false;

      const btnParent = svg.closest("button, [role='button'], a");
      if (btnParent && (btnParent.innerText || "").trim().length > 0) return false;

      const r = svg.getBoundingClientRect();
      return (
        r.width >= 12 &&
        r.width <= 32 &&
        r.height >= 12 &&
        r.height <= 32 &&
        r.top >= 2 &&
        r.top <= 56 &&
        r.left >= window.innerWidth * 0.42
      );
    });

    if (topSvgs.length < 2) return;

    topSvgs.sort((a, b) => a.getBoundingClientRect().left - b.getBoundingClientRect().left);
    const rightmostY = topSvgs[topSvgs.length - 1].getBoundingClientRect().top;

    const sameRowSvgs = topSvgs.filter(
      (svg) => Math.abs(svg.getBoundingClientRect().top - rightmostY) <= 14
    );
    if (sameRowSvgs.length < 2) return;

    const firstSvg = sameRowSvgs[0];
    let iconBox = firstSvg;
    while (iconBox.parentElement) {
      const pr = iconBox.parentElement.getBoundingClientRect();
      if (pr.width > 0 && pr.width <= 56 && pr.height > 0 && pr.height <= 56) {
        iconBox = iconBox.parentElement;
      } else {
        break;
      }
    }

    const parent = iconBox.parentElement;
    if (!parent || parent.getBoundingClientRect().height > 72) return;
    if (/배경화면|정규식|테마|확장/.test(parent.innerText || "")) return;

    const iconColor = window.getComputedStyle(firstSvg).color || "#9ca3af";

    const talkBtn = document.createElement("button");
    talkBtn.id = "spindle-lumitalk-btn";
    talkBtn.type = "button";
    talkBtn.title = "카카오톡 열기";
    talkBtn.style.color = iconColor;
    talkBtn.innerHTML = `
      <svg xmlns="http://www.w3.org/2000/svg" width="17" height="17" viewBox="0 0 24 24"
           fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round">
        <path d="M21 11.5a8.38 8.38 0 0 1-.9 3.8 8.5 8.5 0 0 1-7.6 4.7 8.38 8.38 0 0 1-3.8-.9L3 21l1.9-5.7a8.38 8.38 0 0 1-.9-3.8 8.5 8.5 0 0 1 4.7-7.6 8.38 8.38 0 0 1 3.8-.9h.5a8.48 8.48 0 0 1 8 8v.5z"/>
      </svg>
      <span id="spindle-lumitalk-badge">0</span>
    `;

    talkBtn.addEventListener("click", (e) => {
      e.preventDefault();
      e.stopPropagation();
      void openModal();
    });

    parent.insertBefore(talkBtn, iconBox);
    updateBadge();
  }

  let timer = null;
  const observer = new MutationObserver(() => {
    clearTimeout(timer);
    timer = setTimeout(injectIntoTopHeader, 160);
  });

  injectIntoTopHeader();
  observer.observe(document.body, { childList: true, subtree: true });

  window.__spindleLumiTalkCleanup = () => {
    clearTimeout(timer);
    observer.disconnect();
    document.getElementById("spindle-lumitalk-btn")?.remove();
    document.getElementById("spindle-lumitalk-overlay")?.remove();
    document.getElementById("spindle-lumitalk-style")?.remove();
  };
        }
