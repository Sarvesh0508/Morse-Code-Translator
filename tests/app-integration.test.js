const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const vm = require("node:vm");
const core = require("../morse-core");

function createFakeDom(initialStorage = {}, options = {}) {
  const elementsById = new Map();
  const modeButtons = [];
  const tabButtons = [];

  function makeClassList(el) {
    const set = new Set();
    return {
      add: (...cls) => cls.forEach(c => set.add(c)),
      remove: (...cls) => cls.forEach(c => set.delete(c)),
      toggle: (c, force) => {
        if (force === undefined) {
          if (set.has(c)) { set.delete(c); return false; }
          set.add(c); return true;
        }
        if (force) set.add(c); else set.delete(c);
        return Boolean(force);
      },
      contains: c => set.has(c),
      toString: () => Array.from(set).join(" ")
    };
  }

  function makeElement(tagName, id = null, dataset = {}) {
    const listeners = new Map();
    const attrs = new Map();
    const el = {
      tagName: tagName.toUpperCase(),
      id,
      dataset: { ...dataset },
      style: {},
      children: [],
      value: "",
      textContent: "",
      hidden: false,
      disabled: false,
      selectionStart: 0,
      selectionEnd: 0,
      className: "",
      title: "",
      href: "",
      download: "",
      setAttribute: (k, v) => attrs.set(k, String(v)),
      getAttribute: k => attrs.get(k) ?? null,
      addEventListener: (type, fn) => {
        if (!listeners.has(type)) listeners.set(type, []);
        listeners.get(type).push(fn);
      },
      dispatchEvent: (event) => {
        const evt = { target: el, ...event };
        (listeners.get(evt.type) || []).forEach(fn => fn(evt));
      },
      click: () => el.dispatchEvent({ type: "click" }),
      focus: () => {},
      select: () => {},
      setSelectionRange: (s, e) => { el.selectionStart = s; el.selectionEnd = e; },
      appendChild: child => { el.children.push(child); el.textContent += child.textContent || ""; return child; },
      append: (...nodes) => { el.children.push(...nodes); el.textContent += nodes.map(n => n.textContent || "").join(""); },
      replaceChildren: (...nodes) => { el.children = [...nodes]; el.textContent = nodes.map(n => n.textContent || "").join(""); },
      remove: () => {}
    };
    el.classList = makeClassList(el);
    if (id) elementsById.set(id, el);
    return el;
  }

  const body = makeElement("body");
  const ids = [
    "inputText", "outputText", "detectBadge", "outputLabel", "translationNotice",
    "playBtn", "playBtnLabel", "stopBtn", "exportWavBtn", "exportBtnLabel",
    "blinkLight", "statusText", "clearBtn", "copyBtn", "saveBtn",
    "themeToggle", "themeBtnText", "themeColorMeta", "searchDict",
    "cheatGrid", "historyList", "clearHistoryBtn",
    "wpmSlider", "wpmVal", "freqSlider", "freqVal", "volSlider", "volVal",
    "toast", "toastMsg"
  ];
  ids.forEach(id => makeElement("div", id));
  elementsById.get("wpmSlider").value = "20";
  elementsById.get("freqSlider").value = "700";
  elementsById.get("volSlider").value = "50";
  elementsById.get("stopBtn").disabled = true;
  elementsById.get("statusText").textContent = "Idle";

  ["auto", "text", "morse"].forEach((mode, i) => {
    const b = makeElement("button", null, { mode });
    if (i === 0) b.classList.add("active");
    modeButtons.push(b);
  });

  ["all", "letters", "numbers", "symbols"].forEach((tab, i) => {
    const b = makeElement("button", null, { tab });
    if (i === 0) b.classList.add("active");
    tabButtons.push(b);
  });

  const storageMap = new Map(Object.entries(initialStorage));
  const localStorage = {
    getItem: k => (storageMap.has(k) ? storageMap.get(k) : null),
    setItem: (k, v) => storageMap.set(k, String(v)),
    removeItem: k => storageMap.delete(k)
  };

  let copiedText = "";
  let createdBlob = null;
  const document = {
    body,
    getElementById: id => elementsById.get(id) || null,
    querySelectorAll: selector => {
      if (selector === ".mode-btn") return modeButtons;
      if (selector === ".tab-btn") return tabButtons;
      return [];
    },
    createElement: tag => makeElement(tag),
    createElementNS: (_ns, tag) => makeElement(tag),
    execCommand: () => true
  };

  const windowListeners = new Map();
  const windowObj = {
    MorseCore: core,
    localStorage,
    AudioContext: options.AudioContext,
    Worker: options.Worker,
    addEventListener: (type, fn) => {
      if (!windowListeners.has(type)) windowListeners.set(type, []);
      windowListeners.get(type).push(fn);
    }
  };

  const context = {
    window: windowObj,
    document,
    Worker: options.Worker,
    navigator: {
      clipboard: {
        writeText: async text => { copiedText = text; }
      }
    },
    Blob: class FakeBlob {
      constructor(parts, opts) {
        this.parts = parts;
        this.type = opts?.type;
        createdBlob = this;
      }
    },
    URL: {
      createObjectURL: () => "blob:mock-wav",
      revokeObjectURL: () => {}
    },
    setTimeout,
    clearTimeout,
    requestAnimationFrame: () => 1,
    cancelAnimationFrame: () => {},
    console
  };
  context.globalThis = context;

  const appCode = fs.readFileSync(path.join(__dirname, "..", "app.js"), "utf8");
  vm.runInNewContext(appCode, context);

  return {
    el: id => elementsById.get(id),
    body,
    modeButtons,
    tabButtons,
    storageMap,
    getCopiedText: () => copiedText,
    getCreatedBlob: () => createdBlob,
    triggerWindowEvent: type => (windowListeners.get(type) || []).forEach(fn => fn({ type }))
  };
}

