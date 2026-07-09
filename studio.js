(function () {
  "use strict";

  const canvas = document.getElementById("watchCanvas");
  const ctx = canvas.getContext("2d");
  const frame = canvas.parentElement;

  const BG = "#131820"; // matches --ink-2, used for eraser + clear + resize fill

  let tool = "pen";
  let color = "#efe9dc";
  let weight = 2;
  let drawing = false;
  let startX = 0, startY = 0;
  let snapshot = null;      // ImageData taken at pointerdown, used to preview shapes
  const undoStack = [];     // array of ImageData
  const MAX_UNDO = 25;

  const concepts = []; // { name, notes, dataUrl, time }

  /* ---------------- sizing ---------------- */
  function resizeCanvas(preserve) {
    const rect = frame.getBoundingClientRect();
    const dpr = window.devicePixelRatio || 1;

    let prior = null;
    if (preserve && canvas.width > 0 && canvas.height > 0) {
      prior = ctx.getImageData(0, 0, canvas.width, canvas.height);
    }

    canvas.width = Math.max(1, Math.floor(rect.width * dpr));
    canvas.height = Math.max(1, Math.floor(rect.height * dpr));
    canvas.style.width = rect.width + "px";
    canvas.style.height = rect.height + "px";

    ctx.setTransform(1, 0, 0, 1, 0, 0);
    ctx.fillStyle = BG;
    ctx.fillRect(0, 0, canvas.width, canvas.height);

    if (prior) {
      ctx.putImageData(prior, 0, 0);
    }
    ctx.lineCap = "round";
    ctx.lineJoin = "round";
  }

  resizeCanvas(false);
  window.addEventListener("resize", () => resizeCanvas(true));

  /* ---------------- helpers ---------------- */
  function getPos(evt) {
    const rect = canvas.getBoundingClientRect();
    const dpr = window.devicePixelRatio || 1;
    const x = (evt.clientX - rect.left) * dpr;
    const y = (evt.clientY - rect.top) * dpr;
    return { x, y };
  }

  function pushUndo() {
    undoStack.push(ctx.getImageData(0, 0, canvas.width, canvas.height));
    if (undoStack.length > MAX_UNDO) undoStack.shift();
  }

  function restoreSnapshot() {
    if (snapshot) ctx.putImageData(snapshot, 0, 0);
  }

  function drawCaseGuide(cx, cy, r) {
    ctx.save();
    ctx.strokeStyle = color;
    ctx.lineWidth = Math.max(1, weight * (window.devicePixelRatio || 1) * 0.6);
    ctx.beginPath();
    ctx.arc(cx, cy, r, 0, Math.PI * 2);
    ctx.stroke();

    // inner dial ring
    ctx.beginPath();
    ctx.arc(cx, cy, r * 0.82, 0, Math.PI * 2);
    ctx.lineWidth = Math.max(1, ctx.lineWidth * 0.5);
    ctx.stroke();

    // 12 ticks
    for (let i = 0; i < 12; i++) {
      const angle = (Math.PI * 2 * i) / 12;
      const inner = r * 0.82;
      const outer = r * 0.94;
      const x1 = cx + Math.cos(angle) * inner;
      const y1 = cy + Math.sin(angle) * inner;
      const x2 = cx + Math.cos(angle) * outer;
      const y2 = cy + Math.sin(angle) * outer;
      ctx.beginPath();
      ctx.moveTo(x1, y1);
      ctx.lineTo(x2, y2);
      ctx.stroke();
    }

    // center pin
    ctx.fillStyle = color;
    ctx.beginPath();
    ctx.arc(cx, cy, Math.max(2, weight * 0.8), 0, Math.PI * 2);
    ctx.fill();
    ctx.restore();
  }

  /* ---------------- pointer drawing ---------------- */
  function pointerDown(evt) {
    const pos = getPos(evt);
    startX = pos.x;
    startY = pos.y;
    drawing = true;
    pushUndo();

    if (tool === "text") {
      const text = window.prompt("Note text:", "");
      drawing = false;
      if (text && text.trim()) {
        ctx.save();
        ctx.fillStyle = color;
        const fontSize = 14 + weight * 2;
        ctx.font = `${fontSize}px Jost, sans-serif`;
        ctx.textBaseline = "top";
        ctx.fillText(text.trim(), pos.x, pos.y);
        ctx.restore();
      } else {
        undoStack.pop(); // nothing happened, discard the snapshot we pushed
      }
      return;
    }

    snapshot = ctx.getImageData(0, 0, canvas.width, canvas.height);

    if (tool === "pen" || tool === "eraser") {
      ctx.beginPath();
      ctx.moveTo(pos.x, pos.y);
    }

    if (tool === "case") {
      // live preview handled in move; nothing else to init
    }
  }

  function pointerMove(evt) {
    if (!drawing) return;
    const pos = getPos(evt);
    const dpr = window.devicePixelRatio || 1;
    const lineW = Math.max(1, weight * dpr * 0.6);

    if (tool === "pen") {
      ctx.strokeStyle = color;
      ctx.lineWidth = lineW;
      ctx.lineTo(pos.x, pos.y);
      ctx.stroke();
      return;
    }

    if (tool === "eraser") {
      ctx.strokeStyle = BG;
      ctx.lineWidth = Math.max(6, weight * dpr * 1.8);
      ctx.lineTo(pos.x, pos.y);
      ctx.stroke();
      return;
    }

    // shape tools: restore then preview
    restoreSnapshot();
    ctx.strokeStyle = color;
    ctx.lineWidth = lineW;

    if (tool === "case") {
      const cx = (startX + pos.x) / 2;
      const cy = (startY + pos.y) / 2;
      const r = Math.hypot(pos.x - startX, pos.y - startY) / 2;
      drawCaseGuide(cx, cy, Math.max(r, 4));
    } else if (tool === "line") {
      ctx.beginPath();
      ctx.moveTo(startX, startY);
      ctx.lineTo(pos.x, pos.y);
      ctx.stroke();
    } else if (tool === "rect") {
      ctx.strokeRect(
        Math.min(startX, pos.x),
        Math.min(startY, pos.y),
        Math.abs(pos.x - startX),
        Math.abs(pos.y - startY)
      );
    }
  }

  function pointerUp() {
    drawing = false;
    snapshot = null;
  }

  canvas.addEventListener("pointerdown", (e) => {
    canvas.setPointerCapture(e.pointerId);
    pointerDown(e);
  });
  canvas.addEventListener("pointermove", pointerMove);
  canvas.addEventListener("pointerup", pointerUp);
  canvas.addEventListener("pointercancel", pointerUp);
  canvas.addEventListener("pointerleave", () => { if (drawing && tool !== "pen" && tool !== "eraser") pointerUp(); });

  /* ---------------- toolbar wiring ---------------- */
  document.querySelectorAll(".tool-btn").forEach((btn) => {
    btn.addEventListener("click", () => {
      document.querySelectorAll(".tool-btn").forEach((b) => b.classList.remove("active"));
      btn.classList.add("active");
      tool = btn.dataset.tool;
    });
  });

  document.querySelectorAll(".swatch").forEach((sw) => {
    sw.addEventListener("click", () => {
      document.querySelectorAll(".swatch").forEach((s) => s.classList.remove("active"));
      sw.classList.add("active");
      color = sw.dataset.color;
    });
  });

  const weightRange = document.getElementById("weightRange");
  const weightVal = document.getElementById("weightVal");
  weightRange.addEventListener("input", () => {
    weight = Number(weightRange.value);
    weightVal.textContent = String(weight);
  });

  document.getElementById("undoBtn").addEventListener("click", () => {
    const prev = undoStack.pop();
    if (prev) ctx.putImageData(prev, 0, 0);
  });

  document.getElementById("clearBtn").addEventListener("click", () => {
    pushUndo();
    ctx.fillStyle = BG;
    ctx.fillRect(0, 0, canvas.width, canvas.height);
  });

  document.getElementById("guideBtn").addEventListener("click", () => {
    pushUndo();
    const cx = canvas.width / 2;
    const cy = canvas.height / 2;
    const r = Math.min(canvas.width, canvas.height) * 0.32;
    drawCaseGuide(cx, cy, r);
  });

  /* ---------------- export / save ---------------- */
  document.getElementById("exportBtn").addEventListener("click", () => {
    const nameField = document.getElementById("conceptName").value.trim();
    const filename = (nameField || "watch-concept").toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/(^-|-$)/g, "");
    const link = document.createElement("a");
    link.download = `${filename || "watch-concept"}.png`;
    link.href = canvas.toDataURL("image/png");
    link.click();
  });

  const conceptList = document.getElementById("conceptList");

  function renderConcepts() {
    if (concepts.length === 0) {
      conceptList.innerHTML = '<li class="empty-state">No concepts saved yet. Sketch something and click "Save concept."</li>';
      return;
    }
    conceptList.innerHTML = "";
    // newest first
    for (let i = concepts.length - 1; i >= 0; i--) {
      const c = concepts[i];
      const li = document.createElement("li");
      li.className = "concept-item";
      li.innerHTML = `
        <img src="${c.dataUrl}" alt="${c.name} thumbnail">
        <div class="concept-meta">
          <div class="cname">${c.name}</div>
          <div class="ctime">${c.time}</div>
        </div>
      `;
      conceptList.appendChild(li);
    }
  }

  document.getElementById("saveConceptBtn").addEventListener("click", () => {
    const nameField = document.getElementById("conceptName");
    const notesField = document.getElementById("conceptNotes");
    const name = nameField.value.trim() || `Untitled concept ${concepts.length + 1}`;
    const notes = notesField.value.trim();
    const time = new Date().toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" });

    concepts.push({
      name,
      notes,
      dataUrl: canvas.toDataURL("image/png"),
      time,
    });

    renderConcepts();
    nameField.value = "";
    notesField.value = "";
  });
})();