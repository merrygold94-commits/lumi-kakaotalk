export function setup(ctx) {
  if (typeof window.__spindleLumiTalkCleanup === "function") {
    try {
      window.__spindleLumiTalkCleanup();
    } catch (_) {}
  }

  let queuedMessages = [];
  let lastReadCount = 0;
  let activeRoomSignature = "";

  // 1. 스타일 시트 1회 주입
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

      /* 지문(채팅 본문) 내 인라인 카카오톡 카드 */
      .slt-inline-card {
        margin: 12px 0;
        padding: 12px 14px;
        border-radius: 14px;
        background: rgba(28, 31, 38, 0.94);
        border: 1px solid rgba(254, 229, 0, 0.35);
        box-shadow: 0 4px 14px rgba(0, 0, 0, 0.28);
        font-family: -apple-system, BlinkMacSystemFont, "Apple SD Gothic Neo", "Malgun Gothic", sans-serif;
        cursor: pointer;
        transition: border-color 0.15s, transform 0.12s;
      }
      .slt-inline-card:hover {
        border-color: #fee500;
      }
      .slt-inline-header {
        display: flex;
        align-items: center;
        gap: 8px;
        margin-bottom: 8px;
      }
      .slt-inline-avatar {
        width: 28px;
        height: 28px;
        border-radius: 10px;
        background: #fee500;
        color: #191919;
        font-weight: 800;
        font-size: 13px;
        display: flex;
        align-items: center;
        justify-content: center;
        flex-shrink: 0;
      }
      .slt-inline-name {
        font-size: 13px;
        font-weight: 700;
        color: #f3f4f6;
      }
      .slt-inline-tag {
        margin-left: auto;
        font-size: 10px;
        font-weight: 800;
        padding: 2px 6px;
        border-radius: 5px;
        background: #fee500;
        color: #191919;
        letter-spacing: 0.3px;
      }
      .slt-inline-bubbles {
        display: flex;
        flex-direction: column;
        gap: 5px;
        padding-left: 36px;
      }
      .slt-inline-bubble {
        align-self: flex-start;
        max-width: 92%;
        padding: 8px 12px;
        border-radius: 4px 13px 13px 13px;
        background: #343946;
        color: #f9fafb;
        font-size: 13.5px;
        line-height: 1.45;
        word-break: break-word;
      }
      .slt-inline-bubble.is-me {
        align-self: flex-end;
        border-radius: 13px 4px 13px 13px;
        background: #fee500;
        color: #191919;
        font-weight: 500;
      }

      /* 카카오톡 모달 창 */
      #spindle-lumitalk-overlay {
        position: fixed !important;
        inset: 0 !important;
        z-index: 2147483646 !important;
        background: rgba(8, 10, 15, 0.72) !important;
        backdrop-filter: blur(5px) !important;
        display: none;
        align-items: center;
        justify-content: center;
        padding: 14px;
        box-sizing: border-box;
      }
      #spindle-lumitalk-modal {
        width: 100%;
        max-width: 390px;
        height: 80vh;
        max-height: 660px;
        border-radius: 20px;
        background: #bacee0;
        display: flex;
        flex-direction: column;
        overflow: hidden;
        box-shadow: 0 20px 50px rgba(0, 0, 0, 0.7);
        font-family: -apple-system, BlinkMacSystemFont, "Apple SD Gothic Neo", "Malgun Gothic", sans-serif;
      }
      .slt-modal-header {
        display: flex;
        align-items: center;
        justify-content: space-between;
        padding: 12px 15px;
        background: rgba(186, 206, 224, 0.96);
        border-bottom: 1px solid rgba(0, 0, 0, 0.08);
        color: #191919;
        flex-shrink: 0;
      }
      .slt-modal-title {
        font-size: 15px;
        font-weight: 800;
        display: flex;
        align-items: center;
        gap: 6px;
      }
      .slt-modal-close {
        border: none;
        background: rgba(0, 0, 0, 0.08);
        color: #191919;
        width: 28px;
        height: 28px;
        border-radius: 50%;
        font-size: 15px;
        cursor: pointer;
        display: flex;
        align-items: center;
        justify-content: center;
      }
      .slt-modal-body {
        flex: 1;
        overflow-y: auto;
        overscroll-behavior: contain;
        -webkit-overflow-scrolling: touch;
        padding: 12px;
        display: flex;
        flex-direction: column;
        gap: 9px;
      }
      .slt-empty-notice {
        margin: auto;
        text-align: center;
        color: rgba(0, 0, 0, 0.65);
        font-size: 13px;
        line-height: 1.55;
        background: rgba(255, 255, 255, 0.55);
        padding: 16px 18px;
        border-radius: 14px;
      }
      .slt-msg-row {
        display: flex;
        align-items: flex-start;
        gap: 8px;
      }
      .slt-msg-row.is-me {
        justify-content: flex-end;
      }
      .slt-msg-avatar {
        width: 34px;
        height: 34px;
        border-radius: 12px;
        background: #ffffff;
        color: #191919;
        font-weight: 800;
        font-size: 14px;
        display: flex;
        align-items: center;
        justify-content: center;
        flex-shrink: 0;
        box-shadow: 0 1px 2px rgba(0,0,0,0.08);
      }
      .slt-msg-col {
        display: flex;
        flex-direction: column;
        max-width: 76%;
      }
      .slt-msg-sender {
        font-size: 11.5px;
        font-weight: 600;
        color: rgba(0, 0, 0, 0.72);
        margin-bottom: 3px;
      }
      .slt-msg-bubble-wrap {
        display: flex;
        align-items: flex-end;
        gap: 5px;
      }
      .slt-msg-row.is-me .slt-msg-bubble-wrap {
        flex-direction: row-reverse;
      }
      .slt-msg-bubble {
        padding: 8px 12px;
        border-radius: 13px;
        background: #ffffff;
        color: #191919;
        font-size: 13.5px;
        line-height: 1.42;
        word-break: break-word;
        box-shadow: 0 1px 2px rgba(0, 0, 0, 0.08);
      }
      .slt-msg-row.is-me .slt-msg-bubble {
        background: #fee500;
      }
      .slt-msg-row.is-queued .slt-msg-bubble {
        opacity: 0.88;
        border: 1.5px dashed rgba(0, 0, 0, 0.4);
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
        padding: 9px 10px;
        border-top: 1px solid rgba(0, 0, 0, 0.08);
        display: flex;
        flex-direction: column;
        gap: 7px;
        flex-shrink: 0;
      }
      .slt-queue-bar {
        display: none;
        align-items: center;
        justify-content: space-between;
        background: #fff9db;
        border: 1px solid #fcc419;
        border-radius: 9px;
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
        padding: 6px 11px;
        border-radius: 7px;
        cursor: pointer;
      }
      .slt-input-row {
        display: flex;
        gap: 6px;
      }
      #slt-input {
        flex: 1;
        border: 1px solid #dee2e6;
        border-radius: 18px;
        padding: 8px 14px;
        font-size: 13.5px;
        color: #191919;
        background: #f8f9fa;
        outline: none;
      }
      #slt-add-btn {
        border: none;
        border-radius: 18px;
        padding: 0 15px;
        background: #fee500;
        color: #191919;
        font-weight: 800;
        font-size: 13px;
        cursor: pointer;
        white-space: nowrap;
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

  // 하단 메인 채팅 입력창 탐색 (고스트 모드와 동일한 안정적 기준)
  function getBottomTextarea() {
    const vw = window.innerWidth;
    const vh = window.innerHeight;
    const textareas = Array.from(document.querySelectorAll("textarea")).filter((el) => {
      if (el.closest("#spindle-ghost-panel") || el.closest("#spindle-ghost-cfg-modal") || el.closest("#spindle-lumitalk-overlay")) {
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

  function getRoomSignature() {
    return `${window.location.pathname}${window.location.search}${window.location.hash}`;
  }

  // 2. <talk> 태그 파싱
  function parseTalkBlocks(rawText) {
    if (!rawText) return [];
    const results = [];
    const regex = /<talk(?:\s+sender=["']([^"']+)["'])?\s*>([\s\S]*?)<\/talk>/gi;
    let match;
    while ((match = regex.exec(rawText)) !== null) {
      const sender = (match[1] || "상대방").trim();
      const body = match[2].trim();
      const lines = body
        .split(/\n+|\|\|/)
        .map((s) => s.trim())
        .filter(Boolean);
      if (lines.length > 0) {
        results.push({ sender, lines });
      }
    }
    return results;
  }

  // 3. 현재 채팅방/분기 메시지에서 카톡 대화 내역 추출 (방별 & 분기 자동 동기화)
  function collectCurrentRoomTalks() {
    const sig = getRoomSignature();
    if (sig !== activeRoomSignature) {
      activeRoomSignature = sig;
      queuedMessages = [];
      lastReadCount = 0;
    }

    const history = [];
    const blocks = Array.from(
      document.querySelectorAll("article, [data-message-id], [class*='message' i]")
    ).filter((el) => {
      if (el.closest("#spindle-ghost-panel") || el.closest("#spindle-lumitalk-overlay")) return false;
      if (el.parentElement?.closest("article, [data-message-id]")) return false;
      const r = el.getBoundingClientRect();
      return r.width > 80 && r.height > 15;
    });

    const seenNodes = new Set();
    for (const el of blocks) {
      if (seenNodes.has(el)) continue;
      seenNodes.add(el);

      const raw = el.dataset?.sltRaw || el.textContent || "";
      if (!raw.includes("<talk")) continue;

      const parsed = parseTalkBlocks(raw);
      for (const item of parsed) {
        const isMe = item.sender === "나";
        for (const line of item.lines) {
          history.push({
            sender: item.sender,
            isMe,
            text: line
          });
        }
      }
    }
    return history;
  }

  // 4. 지문(채팅 본문) 내 <talk> 태그를 카카오톡 인라인 카드로 변환
  function renderInlineTalkCards() {
    const containers = Array.from(
      document.querySelectorAll("article, [data-message-id], [class*='message' i]")
    ).filter((el) => {
      if (el.closest("#spindle-ghost-panel") || el.closest("#spindle-lumitalk-overlay")) return false;
      return true;
    });

    for (const el of containers) {
      const html = el.innerHTML;
      if (!html.includes("&lt;talk") && !html.includes("<talk")) continue;

      if (!el.dataset.sltRaw) {
        el.dataset.sltRaw = el.textContent || "";
      }

      const replaced = html.replace(
        /(?:&lt;|<)talk(?:\s+sender=(?:&quot;|"|')([^"'&]+)(?:&quot;|"|'))?\s*(?:&gt;|>)([\s\S]*?)(?:&lt;|<)\/talk(?:&gt;|>)/gi,
        (_, senderRaw, bodyRaw) => {
          const sender = (senderRaw || "상대방").trim();
          const cleanText = bodyRaw
            .replace(/<br\s*\/?>/gi, "\n")
            .replace(/<[^>]+>/g, "")
            .trim();
          const lines = cleanText
            .split(/\n+|\|\|/)
            .map((s) => s.trim())
            .filter(Boolean);
          if (!lines.length) return "";

          const isMe = sender === "나";
          const initial = sender.charAt(0);
          const bubblesHtml = lines
            .map((line) => `<div class="slt-inline-bubble ${isMe ? "is-me" : ""}">${escapeHtml(line)}</div>`)
            .join("");

          return `
            <div class="slt-inline-card" onclick="window.__openSpindleLumiTalk && window.__openSpindleLumiTalk()">
              <div class="slt-inline-header">
                <div class="slt-inline-avatar">${escapeHtml(initial)}</div>
                <span class="slt-inline-name">${escapeHtml(sender)}</span>
                <span class="slt-inline-tag">TALK</span>
              </div>
              <div class="slt-inline-bubbles">${bubblesHtml}</div>
            </div>
          `;
        }
      );

      if (replaced !== html) {
        el.innerHTML = replaced;
      }
    }

    updateBadge();
  }

  function updateBadge() {
    const badge = document.getElementById("spindle-lumitalk-badge");
    if (!badge) return;
    const history = collectCurrentRoomTalks();
    if (history.length < lastReadCount) {
      lastReadCount = history.length;
    }
    const unread = Math.max(0, history.length - lastReadCount);
    if (unread > 0) {
      badge.textContent = String(unread);
      badge.style.display = "block";
    } else {
      badge.style.display = "none";
    }
  }

  // 5. 카카오톡 창 생성 및 메시지 렌더링
  function ensureModal() {
    if (document.getElementById("spindle-lumitalk-overlay")) return;

    const overlay = document.createElement("div");
    overlay.id = "spindle-lumitalk-overlay";
    overlay.innerHTML = `
      <div id="spindle-lumitalk-modal">
        <div class="slt-modal-header">
          <div class="slt-modal-title">💬 카카오톡</div>
          <button type="button" class="slt-modal-close" id="slt-close-btn">✕</button>
        </div>
        <div class="slt-modal-body" id="slt-modal-body"></div>
        <div class="slt-modal-footer">
          <div class="slt-queue-bar" id="slt-queue-bar">
            <span id="slt-queue-count">보낼 카톡 0개 대기 중</span>
            <button type="button" class="slt-send-batch-btn" id="slt-send-batch-btn">한 번에 보내고 답장 받기 ✦</button>
          </div>
          <div class="slt-input-row">
            <input type="text" id="slt-input" placeholder="카톡 입력 후 [추가]로 여러 줄 쌓기..." autocomplete="off" />
            <button type="button" id="slt-add-btn">추가</button>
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
    const body = document.getElementById("slt-modal-body");
    const queueBar = document.getElementById("slt-queue-bar");
    const queueCount = document.getElementById("slt-queue-count");
    if (!body) return;

    const history = collectCurrentRoomTalks();
    lastReadCount = history.length;
    updateBadge();

    body.innerHTML = "";

    if (history.length === 0 && queuedMessages.length === 0) {
      body.innerHTML = `
        <div class="slt-empty-notice">
          이 채팅방(현재 분기)에 주고받은 카톡이 없습니다.<br/><br/>
          아래 입력창에서 보낼 말을 여러 번 <b>[추가]</b>한 뒤<br/>
          <b>[한 번에 보내고 답장 받기 ✦]</b>를 누르면<br/>
          1턴 비용으로 연속 카톡을 보낼 수 있습니다.
        </div>
      `;
    } else {
      for (const msg of history) {
        const row = document.createElement("div");
        row.className = `slt-msg-row ${msg.isMe ? "is-me" : ""}`;
        if (msg.isMe) {
          row.innerHTML = `
            <div class="slt-msg-col">
              <div class="slt-msg-bubble-wrap">
                <div class="slt-msg-bubble">${escapeHtml(msg.text)}</div>
              </div>
            </div>
          `;
        } else {
          row.innerHTML = `
            <div class="slt-msg-avatar">${escapeHtml(msg.sender.charAt(0))}</div>
            <div class="slt-msg-col">
              <div class="slt-msg-sender">${escapeHtml(msg.sender)}</div>
              <div class="slt-msg-bubble-wrap">
                <div class="slt-msg-bubble">${escapeHtml(msg.text)}</div>
              </div>
            </div>
          `;
        }
        body.appendChild(row);
      }

      queuedMessages.forEach((text, idx) => {
        const row = document.createElement("div");
        row.className = "slt-msg-row is-me is-queued";
        row.innerHTML = `
          <div class="slt-msg-col">
            <div class="slt-msg-bubble-wrap">
              <div class="slt-msg-bubble">${escapeHtml(text)}</div>
              <button type="button" class="slt-del-queue" title="삭제">✕</button>
            </div>
          </div>
        `;
        row.querySelector(".slt-del-queue").addEventListener("click", (e) => {
          e.stopPropagation();
          queuedMessages.splice(idx, 1);
          renderModalBody();
        });
        body.appendChild(row);
      });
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

  // 6. 대기열 카톡 묶음을 메인 채팅창에 입력하고 한 번에 전송
  function sendQueuedMessages() {
    if (queuedMessages.length === 0) return;
    const packed = `<talk sender="나">${queuedMessages.join(" || ")}</talk>`;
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
        if (btn.closest("#spindle-lumitalk-overlay") || btn.closest("#spindle-ghost-panel")) return false;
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

  function openModal() {
    ensureModal();
    renderModalBody();
    const overlay = document.getElementById("spindle-lumitalk-overlay");
    if (overlay) overlay.style.display = "flex";
  }

  function closeModal() {
    const overlay = document.getElementById("spindle-lumitalk-overlay");
    if (overlay) overlay.style.display = "none";
  }

  window.__openSpindleLumiTalk = openModal;

  // 7. 상단 우측 아이콘 줄(유령 아이콘 포함)의 맨 왼쪽에 TALK 버튼 삽입
  function injectIntoTopHeader() {
    injectStyles();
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
      if (svg.closest("#spindle-lumitalk-btn")) return false;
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

    // 가장 왼쪽에 있는 버튼(유령 버튼이 있으면 유령 버튼, 없으면 기본 4개 아이콘 중 첫 번째) 찾기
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
      openModal();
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