test("app translates text, Morse, handles manual mode override, and shows notices", () => {
  const dom = createFakeDom();
  const input = dom.el("inputText");
  const output = dom.el("outputText");
  const badge = dom.el("detectBadge");
  const notice = dom.el("translationNotice");

  // Auto text -> Morse
  input.value = "SOS";
  input.dispatchEvent({ type: "input" });
  assert.equal(output.textContent, "... --- ...");
  assert.equal(badge.textContent, "Detected: Text");
  assert.equal(notice.hidden, true);

  // Auto Morse -> Text shows quick override button inside notice
  input.value = ".... .. / - .... . .-. .";
  input.dispatchEvent({ type: "input" });
  assert.equal(output.textContent, "HI THERE");
  assert.equal(badge.textContent, "Detected: Morse Code");
  assert.equal(notice.children.length, 2);
  notice.children[1].click(); // quick "Use Text → Morse" button
  assert.equal(badge.textContent, "Locked: Text → Morse");

  // Manual override: Text -> Morse for "..." so punctuation can be encoded
  dom.modeButtons[1].click(); // 'text'
  input.value = "...";
  input.dispatchEvent({ type: "input" });
  assert.equal(output.textContent, ".-.-.- .-.-.- .-.-.-");
  assert.equal(badge.textContent, "Locked: Text → Morse");

  // Unsupported character notice
  input.value = "A#B";
  input.dispatchEvent({ type: "input" });
  assert.match(notice.textContent, /Unsupported character/);
  assert.equal(notice.hidden, false);
});

test("app recovers from malformed storage and supports history save, reload, delete, and clear", () => {
  const dom = createFakeDom({
    morseflix_history: "{corrupted json",
    morseflix_theme: "light"
  });

  // Theme restored on startup
  assert.equal(dom.body.classList.contains("light-mode"), true);
  assert.equal(dom.el("themeToggle").getAttribute("aria-pressed"), "true");

  // Malformed history cleared cleanly
  assert.equal(dom.el("historyList").children[0].textContent, "No saved translations.");

  // Save a translation
  const input = dom.el("inputText");
  input.value = "HELLO";
  input.dispatchEvent({ type: "input" });
  dom.el("saveBtn").click();
  assert.equal(dom.el("historyList").children.length, 1);

  // Clear workspace then reload from history
  dom.el("clearBtn").click();
  assert.equal(input.value, "");
  dom.el("historyList").children[0].children[0].click(); // loadButton
  assert.equal(input.value, "HELLO");
  assert.equal(dom.el("outputText").textContent, ".... . .-.. .-.. ---");

  // Delete entry and verify empty state
  dom.el("historyList").children[0].children[1].children[1].click(); // deleteButton
  assert.equal(dom.el("historyList").children[0].textContent, "No saved translations.");
});

