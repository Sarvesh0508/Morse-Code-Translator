(function () {
  "use strict";

  const {
    morseMap,
    isMorse,
    translateTextDetailed,
    translateMorseDetailed,
    getMorseTimeline,
    renderMorsePcm,
    encodeWavPcm16,
    sanitizeHistory,
    normalizeTheme,
    MAX_HISTORY_ITEMS
  } = window.MorseCore;

  const HISTORY_KEY = "morseflix_history";
  const THEME_KEY = "morseflix_theme";

  // --- DOM Elements ---
  const inputText = document.getElementById("inputText");
  const outputText = document.getElementById("outputText");
  const detectBadge = document.getElementById("detectBadge");
  const outputLabel = document.getElementById("outputLabel");
  const translationNotice = document.getElementById("translationNotice");
  const modeButtons = Array.from(document.querySelectorAll(".mode-btn"));

  const playBtn = document.getElementById("playBtn");
  const playBtnLabel = document.getElementById("playBtnLabel");
  const stopBtn = document.getElementById("stopBtn");
  const exportWavBtn = document.getElementById("exportWavBtn");
  const exportBtnLabel = document.getElementById("exportBtnLabel");
  const blinkLight = document.getElementById("blinkLight");
  const statusText = document.getElementById("statusText");

  const clearBtn = document.getElementById("clearBtn");
  const copyBtn = document.getElementById("copyBtn");
  const saveBtn = document.getElementById("saveBtn");
  const themeToggle = document.getElementById("themeToggle");
  const themeBtnText = document.getElementById("themeBtnText");
  const themeColorMeta = document.getElementById("themeColorMeta");
  const searchDict = document.getElementById("searchDict");
  const cheatGrid = document.getElementById("cheatGrid");
  const tabButtons = Array.from(document.querySelectorAll(".tab-btn"));
  const historyList = document.getElementById("historyList");
  const clearHistoryBtn = document.getElementById("clearHistoryBtn");

  const wpmSlider = document.getElementById("wpmSlider");
  const wpmVal = document.getElementById("wpmVal");
  const freqSlider = document.getElementById("freqSlider");
  const freqVal = document.getElementById("freqVal");
  const volSlider = document.getElementById("volSlider");
  const volVal = document.getElementById("volVal");

  const toastEl = document.getElementById("toast");
  const toastMsgEl = document.getElementById("toastMsg");

  // --- Application State ---
  let selectedMode = "auto"; // 'auto' | 'text' | 'morse'
  let resolvedInputMode = "text"; // 'text' | 'morse'
  let currentTranslation = "";
  let history = [];

  let audioCtx = null;
  let masterGain = null;
  let activeNodes = [];
  let ledAnimationFrameId = null;
  let finishTimeoutId = null;
  let playbackSessionId = 0;
  let isPlaying = false;
  let isExporting = false;
  let toastTimeoutId = null;
  let wavWorker = null;
  let wavWorkerUnsupported = false;
  let wavJobSeq = 0;
  let pendingWavJob = null;

  // --- Safe Storage Helpers ---
  function safeGetStorage(key) {
    try {
      return window.localStorage.getItem(key);
    } catch (_err) {
      return null;
    }
  }

  function safeSetStorage(key, value) {
    try {
      window.localStorage.setItem(key, value);
      return true;
    } catch (_err) {
      return false;
    }
  }

  function safeRemoveStorage(key) {
    try {
      window.localStorage.removeItem(key);
      return true;
    } catch (_err) {
      return false;
    }
  }

  // --- Safe Clipboard Helper ---
  async function copyTextToClipboard(text) {
    if (navigator.clipboard && typeof navigator.clipboard.writeText === "function") {
      try {
        await navigator.clipboard.writeText(text);
        return true;
      } catch (_err) {
        // Fall through to legacy fallback
      }
    }

    const helper = document.createElement("textarea");
    helper.value = text;
    helper.setAttribute("readonly", "");
    helper.style.position = "fixed";
    helper.style.top = "-9999px";
    helper.style.left = "-9999px";
    document.body.appendChild(helper);
    helper.select();
    let copied = false;
    try {
      copied = document.execCommand("copy");
    } catch (_err) {
      copied = false;
    }
    helper.remove();
    return copied;
  }

  // --- SVG Icon Builder (no innerHTML) ---
  function createSvgIcon(paths, className = "icon") {
    const svgNS = "http://www.w3.org/2000/svg";
    const svg = document.createElementNS(svgNS, "svg");
    svg.setAttribute("class", className);
    svg.setAttribute("viewBox", "0 0 24 24");
    svg.setAttribute("fill", "none");
    svg.setAttribute("stroke", "currentColor");
    svg.setAttribute("stroke-width", "2");
    svg.setAttribute("stroke-linecap", "round");
    svg.setAttribute("stroke-linejoin", "round");
    svg.setAttribute("aria-hidden", "true");

    for (const def of paths) {
      const el = document.createElementNS(svgNS, def.tag);
      for (const [attr, val] of Object.entries(def.attrs)) {
        el.setAttribute(attr, val);
      }
      svg.appendChild(el);
    }
    return svg;
  }

  function createCopyIcon() {
    return createSvgIcon([
      { tag: "rect", attrs: { width: "14", height: "14", x: "8", y: "8", rx: "2", ry: "2" } },
      { tag: "path", attrs: { d: "M4 16c-1.1 0-2-.9-2-2V4c0-1.1.9-2 2-2h10c1.1 0 2 .9 2 2" } }
    ]);
  }

  function createTrashIcon() {
    return createSvgIcon([
      { tag: "path", attrs: { d: "M3 6h18" } },
      { tag: "path", attrs: { d: "M19 6v14c0 1-1 2-2 2H7c-1 0-2-1-2-2V6" } },
      { tag: "path", attrs: { d: "M8 6V4c0-1 1-2 2-2h4c1 0 2 1 2 2v2" } }
    ]);
  }

  // --- Toast Notification ---
  function showToast(message) {
    toastMsgEl.textContent = message;
    toastEl.classList.add("visible");
    if (toastTimeoutId !== null) {
      clearTimeout(toastTimeoutId);
    }
    toastTimeoutId = setTimeout(() => {
      toastEl.classList.remove("visible");
      toastTimeoutId = null;
    }, 2400);
  }

  // --- Notice Banner Helper ---
  function setNotice(message, type = "warn", action = null) {
    if (!message) {
      translationNotice.hidden = true;
      translationNotice.replaceChildren();
      translationNotice.className = "translation-notice";
      return;
    }
    translationNotice.hidden = false;
    translationNotice.className = type === "info" ? "translation-notice info" : "translation-notice";

    const textSpan = document.createElement("span");
    textSpan.textContent = message;
    if (action && typeof action.label === "string" && typeof action.onClick === "function") {
      const actionBtn = document.createElement("button");
      actionBtn.type = "button";
      actionBtn.className = "notice-action-btn";
      actionBtn.textContent = action.label;
      actionBtn.addEventListener("click", action.onClick);
      translationNotice.replaceChildren(textSpan, actionBtn);
    } else {
      translationNotice.replaceChildren(textSpan);
    }
  }

  function setPlaceholderOutput(message = "Start typing to see live conversion...") {
    const span = document.createElement("span");
    span.className = "output-placeholder";
    span.textContent = message;
    outputText.replaceChildren(span);
  }

  // --- Mode Management & Translation Engine ---
  function setInputMode(mode) {
    if (mode !== "auto" && mode !== "text" && mode !== "morse") return;
    selectedMode = mode;
    modeButtons.forEach(btn => {
      const isSelected = btn.dataset.mode === mode;
      btn.classList.toggle("active", isSelected);
      btn.setAttribute("aria-pressed", String(isSelected));
    });
    runTranslation();
  }

  modeButtons.forEach(btn => {
    btn.addEventListener("click", () => setInputMode(btn.dataset.mode));
  });

  function runTranslation() {
    const rawInput = inputText.value;

    if (!rawInput.trim()) {
      setPlaceholderOutput();
      currentTranslation = "";
      if (selectedMode === "text") {
        resolvedInputMode = "text";
        detectBadge.textContent = "Locked: Text → Morse";
        outputLabel.textContent = "Morse Code Output";
      } else if (selectedMode === "morse") {
        resolvedInputMode = "morse";
        detectBadge.textContent = "Locked: Morse → Text";
        outputLabel.textContent = "Decoded English Text";
      } else {
        resolvedInputMode = "text";
        detectBadge.textContent = "Auto-Detecting";
        outputLabel.textContent = "Morse Code Output";
      }
      setNotice("");
      return;
    }

    if (selectedMode === "text") {
      resolvedInputMode = "text";
    } else if (selectedMode === "morse") {
      resolvedInputMode = "morse";
    } else {
      resolvedInputMode = isMorse(rawInput) ? "morse" : "text";
    }

    if (resolvedInputMode === "morse") {
      const result = translateMorseDetailed(rawInput);
      currentTranslation = result.output;
      detectBadge.textContent = selectedMode === "auto"
        ? "Detected: Morse Code"
        : "Locked: Morse → Text";
      outputLabel.textContent = "Decoded English Text";

      if (result.output) {
        outputText.textContent = result.output;
      } else {
        setPlaceholderOutput("Only word separators (/) entered — add . or - to decode.");
      }

      if (result.hasInvalid) {
        const preview = result.invalidGroups.slice(0, 5).join(", ");
        const suffix = result.invalidGroups.length > 5 ? " ..." : "";
        setNotice(`Unrecognized Morse group(s) decoded as ?: ${preview}${suffix}`);
      } else if (selectedMode === "auto") {
        setNotice(
          "Detected Morse symbols (. - /). Treating input as Morse code.",
          "info",
          {
            label: "Use Text → Morse",
            onClick: () => setInputMode("text")
          }
        );
      } else {
        setNotice("");
      }
    } else {
      const result = translateTextDetailed(rawInput);
      currentTranslation = result.output;
      detectBadge.textContent = selectedMode === "auto"
        ? "Detected: Text"
        : "Locked: Text → Morse";
      outputLabel.textContent = "Morse Code Output";
      outputText.textContent = result.output;

      if (result.hasUnsupported) {
        const preview = result.unsupported.slice(0, 8).join(" ");
        const suffix = result.unsupported.length > 8 ? " ..." : "";
        setNotice(`Unsupported character(s) marked with \uFFFD (skipped in audio): ${preview}${suffix}`);
      } else {
        setNotice("");
      }
    }
  }

  inputText.addEventListener("input", runTranslation);

  // --- Web Audio Synthesis Engine ---
  function getActiveMorseString() {
    if (resolvedInputMode === "text") {
      return currentTranslation;
    }
    return inputText.value.trim();
  }

  function clearPlaybackVisuals(reason = "idle") {
    if (ledAnimationFrameId !== null) {
      cancelAnimationFrame(ledAnimationFrameId);
      ledAnimationFrameId = null;
    }
    if (finishTimeoutId !== null) {
      clearTimeout(finishTimeoutId);
      finishTimeoutId = null;
    }
    blinkLight.classList.remove("active");
    isPlaying = false;
    stopBtn.disabled = true;
    playBtnLabel.textContent = reason === "completed" ? "Replay" : "Play Audio";
    playBtn.setAttribute("aria-pressed", "false");
  }

  function releaseActiveAudioNodes() {
    if (masterGain && audioCtx && audioCtx.state === "running") {
      try {
        const now = audioCtx.currentTime;
        masterGain.gain.cancelScheduledValues(now);
        masterGain.gain.setValueAtTime(masterGain.gain.value, now);
        masterGain.gain.linearRampToValueAtTime(0, now + 0.008);
      } catch (_err) {
        // Ignore ramp errors on closing context
      }
    }

    const nodesToStop = activeNodes;
    activeNodes = [];
    nodesToStop.forEach(({ osc, gainNode }) => {
      try {
        osc.onended = null;
        osc.stop(audioCtx ? audioCtx.currentTime + 0.01 : 0);
      } catch (_err) {
        // Ignore already-stopped oscillators
      }
      setTimeout(() => {
        try { osc.disconnect(); } catch (_err) {}
        try { gainNode.disconnect(); } catch (_err) {}
      }, 25);
    });
    masterGain = null;
  }

  function stopAudio(options = {}) {
    const { silentStatus = false, reason = "stopped" } = options;
    playbackSessionId += 1;
    clearPlaybackVisuals(reason);
    releaseActiveAudioNodes();
    if (!silentStatus && !isExporting) {
      if (reason === "completed") statusText.textContent = "Completed";
      else if (reason === "stopped") statusText.textContent = "Stopped";
      else statusText.textContent = "Idle";
    }
  }

  async function ensureAudioContext() {
    const AudioContextClass = window.AudioContext || window.webkitAudioContext;
    if (!AudioContextClass) {
      return null;
    }
    if (!audioCtx || audioCtx.state === "closed") {
      audioCtx = new AudioContextClass();
    }
    if (audioCtx.state === "suspended") {
      await audioCtx.resume();
    }
    return audioCtx;
  }

  function startLedSyncLoop(ctx, startTime, timeline, totalDuration, sessionId) {
    let eventIdx = 0;

    function tick() {
      if (sessionId !== playbackSessionId || !isPlaying) return;

      const elapsed = ctx.currentTime - startTime;
      if (elapsed >= totalDuration) {
        stopAudio({ reason: "completed" });
        return;
      }

      while (
        eventIdx < timeline.length &&
        elapsed >= timeline[eventIdx].time + timeline[eventIdx].duration
      ) {
        eventIdx += 1;
      }

      const active =
        eventIdx < timeline.length &&
        elapsed >= timeline[eventIdx].time &&
        elapsed < timeline[eventIdx].time + timeline[eventIdx].duration;

      blinkLight.classList.toggle("active", active);
      ledAnimationFrameId = requestAnimationFrame(tick);
    }

    ledAnimationFrameId = requestAnimationFrame(tick);
  }

  async function playMorseCode() {
    stopAudio({ silentStatus: true, reason: "idle" });
    const sessionId = ++playbackSessionId;

    const morse = getActiveMorseString();
    if (!morse) {
      statusText.textContent = "Idle";
      showToast("Please type something to translate and play!");
      return;
    }

    const wpm = Number(wpmSlider.value);
    const frequency = Number(freqSlider.value);
    const volume = Number(volSlider.value) / 100;

    let timelineData;
    try {
      timelineData = getMorseTimeline(morse, wpm);
    } catch (err) {
      statusText.textContent = "Idle";
      showToast(err.message || "Invalid playback settings.");
      return;
    }

    const { timeline, totalDuration } = timelineData;
    if (timeline.length === 0) {
      statusText.textContent = "Idle";
      showToast("No valid Morse symbols (. or -) to play.");
      return;
    }

    stopBtn.disabled = false;
    statusText.textContent = "Initializing audio...";
    let ctx;
    try {
      ctx = await ensureAudioContext();
    } catch (_err) {
      ctx = null;
    }

    if (sessionId !== playbackSessionId) return;

    if (!ctx) {
      stopBtn.disabled = true;
      statusText.textContent = "Audio unsupported";
      showToast("Web Audio API is unavailable in this browser.");
      return;
    }

    const startTime = ctx.currentTime + 0.025;
    const gainMaster = ctx.createGain();
    gainMaster.gain.setValueAtTime(volume * 0.25, ctx.currentTime);
    gainMaster.connect(ctx.destination);
    masterGain = gainMaster;

    isPlaying = true;
    playBtnLabel.textContent = "Replay";
    playBtn.setAttribute("aria-pressed", "true");
    statusText.textContent = volume === 0 ? "Playing (Muted)..." : "Playing — Transmitting...";

    for (const event of timeline) {
      const osc = ctx.createOscillator();
      const gainNode = ctx.createGain();

      osc.type = "sine";
      osc.frequency.setValueAtTime(frequency, startTime + event.time);

      const ramp = Math.min(0.005, event.duration * 0.25);
      const t0 = startTime + event.time;
      const t1 = t0 + event.duration;

      gainNode.gain.setValueAtTime(0, t0);
      gainNode.gain.linearRampToValueAtTime(1, t0 + ramp);
      gainNode.gain.setValueAtTime(1, Math.max(t0 + ramp, t1 - ramp));
      gainNode.gain.linearRampToValueAtTime(0, t1);

      osc.connect(gainNode);
      gainNode.connect(gainMaster);

      const entry = { osc, gainNode };
      osc.onended = () => {
        const idx = activeNodes.indexOf(entry);
        if (idx !== -1) activeNodes.splice(idx, 1);
        try { osc.disconnect(); } catch (_err) {}
        try { gainNode.disconnect(); } catch (_err) {}
      };

      osc.start(t0);
      osc.stop(t1 + 0.002);
      activeNodes.push(entry);
    }

    startLedSyncLoop(ctx, startTime, timeline, totalDuration, sessionId);

    finishTimeoutId = setTimeout(() => {
      if (sessionId === playbackSessionId) {
        stopAudio({ reason: "completed" });
      }
    }, Math.ceil((totalDuration + 0.08) * 1000));
  }

  playBtn.addEventListener("click", playMorseCode);
  stopBtn.addEventListener("click", () => stopAudio({ reason: "stopped" }));

  // --- WAV Exporter (Web Worker + Fallback) ---
  function terminateWavWorker(reasonMessage = "") {
    if (wavWorker) {
      try {
        wavWorker.terminate();
      } catch (_err) {
        // Ignore terminate errors
      }
      wavWorker = null;
    }
    if (pendingWavJob) {
      const { reject } = pendingWavJob;
      pendingWavJob = null;
      if (reasonMessage) {
        reject(new Error(reasonMessage));
      }
    }
  }

  function ensureWavWorker() {
    if (wavWorkerUnsupported || typeof window.Worker !== "function") {
      return null;
    }
    if (wavWorker) return wavWorker;

    try {
      const worker = new Worker("wav-worker.js");
      worker.addEventListener("message", event => {
        const data = event.data;
        if (!data || !pendingWavJob || data.id !== pendingWavJob.id) return;

        if (data.type === "progress") {
          pendingWavJob.onProgress?.(data.percent);
          return;
        }
        if (data.type === "result") {
          const { resolve } = pendingWavJob;
          pendingWavJob = null;
          resolve(new Uint8Array(data.wavBuffer));
          return;
        }
        if (data.type === "error") {
          const { reject } = pendingWavJob;
          pendingWavJob = null;
          reject(new Error(data.message || "WAV synthesis failed."));
        }
      });

      worker.addEventListener("error", event => {
        const job = pendingWavJob;
        pendingWavJob = null;
        wavWorkerUnsupported = true;
        terminateWavWorker();
        if (job) {
          const err = new Error(event?.message || "WAV worker failed.");
          err.workerInitOrRuntimeFailure = true;
          job.reject(err);
        }
      });

      worker.addEventListener("messageerror", () => {
        const job = pendingWavJob;
        pendingWavJob = null;
        terminateWavWorker();
        if (job) {
          const err = new Error("WAV worker returned unreadable data.");
          err.workerInitOrRuntimeFailure = true;
          job.reject(err);
        }
      });

      wavWorker = worker;
      return wavWorker;
    } catch (_err) {
      wavWorkerUnsupported = true;
      return null;
    }
  }

  function synthesizeWavBytesInWorker(payload, onProgress) {
    const worker = ensureWavWorker();
    if (!worker) return null;

    const jobId = ++wavJobSeq;
    return new Promise((resolve, reject) => {
      pendingWavJob = { id: jobId, resolve, reject, onProgress };
      try {
        worker.postMessage({ id: jobId, ...payload });
      } catch (err) {
        pendingWavJob = null;
        terminateWavWorker();
        reject(err);
      }
    });
  }

  async function generateWavBytes(timeline, totalDuration, options, onProgress) {
    const payload = {
      timeline,
      totalDuration,
      sampleRate: options.sampleRate,
      frequency: options.frequency,
      volume: options.volume
    };

    const workerPromise = synthesizeWavBytesInWorker(payload, onProgress);
    if (workerPromise) {
      try {
        return await workerPromise;
      } catch (err) {
        // Fall back to main-thread synthesis only if the Worker itself failed to load/run
        if (!err || !err.workerInitOrRuntimeFailure) {
          throw err;
        }
      }
    }

    // Fallback when Web Worker is unavailable or blocked (e.g., restricted context)
    await new Promise(resolve => setTimeout(resolve, 0));
    const samples = renderMorsePcm(timeline, totalDuration, {
      ...options,
      onProgress
    });
    return encodeWavPcm16(samples, options.sampleRate);
  }

  async function exportMorseWav() {
    if (isExporting) return;

    const morse = getActiveMorseString();
    if (!morse) {
      showToast("Please type something to export!");
      return;
    }

    const wpm = Number(wpmSlider.value);
    const frequency = Number(freqSlider.value);
    const volume = Number(volSlider.value) / 100;

    if (volume <= 0) {
      showToast("Volume is 0% — increase volume to export audible WAV.");
      return;
    }

    let timelineData;
    try {
      timelineData = getMorseTimeline(morse, wpm);
    } catch (err) {
      showToast(err.message || "Invalid Morse settings.");
      return;
    }

    const { timeline, totalDuration } = timelineData;
    if (timeline.length === 0) {
      showToast("No valid Morse symbols (. or -) to export.");
      return;
    }

    isExporting = true;
    exportWavBtn.disabled = true;
    exportBtnLabel.textContent = "Generating...";
    statusText.textContent = "Generating WAV...";

    try {
      const wavBytes = await generateWavBytes(
        timeline,
        totalDuration,
        { sampleRate: 44100, frequency, volume },
        percent => {
          if (isExporting) {
            statusText.textContent = `Generating WAV (${percent}%)...`;
          }
        }
      );
      const wavBlob = new Blob([wavBytes], { type: "audio/wav" });

      const url = URL.createObjectURL(wavBlob);
      const link = document.createElement("a");
      link.style.display = "none";
      link.href = url;
      link.download = `morseflix_${Date.now()}.wav`;
      document.body.appendChild(link);
      link.click();

      setTimeout(() => {
        link.remove();
        URL.revokeObjectURL(url);
      }, 1500);

      showToast("WAV downloaded successfully!");
      statusText.textContent = isPlaying ? "Playing — Transmitting..." : "Idle";
    } catch (err) {
      statusText.textContent = "Export failed";
      showToast(err && err.message ? err.message : "Failed to generate WAV.");
    } finally {
      isExporting = false;
      exportWavBtn.disabled = false;
      exportBtnLabel.textContent = "Download WAV";
    }
  }

  exportWavBtn.addEventListener("click", exportMorseWav);

  // --- Workspace Actions ---
  clearBtn.addEventListener("click", () => {
    inputText.value = "";
    stopAudio({ reason: "idle" });
    runTranslation();
    inputText.focus();
    showToast("Workspace cleared!");
  });

  copyBtn.addEventListener("click", async () => {
    if (!currentTranslation) {
      showToast("Nothing to copy!");
      return;
    }
    const ok = await copyTextToClipboard(currentTranslation);
    showToast(ok ? "Copied to clipboard!" : "Copy failed — please copy manually.");
  });

  // --- History Management ---
  function loadHistoryFromStorage() {
    const raw = safeGetStorage(HISTORY_KEY);
    const cleaned = sanitizeHistory(raw);
    if (raw !== null && cleaned.length === 0) {
      // Clean up malformed or empty storage payloads
      safeRemoveStorage(HISTORY_KEY);
    }
    history = cleaned;
  }

  function persistHistory() {
    const ok = safeSetStorage(HISTORY_KEY, JSON.stringify(history));
    if (!ok) {
      showToast("Saved in session (browser storage unavailable).");
    }
  }

  function loadHistoryItem(idx) {
    const item = history[idx];
    if (!item) return;
    if (item.mode === "auto" || item.mode === "text" || item.mode === "morse") {
      selectedMode = item.mode;
      modeButtons.forEach(btn => {
        const isSelected = btn.dataset.mode === selectedMode;
        btn.classList.toggle("active", isSelected);
        btn.setAttribute("aria-pressed", String(isSelected));
      });
    }
    inputText.value = item.orig;
    runTranslation();
    showToast("Loaded into workspace!");
  }

  async function copyHistoryItem(idx) {
    const item = history[idx];
    if (!item) return;
    const ok = await copyTextToClipboard(item.trans);
    showToast(ok ? "Copied saved translation!" : "Copy failed.");
  }

  function deleteHistoryItem(idx) {
    if (idx < 0 || idx >= history.length) return;
    history.splice(idx, 1);
    persistHistory();
    renderHistory();
    showToast("Deleted log entry.");
  }

  function renderHistory() {
    historyList.replaceChildren();
    if (history.length === 0) {
      const emptyState = document.createElement("div");
      emptyState.className = "no-history";
      emptyState.textContent = "No saved translations.";
      historyList.appendChild(emptyState);
      return;
    }

    history.forEach((item, idx) => {
      const row = document.createElement("div");
      row.className = "history-item";

      const loadButton = document.createElement("button");
      loadButton.type = "button";
      loadButton.className = "history-text";
      loadButton.setAttribute("aria-label", `Load saved translation: ${item.orig}`);

      const original = document.createElement("span");
      original.className = "history-orig";
      original.textContent = item.orig;

      const translated = document.createElement("span");
      translated.className = "history-trans";
      translated.textContent = item.trans;

      loadButton.append(original, translated);
      loadButton.addEventListener("click", () => loadHistoryItem(idx));

      const actions = document.createElement("div");
      actions.className = "history-actions";

      const copyButton = document.createElement("button");
      copyButton.className = "history-btn";
      copyButton.type = "button";
      copyButton.title = "Copy translation";
      copyButton.setAttribute("aria-label", `Copy translation for ${item.orig}`);
      copyButton.appendChild(createCopyIcon());
      copyButton.addEventListener("click", () => copyHistoryItem(idx));

      const deleteButton = document.createElement("button");
      deleteButton.className = "history-btn";
      deleteButton.type = "button";
      deleteButton.title = "Delete entry";
      deleteButton.setAttribute("aria-label", `Delete saved translation ${item.orig}`);
      deleteButton.appendChild(createTrashIcon());
      deleteButton.addEventListener("click", () => deleteHistoryItem(idx));

      actions.append(copyButton, deleteButton);
      row.append(loadButton, actions);
      historyList.appendChild(row);
    });
  }

  saveBtn.addEventListener("click", () => {
    const orig = inputText.value.trim();
    const trans = currentTranslation.trim();
    if (!orig || !trans) {
      showToast("Nothing to save!");
      return;
    }

    const existingIdx = history.findIndex(
      entry => entry.orig === orig && (entry.mode || selectedMode) === selectedMode
    );
    if (existingIdx === 0) {
      showToast("Already saved!");
      return;
    }
    if (existingIdx > 0) {
      history.splice(existingIdx, 1);
    }

    history.unshift({ orig, trans, mode: selectedMode });
    if (history.length > MAX_HISTORY_ITEMS) {
      history.length = MAX_HISTORY_ITEMS;
    }

    persistHistory();
    renderHistory();
    showToast("Saved to history!");
  });

  clearHistoryBtn.addEventListener("click", () => {
    if (history.length === 0) {
      showToast("History log is already empty.");
      return;
    }
    history = [];
    safeRemoveStorage(HISTORY_KEY);
    renderHistory();
    showToast("History log cleared.");
  });

  // --- Interactive Dictionary ---
  function getActiveTab() {
    const active = tabButtons.find(btn => btn.classList.contains("active"));
    return active ? active.dataset.tab : "all";
  }

  function insertCheatChar(char) {
    // Prevent inserting ".", "-", or "/" into an empty Auto box from flipping to Morse mode
    if (selectedMode === "auto" && !inputText.value.trim() && (char === "." || char === "-" || char === "/")) {
      setInputMode("text");
    }

    const start = typeof inputText.selectionStart === "number" ? inputText.selectionStart : inputText.value.length;
    const end = typeof inputText.selectionEnd === "number" ? inputText.selectionEnd : inputText.value.length;
    const text = inputText.value;

    inputText.value = text.slice(0, start) + char + text.slice(end);
    inputText.focus();
    const nextPos = start + char.length;
    inputText.setSelectionRange(nextPos, nextPos);
    runTranslation();
  }

  function renderCheatSheet(filter = "", tab = "all") {
    cheatGrid.replaceChildren();
    const normalizedFilter = filter.trim().toUpperCase();
    let matchCount = 0;

    Object.entries(morseMap).forEach(([char, code]) => {
      if (char === " ") return;

      let category = "symbols";
      if (/^[A-Z]$/.test(char)) category = "letters";
      else if (/^[0-9]$/.test(char)) category = "numbers";

      if (tab !== "all" && category !== tab) return;
      if (
        normalizedFilter &&
        !char.includes(normalizedFilter) &&
        !code.includes(filter.trim())
      ) {
        return;
      }

      matchCount += 1;
      const card = document.createElement("button");
      card.type = "button";
      card.className = "cheat-card";
      card.title = `Insert "${char}" (${code})`;
      card.setAttribute("aria-label", `Insert ${char}, Morse code ${code}`);
      card.addEventListener("click", () => insertCheatChar(char));

      const charSpan = document.createElement("span");
      charSpan.className = "cheat-char";
      charSpan.textContent = char;

      const morseSpan = document.createElement("span");
      morseSpan.className = "cheat-morse";
      morseSpan.textContent = code;

      card.append(charSpan, morseSpan);
      cheatGrid.appendChild(card);
    });

    if (matchCount === 0) {
      const empty = document.createElement("div");
      empty.className = "empty-dict";
      empty.textContent = "No matching characters found.";
      cheatGrid.appendChild(empty);
    }
  }

  searchDict.addEventListener("input", event => {
    renderCheatSheet(event.target.value, getActiveTab());
  });

  tabButtons.forEach(btn => {
    btn.addEventListener("click", () => {
      tabButtons.forEach(b => {
        b.classList.remove("active");
        b.setAttribute("aria-selected", "false");
      });
      btn.classList.add("active");
      btn.setAttribute("aria-selected", "true");
      renderCheatSheet(searchDict.value, btn.dataset.tab);
    });
  });

  // --- Theme Switcher ---
  function applyTheme(theme) {
    const normalized = normalizeTheme(theme);
    const isLight = normalized === "light";
    document.body.classList.toggle("light-mode", isLight);
    themeToggle.setAttribute("aria-pressed", String(isLight));
    themeToggle.setAttribute("aria-label", isLight ? "Switch to dark mode" : "Switch to light mode");
    if (themeBtnText) {
      themeBtnText.textContent = isLight ? "Dark Mode" : "Light Mode";
    }
    if (themeColorMeta) {
      themeColorMeta.setAttribute("content", isLight ? "#f4f4f6" : "#0a0a0a");
    }
  }

  themeToggle.addEventListener("click", () => {
    const nextTheme = document.body.classList.contains("light-mode") ? "dark" : "light";
    applyTheme(nextTheme);
    safeSetStorage(THEME_KEY, nextTheme);
    showToast(`Switched to ${nextTheme === "light" ? "Light" : "Dark"} Mode!`);
  });

  // --- Slider UI Sync ---
  wpmSlider.addEventListener("input", event => {
    wpmVal.textContent = `${event.target.value} WPM`;
  });

  freqSlider.addEventListener("input", event => {
    freqVal.textContent = `${event.target.value} Hz`;
  });

  volSlider.addEventListener("input", event => {
    volVal.textContent = `${event.target.value}%`;
    if (isPlaying && masterGain && audioCtx && audioCtx.state === "running") {
      const nextGain = (Number(event.target.value) / 100) * 0.25;
      masterGain.gain.setTargetAtTime(nextGain, audioCtx.currentTime, 0.015);
      statusText.textContent = nextGain === 0 ? "Playing (Muted)..." : "Playing — Transmitting...";
    }
  });

  // Clean up audio and worker resources on page navigation/unload
  window.addEventListener("pagehide", () => {
    stopAudio({ silentStatus: true, reason: "idle" });
    terminateWavWorker("Navigation interrupted WAV export.");
    if (audioCtx && audioCtx.state !== "closed") {
      try { audioCtx.close(); } catch (_err) {}
    }
  });

  // --- App Init ---
  applyTheme(safeGetStorage(THEME_KEY));
  loadHistoryFromStorage();
  renderHistory();
  renderCheatSheet();
  runTranslation();
})();
