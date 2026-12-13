(function (root, factory) {
  const api = factory();
  if (typeof module === "object" && module.exports) module.exports = api;
  if (root) root.MorseCore = api;
})(typeof globalThis !== "undefined" ? globalThis : this, function () {
  "use strict";

  const UNSUPPORTED_CHAR = "\uFFFD";
  const MAX_HISTORY_ITEMS = 10;
  const MAX_HISTORY_TEXT_LENGTH = 20000;
  const MAX_TIMELINE_INPUT_CHARS = 50000;
  const MAX_WAV_DURATION_SECONDS = 300; // 5 minutes max to protect browser memory

  const morseMap = Object.freeze({
    A: ".-", B: "-...", C: "-.-.", D: "-..", E: ".", F: "..-.",
    G: "--.", H: "....", I: "..", J: ".---", K: "-.-", L: ".-..",
    M: "--", N: "-.", O: "---", P: ".--.", Q: "--.-", R: ".-.",
    S: "...", T: "-", U: "..-", V: "...-", W: ".--", X: "-..-",
    Y: "-.--", Z: "--..", "1": ".----", "2": "..---", "3": "...--",
    "4": "....-", "5": ".....", "6": "-....", "7": "--...", "8": "---..",
    "9": "----.", "0": "-----",
    ".": ".-.-.-", ",": "--..--", "?": "..--..", "'": ".----.", "!": "-.-.--",
    "/": "-..-.", "(": "-.--.", ")": "-.--.-", "&": ".-...", ":": "---...",
    ";": "-.-.-.", "=": "-...-", "+": ".-.-.", "-": "-....-", "_": "..--.-",
    "\"": ".-..-.", "$": "...-..-", "@": ".--.-.", " ": "/"
  });

  const revMap = Object.freeze(
    Object.fromEntries(Object.entries(morseMap).map(([key, value]) => [value, key]))
  );

  function normalizeLineEndings(value) {
    return String(value ?? "").replace(/\r\n?/g, "\n");
  }

  function isMorse(value) {
    if (typeof value !== "string") return false;
    const trimmed = value.trim();
    if (!trimmed) return false;
    let hasSignal = false;
    for (const character of trimmed) {
      if (character === "." || character === "-") {
        hasSignal = true;
      } else if (character !== "/" && !/\s/.test(character)) {
        return false;
      }
    }
    return hasSignal;
  }

  function translateTextDetailed(value) {
    const normalized = normalizeLineEndings(value);
    const lines = normalized.split("\n");
    const unsupportedSet = new Set();
    let unsupportedCount = 0;

    const encodedLines = lines.map(line => {
      const trimmed = line.trim();
      if (!trimmed) return "";

      // Collapse runs of horizontal whitespace into a single word boundary.
      const words = trimmed.split(/[ \t]+/);
      const encodedWords = words.map(word => {
        const tokens = [];
        for (const rawChar of Array.from(word)) {
          const upperChar = rawChar.toUpperCase();
          const mapped = Object.prototype.hasOwnProperty.call(morseMap, upperChar)
            ? morseMap[upperChar]
            : null;
          if (mapped && upperChar !== " ") {
            tokens.push(mapped);
          } else {
            tokens.push(UNSUPPORTED_CHAR);
            unsupportedSet.add(rawChar);
            unsupportedCount += 1;
          }
        }
        return tokens.join(" ");
      });

      return encodedWords.join(" / ");
    });

    const output = encodedLines.join("\n");
    const unsupported = Array.from(unsupportedSet);
    return {
      output,
      unsupported,
      unsupportedCount,
      hasUnsupported: unsupported.length > 0
    };
  }

  function translateTextToMorse(value) {
    return translateTextDetailed(value).output;
  }

  function translateMorseDetailed(value) {
    const normalized = normalizeLineEndings(value);
    const lines = normalized.split("\n");
    const invalidSet = new Set();
    let invalidCount = 0;

    const decodedLines = lines.map(line => {
      const trimmed = line.trim();
      if (!trimmed) return "";

      const tokens = trimmed.split(/\s+/);
      let result = "";
      let pendingSpace = false;
      let hasWordContent = false;

      for (const token of tokens) {
        if (!token) continue;
        if (token === "/") {
          if (hasWordContent) pendingSpace = true;
          continue;
        }
        if (pendingSpace) {
          result += " ";
          pendingSpace = false;
        }
        if (Object.prototype.hasOwnProperty.call(revMap, token) && token !== "/") {
          result += revMap[token];
        } else {
          result += "?";
          invalidSet.add(token);
          invalidCount += 1;
        }
        hasWordContent = true;
      }

      return result;
    });

    const output = decodedLines.join("\n");
    const invalidGroups = Array.from(invalidSet);
    return {
      output,
      invalidGroups,
      invalidCount,
      hasInvalid: invalidGroups.length > 0
    };
  }

  function translateMorseToText(value) {
    return translateMorseDetailed(value).output;
  }

  function getTimingUnitSeconds(speed) {
    const wpm = Number(speed);
    if (!Number.isFinite(wpm) || wpm <= 0) {
      throw new RangeError("WPM must be a positive number.");
    }
    const dot = 1.2 / wpm;
    return {
      wpm,
      dot,
      dash: dot * 3,
      symbolGap: dot,
      letterGap: dot * 3,
      wordGap: dot * 7
    };
  }

  function getMorseTimeline(value, speed) {
    const { dot, dash, symbolGap, letterGap, wordGap } = getTimingUnitSeconds(speed);
    const rawString = String(value ?? "");
    if (rawString.length > MAX_TIMELINE_INPUT_CHARS) {
      throw new RangeError(`Input exceeds maximum audio length (${MAX_TIMELINE_INPUT_CHARS} characters).`);
    }
    const source = normalizeLineEndings(rawString).replace(/\n/g, " / ").trim();
    const timeline = [];

    if (!source) {
      return { timeline, totalDuration: 0 };
    }

    const tokens = source.split(/\s+/).filter(Boolean);
    let time = 0;
    let hasEmittedTone = false;
    let pendingWordGap = false;

    for (const token of tokens) {
      if (token === "/") {
        if (hasEmittedTone) pendingWordGap = true;
        continue;
      }

      const symbols = [];
      for (const ch of token) {
        if (ch === "." || ch === "-") symbols.push(ch);
      }
      if (symbols.length === 0) continue;

      if (hasEmittedTone) {
        time += pendingWordGap ? wordGap : letterGap;
      }
      pendingWordGap = false;

      symbols.forEach((symbol, index) => {
        if (index > 0) {
          time += symbolGap;
        }
        const duration = symbol === "." ? dot : dash;
        timeline.push({ time, duration, symbol });
        time += duration;
        hasEmittedTone = true;
      });
    }

    return {
      timeline,
      totalDuration: timeline.length > 0 ? time + 0.25 : 0
    };
  }

  function renderMorsePcm(timeline, totalDuration, options = {}) {
    const sampleRate = Number(options.sampleRate ?? 44100);
    const frequency = Number(options.frequency ?? 700);
    const volume = Number(options.volume ?? 0.5);
    const maxDuration = Number(options.maxDurationSeconds ?? MAX_WAV_DURATION_SECONDS);

    if (!Number.isFinite(sampleRate) || sampleRate < 8000 || sampleRate > 192000) {
      throw new RangeError("Sample rate must be between 8000 and 192000 Hz.");
    }
    if (!Number.isFinite(frequency) || frequency <= 0) {
      throw new RangeError("Frequency must be a positive number.");
    }
    if (!Number.isFinite(volume) || volume < 0 || volume > 1) {
      throw new RangeError("Volume must be between 0 and 1.");
    }
    if (!Number.isFinite(totalDuration) || totalDuration <= 0) {
      throw new RangeError("Timeline duration must be positive.");
    }
    if (totalDuration > maxDuration) {
      throw new RangeError(`Audio duration exceeds ${maxDuration} seconds limit.`);
    }

    const frameCount = Math.max(1, Math.ceil(totalDuration * sampleRate));
    const samples = new Float32Array(frameCount);
    const amplitude = volume * 0.25;
    const angularStep = (2 * Math.PI * frequency) / sampleRate;
    const maxRampSamples = Math.floor(0.005 * sampleRate);
    const onProgress = typeof options.onProgress === "function" ? options.onProgress : null;
    const progressStep = timeline.length >= 20 ? Math.max(1, Math.floor(timeline.length / 10)) : 0;

    for (let idx = 0; idx < timeline.length; idx += 1) {
      const event = timeline[idx];
      const startSample = Math.max(0, Math.floor(event.time * sampleRate));
      const endSample = Math.min(frameCount, Math.ceil((event.time + event.duration) * sampleRate));
      const length = endSample - startSample;
      if (length <= 0) continue;

      const ramp = Math.min(maxRampSamples, Math.floor(length * 0.25));
      for (let i = 0; i < length; i += 1) {
        let env = 1;
        if (ramp > 0) {
          if (i < ramp) {
            env = i / ramp;
          } else if (i >= length - ramp) {
            env = (length - 1 - i) / ramp;
          }
        }
        samples[startSample + i] = Math.sin(angularStep * i) * amplitude * env;
      }

      if (onProgress && progressStep > 0 && ((idx + 1) % progressStep === 0 || idx === timeline.length - 1)) {
        onProgress(Math.min(95, Math.round(((idx + 1) / timeline.length) * 90)));
      }
    }

    return samples;
  }

  function encodeWavPcm16(samples, sampleRate = 44100) {
    if (!(samples instanceof Float32Array || Array.isArray(samples))) {
      throw new TypeError("Samples must be a Float32Array or numeric array.");
    }
    if (!Number.isFinite(sampleRate) || sampleRate <= 0) {
      throw new RangeError("Sample rate must be a positive number.");
    }

    const numChannels = 1;
    const bitsPerSample = 16;
    const bytesPerSample = bitsPerSample / 8;
    const dataLength = samples.length * numChannels * bytesPerSample;
    const totalLength = 44 + dataLength;
    const buffer = new ArrayBuffer(totalLength);
    const view = new DataView(buffer);

    let pos = 0;
    const writeString = str => {
      for (let i = 0; i < str.length; i += 1) {
        view.setUint8(pos, str.charCodeAt(i));
        pos += 1;
      }
    };
    const writeUint32 = val => {
      view.setUint32(pos, val, true);
      pos += 4;
    };
    const writeUint16 = val => {
      view.setUint16(pos, val, true);
      pos += 2;
    };

    writeString("RIFF");
    writeUint32(totalLength - 8);
    writeString("WAVE");

    writeString("fmt ");
    writeUint32(16);
    writeUint16(1); // PCM
    writeUint16(numChannels);
    writeUint32(sampleRate);
    writeUint32(sampleRate * numChannels * bytesPerSample);
    writeUint16(numChannels * bytesPerSample);
    writeUint16(bitsPerSample);

    writeString("data");
    writeUint32(dataLength);

    for (let i = 0; i < samples.length; i += 1) {
      const clamped = Math.max(-1, Math.min(1, Number(samples[i]) || 0));
      const int16 = clamped < 0 ? Math.round(clamped * 0x8000) : Math.round(clamped * 0x7FFF);
      view.setInt16(pos, int16, true);
      pos += 2;
    }

    return new Uint8Array(buffer);
  }

  function sanitizeHistory(raw) {
    let parsed = raw;
    if (typeof raw === "string") {
      try {
        parsed = JSON.parse(raw);
      } catch (_err) {
        return [];
      }
    }
    if (!Array.isArray(parsed)) return [];

    const seen = new Set();
    const cleaned = [];

    for (const item of parsed) {
      if (!item || typeof item !== "object") continue;
      if (typeof item.orig !== "string" || typeof item.trans !== "string") continue;

      const orig = item.orig.trim();
      const trans = item.trans.trim();
      if (!orig || !trans) continue;
      if (orig.length > MAX_HISTORY_TEXT_LENGTH || trans.length > MAX_HISTORY_TEXT_LENGTH) continue;

      const mode =
        item.mode === "auto" || item.mode === "morse" || item.mode === "text"
          ? item.mode
          : undefined;
      const key = `${mode || "auto"}:${orig}`;
      if (seen.has(key)) continue;
      seen.add(key);

      const entry = { orig, trans };
      if (mode) entry.mode = mode;
      cleaned.push(entry);

      if (cleaned.length >= MAX_HISTORY_ITEMS) break;
    }

    return cleaned;
  }

  function normalizeTheme(value) {
    return value === "light" ? "light" : "dark";
  }

  return Object.freeze({
    UNSUPPORTED_CHAR,
    MAX_HISTORY_ITEMS,
    MAX_TIMELINE_INPUT_CHARS,
    MAX_WAV_DURATION_SECONDS,
    morseMap,
    revMap,
    isMorse,
    translateTextDetailed,
    translateTextToMorse,
    translateMorseDetailed,
    translateMorseToText,
    getTimingUnitSeconds,
    getMorseTimeline,
    renderMorsePcm,
    encodeWavPcm16,
    sanitizeHistory,
    normalizeTheme
  });
});