test("app supports theme toggle, dictionary filtering, and WAV blob generation", async () => {
  const dom = createFakeDom();

  // Theme toggle persists
  dom.el("themeToggle").click();
  assert.equal(dom.body.classList.contains("light-mode"), true);
  assert.equal(dom.storageMap.get("morseflix_theme"), "light");

  // Dictionary tabs and empty search state
  assert.equal(dom.el("cheatGrid").children.length, 54);
  dom.tabButtons[2].click(); // numbers
  assert.equal(dom.el("cheatGrid").children.length, 10);
  dom.el("searchDict").value = "NOTFOUND";
  dom.el("searchDict").dispatchEvent({ type: "input" });
  assert.equal(dom.el("cheatGrid").children[0].textContent, "No matching characters found.");

  // WAV export creates valid audio/wav Blob
  dom.el("inputText").value = "SOS";
  dom.el("inputText").dispatchEvent({ type: "input" });
  dom.el("exportWavBtn").click();
  await new Promise(resolve => setTimeout(resolve, 30));

  const blob = dom.getCreatedBlob();
  assert.ok(blob);
  assert.equal(blob.type, "audio/wav");
  assert.ok(blob.parts[0] instanceof Uint8Array);
  assert.equal(String.fromCharCode(...blob.parts[0].slice(0, 4)), "RIFF");
});

test("app manages Playing, Stopped, Completed, and unsupported audio states cleanly", async () => {
  class MockAudioContext {
    constructor() {
      this.state = "suspended";
      this.currentTime = 0;
      this.destination = {};
    }
    async resume() {
      this.state = "running";
    }
    createGain() {
      return {
        gain: {
          value: 0,
          setValueAtTime: () => {},
          linearRampToValueAtTime: () => {},
          cancelScheduledValues: () => {},
          setTargetAtTime: () => {}
        },
        connect: () => {},
        disconnect: () => {}
      };
    }
    createOscillator() {
      return {
        type: "sine",
        frequency: { setValueAtTime: () => {} },
        connect: () => {},
        disconnect: () => {},
        start: () => {},
        stop: () => {},
        onended: null
      };
    }
    close() {
      this.state = "closed";
    }
  }

  const dom = createFakeDom({}, { AudioContext: MockAudioContext });
  assert.equal(dom.el("statusText").textContent || "Idle", "Idle");
  assert.equal(dom.el("stopBtn").disabled, true);

  dom.el("inputText").value = "E";
  dom.el("inputText").dispatchEvent({ type: "input" });
  dom.el("wpmSlider").value = "45";

  // Start playback -> transitions to Playing and enables Stop
  dom.el("playBtn").click();
  await new Promise(resolve => setTimeout(resolve, 15));
  assert.equal(dom.el("statusText").textContent, "Playing — Transmitting...");
  assert.equal(dom.el("stopBtn").disabled, false);

  // Stop playback -> transitions to Stopped and disables Stop
  dom.el("stopBtn").click();
  assert.equal(dom.el("statusText").textContent, "Stopped");
  assert.equal(dom.el("stopBtn").disabled, true);

  // Replay and let natural completion timer finish -> transitions to Completed
  dom.el("playBtn").click();
  await new Promise(resolve => setTimeout(resolve, 420));
  assert.equal(dom.el("statusText").textContent, "Completed");
  assert.equal(dom.el("stopBtn").disabled, true);

  // Unsupported browser Web Audio API
  const noAudioDom = createFakeDom();
  noAudioDom.el("inputText").value = "E";
  noAudioDom.el("inputText").dispatchEvent({ type: "input" });
  noAudioDom.el("playBtn").click();
  await new Promise(resolve => setTimeout(resolve, 10));
  assert.equal(noAudioDom.el("statusText").textContent, "Audio unsupported");
});

