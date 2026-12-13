// @ts-check
const { test, expect } = require("@playwright/test");
const fs = require("node:fs");

function attachErrorCollectors(page) {
  const errors = [];
  const failedRequests = [];

  page.on("pageerror", err => errors.push(`pageerror: ${err.message}`));
  page.on("console", msg => {
    if (msg.type() === "error") {
      errors.push(`console.error: ${msg.text()}`);
    }
  });
  page.on("response", res => {
    // Allow external Google Fonts offline fallback in isolated environments if needed, fail on local >= 400
    if (res.url().startsWith("http://127.0.0.1") && res.status() >= 400) {
      failedRequests.push(`${res.status()} ${res.url()}`);
    }
  });

  return { errors, failedRequests };
}

function parseWavHeader(buffer) {
  const view = new DataView(buffer.buffer, buffer.byteOffset, buffer.byteLength);
  const ascii = (offset, len) => buffer.slice(offset, offset + len).toString("ascii");
  const sampleRate = view.getUint32(24, true);
  const byteRate = view.getUint32(28, true);
  const dataSize = view.getUint32(40, true);

  return {
    totalBytes: buffer.length,
    riff: ascii(0, 4),
    riffSize: view.getUint32(4, true),
    wave: ascii(8, 4),
    fmt: ascii(12, 4),
    fmtSize: view.getUint32(16, true),
    audioFormat: view.getUint16(20, true),
    channels: view.getUint16(22, true),
    sampleRate,
    byteRate,
    blockAlign: view.getUint16(32, true),
    bitsPerSample: view.getUint16(34, true),
    dataTag: ascii(36, 4),
    dataSize,
    durationSeconds: dataSize / byteRate
  };
}

test.describe("MorseFlix Translation Engine", () => {
  test("translates text, Morse, multiline, repeated spaces, unsupported & Unicode chars, and manual modes", async ({ page }) => {
    const { errors, failedRequests } = attachErrorCollectors(page);
    await page.goto("/");

    const input = page.getByLabel("Source Input");
    const output = page.locator("#outputText");
    const badge = page.locator("#detectBadge");
    const notice = page.locator("#translationNotice");

    // Empty input
    await expect(badge).toHaveText("Auto-Detecting");
    await expect(output).toContainText("Start typing to see live conversion...");

    // SOS
    await input.fill("SOS");
    await expect(output).toHaveText("... --- ...");
    await expect(badge).toHaveText("Detected: Text");

    // HELLO WORLD and repeated spaces
    await input.fill("HELLO WORLD");
    await expect(output).toHaveText(".... . .-.. .-.. --- / .-- --- .-. .-.. -..");
    await input.fill("   HELLO   WORLD   ");
    await expect(output).toHaveText(".... . .-.. .-.. --- / .-- --- .-. .-.. -..");

    // Multiline text
    await input.fill("GOOD\nMORNING");
    await expect(output).toHaveText("--. --- --- -..\n-- --- .-. -. .. -. --.");

    // Unsupported ASCII & Unicode emoji
    await input.fill("A#B");
    await expect(output).toHaveText(".- \uFFFD -...");
    await expect(notice).toBeVisible();
    await expect(notice).toContainText("Unsupported character(s)");

    await input.fill("HI 🎬");
    await expect(output).toHaveText(".... .. / \uFFFD");
    await expect(notice).toContainText("🎬");

    // Morse-to-Text automatic detection
    await input.fill(".... .. / - .... . .-. .");
    await expect(output).toHaveText("HI THERE");
    await expect(badge).toHaveText("Detected: Morse Code");

    // Quick override button inside Auto-Morse notice
    await input.fill("...");
    await expect(output).toHaveText("S");
    await page.getByRole("button", { name: "Use Text → Morse" }).click();
    await expect(badge).toHaveText("Locked: Text → Morse");
    await expect(output).toHaveText(".-.-.- .-.-.- .-.-.-");

    // Manual Morse -> Text mode
    await page.getByRole("button", { name: "Morse → Text" }).click();
    await expect(badge).toHaveText("Locked: Morse → Text");
    await input.fill("... --- ...");
    await expect(output).toHaveText("SOS");

    // Back to Auto
    await page.getByRole("button", { name: "Auto" }).click();
    await expect(badge).toHaveText("Detected: Morse Code");

    expect(errors).toEqual([]);
    expect(failedRequests).toEqual([]);
  });
});

