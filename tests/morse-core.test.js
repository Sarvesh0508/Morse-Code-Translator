const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const core = require("../morse-core");

test("supports every letter A-Z, digit 0-9, and standard punctuation in round-trip", () => {
  const entries = Object.entries(core.morseMap).filter(([char]) => char !== " ");
  assert.equal(entries.length, 54);

  for (const [char, code] of entries) {
    assert.equal(core.translateTextToMorse(char), code, `Failed encoding ${char}`);
    assert.equal(core.translateTextToMorse(char.toLowerCase()), code, `Failed encoding lowercase ${char}`);
    assert.equal(core.translateMorseToText(code), char, `Failed decoding ${code}`);
  }
});

test("encodes required phrases and case-insensitive text", () => {
  assert.equal(core.translateTextToMorse("SOS"), "... --- ...");
  assert.equal(core.translateTextToMorse("sos"), "... --- ...");
  assert.equal(core.translateTextToMorse("HELLO WORLD"), ".... . .-.. .-.. --- / .-- --- .-. .-.. -..");
  assert.equal(core.translateTextToMorse("GOOD MORNING"), "--. --- --- -.. / -- --- .-. -. .. -. --.");
  assert.equal(core.translateTextToMorse("1234567890"), ".---- ..--- ...-- ....- ..... -.... --... ---.. ----. -----");
  assert.equal(core.translateTextToMorse("A1?"), ".- .---- ..--..");
});

test("handles multiple spaces, leading/trailing spaces, and newlines consistently", () => {
  assert.equal(
    core.translateTextToMorse("HELLO  WORLD"),
    ".... . .-.. .-.. --- / .-- --- .-. .-.. -.."
  );
  assert.equal(
    core.translateTextToMorse("   HELLO   WORLD   "),
    ".... . .-.. .-.. --- / .-- --- .-. .-.. -.."
  );
  assert.equal(
    core.translateTextToMorse("HELLO\nWORLD"),
    ".... . .-.. .-.. ---\n.-- --- .-. .-.. -.."
  );
  assert.equal(
    core.translateTextToMorse("HELLO\r\n\r\nWORLD"),
    ".... . .-.. .-.. ---\n\n.-- --- .-. .-.. -.."
  );
  assert.equal(core.translateTextToMorse(""), "");
  assert.equal(core.translateTextToMorse("   \n  "), "\n");
});

test("decodes Morse with word separators, spaces, and newlines cleanly", () => {
  assert.equal(core.translateMorseToText("... --- ..."), "SOS");
  assert.equal(core.translateMorseToText(".... .. / - .... . .-. ."), "HI THERE");
  assert.equal(core.translateMorseToText(".... .. / / - .... . .-. ."), "HI THERE");
  assert.equal(core.translateMorseToText("  ... --- ...  "), "SOS");
  assert.equal(core.translateMorseToText(".-\n-..."), "A\nB");
  assert.equal(core.translateMorseToText(".-\r\n\r\n-..."), "A\n\nB");
  assert.equal(core.translateMorseToText(""), "");
  assert.equal(core.translateMorseToText("   "), "");
  assert.equal(core.translateMorseToText("/"), "");
});

test("round-trips multi-word and multi-line supported strings", () => {
  const samples = [
    "SOS",
    "HELLO WORLD",
    "1234567890",
    "A1?",
    "GOOD MORNING",
    "LINE ONE\nLINE TWO\nTEST: (A+B) = $5!"
  ];

  for (const sample of samples) {
    const morse = core.translateTextToMorse(sample);
    const decoded = core.translateMorseToText(morse);
    assert.equal(decoded, sample);
  }
});

test("does not silently drop unsupported characters or crash on invalid Morse groups", () => {
  const textResult = core.translateTextDetailed("A#B 🎬");
  assert.equal(textResult.hasUnsupported, true);
  assert.deepEqual(textResult.unsupported, ["#", "🎬"]);
  assert.equal(textResult.unsupportedCount, 2);
  assert.equal(textResult.output, `.- ${core.UNSUPPORTED_CHAR} -... / ${core.UNSUPPORTED_CHAR}`);
  assert.notEqual(core.translateTextToMorse("A#B"), core.translateTextToMorse("AB"));

  const morseResult = core.translateMorseDetailed(".- ........ -...");
  assert.equal(morseResult.hasInvalid, true);
  assert.deepEqual(morseResult.invalidGroups, ["........"]);
  assert.equal(morseResult.output, "A?B");
});