test("wav-worker.js matches main-thread WAV output byte-for-byte and app handles Worker + fallback + pagehide", async () => {
  // Run actual wav-worker.js in VM
  const workerListeners = new Map();
  const posted = [];
  const workerContext = {
    importScripts: () => {},
    MorseCore: core,
    self: null,
    postMessage: (msg, transfer) => posted.push({ msg, transfer }),
    addEventListener: (type, fn) => {
      if (!workerListeners.has(type)) workerListeners.set(type, []);
      workerListeners.get(type).push(fn);
    }
  };
  workerContext.self = workerContext;
  const workerCode = fs.readFileSync(path.join(__dirname, "..", "wav-worker.js"), "utf8");
  vm.runInNewContext(workerCode, workerContext);

  const { timeline, totalDuration } = core.getMorseTimeline("... --- ...", 20);
  workerListeners.get("message").forEach(fn => fn({
    data: { id: 1, timeline, totalDuration, sampleRate: 44100, frequency: 700, volume: 0.5 }
  }));

  const resultMsg = posted.find(p => p.msg.type === "result");
  assert.ok(resultMsg);
  assert.ok(resultMsg.msg.wavBuffer instanceof ArrayBuffer);
  assert.equal(resultMsg.transfer[0], resultMsg.msg.wavBuffer);

  const expectedWav = core.encodeWavPcm16(
    core.renderMorsePcm(timeline, totalDuration, { sampleRate: 44100, frequency: 700, volume: 0.5 }),
    44100
  );
  assert.deepEqual(new Uint8Array(resultMsg.msg.wavBuffer), expectedWav);

  // Worker error message handling
  posted.length = 0;
  workerListeners.get("message").forEach(fn => fn({
    data: { id: 2, timeline, totalDuration: 999, sampleRate: 44100, frequency: 700, volume: 0.5 }
  }));
  const errMsg = posted.find(p => p.msg.type === "error");
  assert.ok(errMsg);
  assert.match(errMsg.msg.message, /exceeds 300 seconds/);

  // App using Worker: repeated export clicks guarded & pagehide terminates worker
  let terminated = false;
  class FakeWorker {
    constructor() {
      this.listeners = new Map();
    }
    addEventListener(type, fn) {
      if (!this.listeners.has(type)) this.listeners.set(type, []);
      this.listeners.get(type).push(fn);
    }
    postMessage(payload) {
      setTimeout(() => {
        if (terminated) return;
        const samples = core.renderMorsePcm(payload.timeline, payload.totalDuration, payload);
        const wav = core.encodeWavPcm16(samples, payload.sampleRate);
        (this.listeners.get("message") || []).forEach(fn => fn({
          data: { type: "result", id: payload.id, wavBuffer: wav.buffer }
        }));
      }, 20);
    }
    terminate() {
      terminated = true;
    }
  }

  const workerDom = createFakeDom({}, { Worker: FakeWorker });
  workerDom.el("inputText").value = "SOS";
  workerDom.el("inputText").dispatchEvent({ type: "input" });
  workerDom.el("exportWavBtn").click();
  assert.equal(workerDom.el("exportWavBtn").disabled, true);
  // Rapid second click must be ignored while exporting
  workerDom.el("exportWavBtn").click();
  await new Promise(resolve => setTimeout(resolve, 50));
  assert.equal(workerDom.el("exportWavBtn").disabled, false);
  assert.ok(workerDom.getCreatedBlob());

  // Navigation during pagehide terminates active worker
  workerDom.triggerWindowEvent("pagehide");
  assert.equal(terminated, true);

  // Worker initialization error gracefully falls back to main-thread WAV synthesis
  class FailingWorker {
    constructor() {
      this.listeners = new Map();
    }
    addEventListener(type, fn) {
      if (!this.listeners.has(type)) this.listeners.set(type, []);
      this.listeners.get(type).push(fn);
    }
    postMessage() {
      setTimeout(() => {
        (this.listeners.get("error") || []).forEach(fn => fn({ message: "Worker failed to load" }));
      }, 5);
    }
    terminate() {}
  }

  const fallbackDom = createFakeDom({}, { Worker: FailingWorker });
  fallbackDom.el("inputText").value = "SOS";
  fallbackDom.el("inputText").dispatchEvent({ type: "input" });
  fallbackDom.el("exportWavBtn").click();
  await new Promise(resolve => setTimeout(resolve, 40));
  assert.equal(fallbackDom.el("exportWavBtn").disabled, false);
  assert.ok(fallbackDom.getCreatedBlob());
  assert.equal(fallbackDom.el("toastMsg").textContent, "WAV downloaded successfully!");
});