test.describe("MorseFlix Audio Engine", () => {
  test("supports Play, Stop, rapid Play/Stop, WPM/Pitch/Volume, empty guard, and completion", async ({ page }) => {
    const { errors, failedRequests } = attachErrorCollectors(page);
    await page.goto("/");

    const input = page.getByLabel("Source Input");
    const playBtn = page.locator("#playBtn");
    const stopBtn = page.locator("#stopBtn");
    const status = page.locator("#statusText");
    const led = page.locator("#blinkLight");

    // Empty audio input
    await expect(stopBtn).toBeDisabled();
    await playBtn.click();
    await expect(page.locator("#toastMsg")).toHaveText("Please type something to translate and play!");
    await expect(status).toHaveText("Idle");

    // Slider changes: WPM, Pitch, Volume
    await page.getByLabel("SPEED (WPM)").fill("45");
    await page.getByLabel("SPEED (WPM)").dispatchEvent("input");
    await expect(page.locator("#wpmVal")).toHaveText("45 WPM");

    await page.getByLabel("PITCH (Hz)").fill("850");
    await page.getByLabel("PITCH (Hz)").dispatchEvent("input");
    await expect(page.locator("#freqVal")).toHaveText("850 Hz");

    await page.getByLabel("VOLUME").fill("75");
    await page.getByLabel("VOLUME").dispatchEvent("input");
    await expect(page.locator("#volVal")).toHaveText("75%");

    // Play and natural completion at 45 WPM
    await input.fill("E");
    await playBtn.click();
    await expect(status).toContainText("Playing");
    await expect(stopBtn).toBeEnabled();
    await expect(status).toHaveText("Completed", { timeout: 3000 });
    await expect(stopBtn).toBeDisabled();
    await expect(led).not.toHaveClass(/active/);

    // Rapid Play/Stop interactions at 10 WPM
    await page.getByLabel("SPEED (WPM)").fill("10");
    await page.getByLabel("SPEED (WPM)").dispatchEvent("input");
    await input.fill("SOS");
    await playBtn.click();
    await stopBtn.click();
    await playBtn.click();
    await stopBtn.click();
    await expect(status).toHaveText("Stopped");
    await expect(stopBtn).toBeDisabled();
    await expect(led).not.toHaveClass(/active/);

    // Muted volume label during playback
    await page.getByLabel("VOLUME").fill("0");
    await page.getByLabel("VOLUME").dispatchEvent("input");
    await playBtn.click();
    await expect(status).toHaveText("Playing (Muted)...");
    await stopBtn.click();
    await expect(status).toHaveText("Stopped");

    expect(errors).toEqual([]);
    expect(failedRequests).toEqual([]);
  });

  test("handles unavailable Web Audio API gracefully", async ({ page }) => {
    await page.addInitScript(() => {
      delete window.AudioContext;
      delete window.webkitAudioContext;
    });
    const { errors } = attachErrorCollectors(page);
    await page.goto("/");

    await page.getByLabel("Source Input").fill("SOS");
    await page.locator("#playBtn").click();
    await expect(page.locator("#statusText")).toHaveText("Audio unsupported");
    await expect(page.locator("#toastMsg")).toContainText("Web Audio API is unavailable");
    expect(errors).toEqual([]);
  });
});