test("detects Morse vs text reliably and handles empty/ambiguous inputs", () => {
  assert.equal(core.isMorse("... --- ..."), true);
  assert.equal(core.isMorse(".- / -..."), true);
  assert.equal(core.isMorse("-"), true);
  assert.equal(core.isMorse("."), true);
  assert.equal(core.isMorse(""), false);
  assert.equal(core.isMorse("   \n\t  "), false);
  assert.equal(core.isMorse("/"), false);
  assert.equal(core.isMorse("/ /"), false);
  assert.equal(core.isMorse("HELLO"), false);
  assert.equal(core.isMorse("... a"), false);
});

test("calculates WPM timing units accurately across slow, normal, and fast speeds", () => {
  const t10 = core.getTimingUnitSeconds(10);
  assert.ok(Math.abs(t10.dot - 0.12) < 1e-9);
  assert.ok(Math.abs(t10.dash - 0.36) < 1e-9);
  assert.ok(Math.abs(t10.wordGap - 0.84) < 1e-9);

  const t20 = core.getTimingUnitSeconds(20);
  assert.ok(Math.abs(t20.dot - 0.06) < 1e-9);
  assert.ok(Math.abs(t20.dash - 0.18) < 1e-9);
  assert.ok(Math.abs(t20.symbolGap - 0.06) < 1e-9);
  assert.ok(Math.abs(t20.letterGap - 0.18) < 1e-9);
  assert.ok(Math.abs(t20.wordGap - 0.42) < 1e-9);

  const t45 = core.getTimingUnitSeconds(45);
  assert.ok(Math.abs(t45.dot - 1.2 / 45) < 1e-9);
  assert.ok(Math.abs(t45.dash - (1.2 / 45) * 3) < 1e-9);

  // Ultra-fast speed PCM rendering clamps ramp without error
  const fastTimeline = core.getMorseTimeline(".-", 150);
  const fastPcm = core.renderMorsePcm(fastTimeline.timeline, fastTimeline.totalDuration, {
    sampleRate: 44100,
    frequency: 800,
    volume: 0.5
  });
  assert.ok(fastPcm.length > 0);
});

test("rejects oversized timeline input safely", () => {
  const huge = ".".repeat(core.MAX_TIMELINE_INPUT_CHARS + 1);
  assert.throws(() => core.getMorseTimeline(huge, 20), RangeError);
});

test("generates exact intra-character, letter, and 7-dot word gaps in timeline", () => {
  // Intra-character: ". -" (1 dot gap)
  const intra = core.getMorseTimeline(".-", 20);
  assert.equal(intra.timeline.length, 2);
  assert.ok(Math.abs(intra.timeline[0].time - 0) < 1e-9);
  assert.ok(Math.abs(intra.timeline[0].duration - 0.06) < 1e-9);
  assert.ok(Math.abs(intra.timeline[1].time - 0.12) < 1e-9); // 0.06 tone + 0.06 symbol gap
  assert.ok(Math.abs(intra.timeline[1].duration - 0.18) < 1e-9);

  // Inter-letter: ". ." (3 dots = 0.18s gap)
  const letter = core.getMorseTimeline(". .", 20);
  assert.equal(letter.timeline.length, 2);
  assert.ok(Math.abs(letter.timeline[1].time - (0.06 + 0.18)) < 1e-9);

  // Inter-word: ". / ." (7 dots = 0.42s gap)
  const word = core.getMorseTimeline(". / .", 20);
  assert.equal(word.timeline.length, 2);
  assert.ok(Math.abs(word.timeline[1].time - (0.06 + 0.42)) < 1e-9);
  assert.ok(word.totalDuration > word.timeline[1].time);

  // Leading/double/trailing slashes should not add phantom gaps
  const noisy = core.getMorseTimeline("/ . / / . /", 20);
  assert.deepEqual(noisy.timeline, word.timeline);

  // Empty timeline has zero duration
  const empty = core.getMorseTimeline("", 20);
  assert.equal(empty.timeline.length, 0);
  assert.equal(empty.totalDuration, 0);
});

test("rejects invalid playback speeds", () => {
  assert.throws(() => core.getMorseTimeline(".", 0), RangeError);
  assert.throws(() => core.getMorseTimeline(".", -15), RangeError);
  assert.throws(() => core.getMorseTimeline(".", "fast"), RangeError);
  assert.throws(() => core.getMorseTimeline(".", NaN), RangeError);
  assert.throws(() => core.getMorseTimeline(".", Infinity), RangeError);
});

