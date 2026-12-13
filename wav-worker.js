/* global importScripts, MorseCore */
"use strict";

importScripts("morse-core.js");

self.addEventListener("message", event => {
  const payload = event.data;
  if (!payload || typeof payload !== "object") return;

  const { id, timeline, totalDuration, sampleRate, frequency, volume } = payload;

  try {
    const samples = MorseCore.renderMorsePcm(timeline, totalDuration, {
      sampleRate,
      frequency,
      volume,
      onProgress: percent => {
        self.postMessage({ type: "progress", id, percent });
      }
    });

    self.postMessage({ type: "progress", id, percent: 95 });
    const wavBytes = MorseCore.encodeWavPcm16(samples, sampleRate);
    self.postMessage(
      { type: "result", id, wavBuffer: wavBytes.buffer },
      [wavBytes.buffer]
    );
  } catch (err) {
    self.postMessage({
      type: "error",
      id,
      message: err && err.message ? err.message : "Failed to synthesize WAV in worker."
    });
  }
});