test.describe("MorseFlix Web Worker WAV Export", () => {
  test("exports SOS and longer messages via Web Worker with valid RIFF/WAVE PCM headers and guards repeated clicks", async ({ page }, testInfo) => {
    const { errors, failedRequests } = attachErrorCollectors(page);
    await page.goto("/");

    const input = page.getByLabel("Source Input");
    const exportBtn = page.locator("#exportWavBtn");

    let downloadsCount = 0;
    page.on("download", () => { downloadsCount += 1; });

    // 1. Short message: SOS at 20 WPM
    await input.fill("SOS");
    const [downloadSos] = await Promise.all([
      page.waitForEvent("download"),
      exportBtn.click()
    ]);
    expect(downloadSos.suggestedFilename()).toMatch(/^morseflix_\d+\.wav$/);
    const sosPath = testInfo.outputPath("sos.wav");
    await downloadSos.saveAs(sosPath);
    const sosBuf = fs.readFileSync(sosPath);
    const sosWav = parseWavHeader(sosBuf);

    expect(sosWav.riff).toBe("RIFF");
    expect(sosWav.wave).toBe("WAVE");
    expect(sosWav.fmt).toBe("fmt ");
    expect(sosWav.fmtSize).toBe(16);
    expect(sosWav.audioFormat).toBe(1);
    expect(sosWav.channels).toBe(1);
    expect(sosWav.sampleRate).toBe(44100);
    expect(sosWav.byteRate).toBe(88200);
    expect(sosWav.blockAlign).toBe(2);
    expect(sosWav.bitsPerSample).toBe(16);
    expect(sosWav.dataTag).toBe("data");
    expect(sosWav.totalBytes).toBe(44 + sosWav.dataSize);
    expect(sosWav.durationSeconds).toBeCloseTo(1.87, 2);

    // 2. Longer message (~20s) + rapid duplicate export click guard
    await page.getByLabel("SPEED (WPM)").fill("30");
    await page.getByLabel("SPEED (WPM)").dispatchEvent("input");
    await input.fill("HELLO WORLD MORSEFLIX AUDIO TEST ".repeat(6).trim());

    const [downloadLong] = await Promise.all([
      page.waitForEvent("download"),
      (async () => {
        await exportBtn.click();
        await exportBtn.click({ force: true });
      })()
    ]);

    const longPath = testInfo.outputPath("long.wav");
    await downloadLong.saveAs(longPath);
    const longWav = parseWavHeader(fs.readFileSync(longPath));
    expect(longWav.riff).toBe("RIFF");
    expect(longWav.audioFormat).toBe(1);
    expect(longWav.durationSeconds).toBeGreaterThan(10);
    expect(downloadsCount).toBe(2); // 1 from SOS + 1 from long (duplicate click ignored)
    await expect(exportBtn).toBeEnabled();

    // 3. Verify exported WAV decodes cleanly in browser Web Audio decoder
    const decoded = await page.evaluate(async bytes => {
      const u8 = new Uint8Array(bytes);
      const ctx = new (window.AudioContext || window.webkitAudioContext)();
      const contextSampleRate = ctx.sampleRate;
      const audioBuffer = await ctx.decodeAudioData(u8.buffer.slice(0));
      await ctx.close();
      return {
        contextSampleRate,
        sampleRate: audioBuffer.sampleRate,
        channels: audioBuffer.numberOfChannels,
        duration: audioBuffer.duration
      };
    }, Array.from(sosBuf));
    expect(decoded.channels).toBe(1);
    expect(decoded.sampleRate).toBe(decoded.contextSampleRate);
    expect(decoded.duration).toBeCloseTo(1.87, 2);

    // 4. Rejects over-limit (>300s) cleanly and restores export button
    await page.getByLabel("SPEED (WPM)").fill("10");
    await page.getByLabel("SPEED (WPM)").dispatchEvent("input");
    await input.fill("O ".repeat(300).trim());
    await exportBtn.click();
    await expect(page.locator("#statusText")).toHaveText("Export failed");
    await expect(exportBtn).toBeEnabled();

    expect(errors).toEqual([]);
    expect(failedRequests).toEqual([]);
  });

  test("falls back gracefully when Web Worker fails and cleans up on navigation during export", async ({ page }, testInfo) => {
    await page.addInitScript(() => {
      window.Worker = class BrokenWorker {
        constructor() {
          throw new Error("Simulated worker unavailable");
        }
      };
    });
    const { errors } = attachErrorCollectors(page);
    await page.goto("/");

    await page.getByLabel("Source Input").fill("SOS");
    const [download] = await Promise.all([
      page.waitForEvent("download"),
      page.locator("#exportWavBtn").click()
    ]);
    const fallbackPath = testInfo.outputPath("fallback.wav");
    await download.saveAs(fallbackPath);
    const wav = parseWavHeader(fs.readFileSync(fallbackPath));
    expect(wav.riff).toBe("RIFF");
    expect(wav.durationSeconds).toBeCloseTo(1.87, 2);

    // Navigate away while exporting a long message (using real worker page in new context isn't needed; verify pagehide safe)
    await page.getByLabel("Source Input").fill("HELLO WORLD ".repeat(40));
    await page.locator("#exportWavBtn").click();
    await page.goto("about:blank");
    expect(errors).toEqual([]);
  });
});