test("renders PCM audio and generates valid 16-bit mono WAV header and samples", () => {
  const { timeline, totalDuration } = core.getMorseTimeline(". -", 20);
  const sampleRate = 44100;
  const samples = core.renderMorsePcm(timeline, totalDuration, {
    sampleRate,
    frequency: 700,
    volume: 0.8
  });

  assert.ok(samples instanceof Float32Array);
  assert.equal(samples.length, Math.ceil(totalDuration * sampleRate));

  // Verify active dot interval has audible signal and mid-gap has silence
  const dotWindow = samples.slice(Math.floor(0.01 * sampleRate), Math.floor(0.05 * sampleRate));
  const peakDotAmplitude = dotWindow.reduce((max, s) => Math.max(max, Math.abs(s)), 0);
  const midGapSample = samples[Math.floor(0.15 * sampleRate)];
  assert.ok(peakDotAmplitude > 0.15);
  assert.equal(midGapSample, 0);

  const wav = core.encodeWavPcm16(samples, sampleRate);
  assert.ok(wav instanceof Uint8Array);
  assert.equal(wav.length, 44 + samples.length * 2);

  const view = new DataView(wav.buffer);
  const ascii = (offset, len) => String.fromCharCode(...wav.slice(offset, offset + len));
  assert.equal(ascii(0, 4), "RIFF");
  assert.equal(view.getUint32(4, true), wav.length - 8);
  assert.equal(ascii(8, 4), "WAVE");
  assert.equal(ascii(12, 4), "fmt ");
  assert.equal(view.getUint32(16, true), 16); // PCM chunk size
  assert.equal(view.getUint16(20, true), 1); // PCM format
  assert.equal(view.getUint16(22, true), 1); // mono
  assert.equal(view.getUint32(24, true), sampleRate);
  assert.equal(view.getUint32(28, true), sampleRate * 2); // byte rate
  assert.equal(view.getUint16(32, true), 2); // block align
  assert.equal(view.getUint16(34, true), 16); // bits per sample
  assert.equal(ascii(36, 4), "data");
  assert.equal(view.getUint32(40, true), samples.length * 2);

  // Maximum permitted duration (300s) succeeds while >300s is rejected safely
  const maxSamples = core.renderMorsePcm(timeline, 300, { sampleRate: 8000, frequency: 700, volume: 0.5 });
  assert.equal(maxSamples.length, 300 * 8000);
  assert.throws(
    () => core.renderMorsePcm(timeline, 301, { sampleRate, frequency: 700, volume: 0.5 }),
    RangeError
  );
});

test("sanitizes history storage and normalizes theme safely", () => {
  assert.deepEqual(core.sanitizeHistory("{bad json"), []);
  assert.deepEqual(core.sanitizeHistory('{"not":"array"}'), []);
  assert.deepEqual(core.sanitizeHistory([null, { orig: 123 }, { orig: "  ", trans: "..." }]), []);

  const many = Array.from({ length: 15 }, (_, idx) => ({
    orig: `WORD ${idx}`,
    trans: `... ${idx}`,
    mode: idx % 2 === 0 ? "text" : "invalid"
  }));
  many.unshift({ orig: "WORD 0", trans: "... 0", mode: "text" }); // duplicate

  const cleaned = core.sanitizeHistory(JSON.stringify(many));
  assert.equal(cleaned.length, 10);
  assert.equal(cleaned[0].orig, "WORD 0");
  assert.equal(cleaned[0].mode, "text");
  assert.equal(cleaned[1].mode, undefined);

  assert.equal(core.normalizeTheme("light"), "light");
  assert.equal(core.normalizeTheme("dark"), "dark");
  assert.equal(core.normalizeTheme("unexpected"), "dark");
  assert.equal(core.normalizeTheme(null), "dark");
});

test("source files preserve separation of concerns and avoid unsafe patterns", () => {
  const html = fs.readFileSync(path.join(__dirname, "..", "index.html"), "utf8");
  const appJs = fs.readFileSync(path.join(__dirname, "..", "app.js"), "utf8");

  assert.match(html, /href="styles\.css"/);
  assert.match(html, /src="morse-core\.js"/);
  assert.match(appJs, /window\.MorseCore/);
  assert.doesNotMatch(appJs, /\.innerHTML\s*=/);
  assert.doesNotMatch(html + appJs, /AIza[0-9A-Za-z_-]{30,}|gh[pousr]_[A-Za-z0-9_]{20,}|sk-[A-Za-z0-9_-]{20,}/);
});