test.describe("MorseFlix UI, Storage, Dictionary, Accessibility & Responsive Layout", () => {
  test("supports theme & history persistence, dictionary search/empty state, keyboard nav, and labels", async ({ page }) => {
    const { errors, failedRequests } = attachErrorCollectors(page);
    await page.goto("/");

    // Headings & accessible labels
    await expect(page.getByRole("heading", { level: 1, name: "MORSEFLIX" })).toBeVisible();
    await expect(page.getByRole("heading", { level: 2 })).toHaveCount(3);
    await expect(page.getByLabel("Source Input")).toBeVisible();
    await expect(page.getByLabel("SPEED (WPM)")).toBeVisible();
    await expect(page.getByLabel("PITCH (Hz)")).toBeVisible();
    await expect(page.getByLabel("VOLUME")).toBeVisible();

    // Theme switching & persistence
    const themeBtn = page.locator("#themeToggle");
    await themeBtn.click();
    await expect(page.locator("body")).toHaveClass(/light-mode/);
    await page.reload();
    await expect(page.locator("body")).toHaveClass(/light-mode/);
    await themeBtn.click();
    await expect(page.locator("body")).not.toHaveClass(/light-mode/);

    // History save, load, delete, persistence
    const input = page.getByLabel("Source Input");
    await input.fill("MORSE TEST");
    await page.locator("#saveBtn").click();
    await expect(page.locator(".history-item")).toHaveCount(1);
    await page.reload();
    await expect(page.locator(".history-item")).toHaveCount(1);

    await page.locator("#clearBtn").click();
    await expect(input).toHaveValue("");
    await page.locator(".history-text").first().click();
    await expect(input).toHaveValue("MORSE TEST");

    await page.locator('.history-btn[title="Delete entry"]').first().click();
    await expect(page.locator("#historyList")).toContainText("No saved translations.");

    // Dictionary search, tabs & empty state
    await expect(page.locator(".cheat-card")).toHaveCount(54);
    await page.getByRole("tab", { name: "0-9" }).click();
    await expect(page.locator(".cheat-card")).toHaveCount(10);
    await page.getByLabel("Search Morse characters or patterns").fill("ZZZ");
    await expect(page.locator(".cheat-card")).toHaveCount(0);
    await expect(page.locator("#cheatGrid")).toContainText("No matching characters found.");

    // Keyboard navigation & visible focus indicator across tabs into dictionary card
    await page.getByLabel("Search Morse characters or patterns").fill("");
    await page.getByRole("tab", { name: "All" }).click();
    await page.keyboard.press("Tab"); // A-Z
    await page.keyboard.press("Tab"); // 0-9
    await page.keyboard.press("Tab"); // Punctuation
    await page.keyboard.press("Tab"); // First cheat-card ("0")
    const firstCardFocused = await page.evaluate(() => {
      const el = document.activeElement;
      if (!el) return false;
      const styles = getComputedStyle(el);
      return el.classList.contains("cheat-card") && styles.outlineStyle !== "none";
    });
    expect(firstCardFocused).toBe(true);

    expect(errors).toEqual([]);
    expect(failedRequests).toEqual([]);
  });

  const viewports = [
    { width: 1920, height: 1080 },
    { width: 1366, height: 768 },
    { width: 1024, height: 768 },
    { width: 768, height: 1024 },
    { width: 430, height: 932 },
    { width: 390, height: 844 },
    { width: 363, height: 642 }
  ];

  for (const vp of viewports) {
    test(`renders cleanly with zero horizontal overflow at ${vp.width}x${vp.height}`, async ({ page }) => {
      const { errors, failedRequests } = attachErrorCollectors(page);
      await page.setViewportSize(vp);
      await page.goto("/");
      await page.getByLabel("Source Input").fill("HELLO WORLD");

      const layout = await page.evaluate(() => {
        const doc = document.documentElement;
        const header = document.querySelector("header")?.getBoundingClientRect();
        const cards = Array.from(document.querySelectorAll(".card")).map(c => c.getBoundingClientRect());
        const clippedCard = cards.some(r => r.right > doc.clientWidth + 1 || r.left < -1);
        return {
          scrollWidth: doc.scrollWidth,
          clientWidth: doc.clientWidth,
          headerRight: header ? header.right : 0,
          clippedCard
        };
      });

      expect(layout.scrollWidth).toBeLessThanOrEqual(layout.clientWidth);
      expect(layout.headerRight).toBeLessThanOrEqual(layout.clientWidth + 1);
      expect(layout.clippedCard).toBe(false);
      expect(errors).toEqual([]);
      expect(failedRequests).toEqual([]);
    });
  }
});
