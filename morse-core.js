(function (root, factory) {
  const api = factory();
  if (typeof module === "object" && module.exports) module.exports = api;
  if (root) root.MorseCore = api;
})(typeof globalThis !== "undefined" ? globalThis : this, function () {
  "use strict";

  const morseMap = {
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
  };

  const revMap = Object.fromEntries(Object.entries(morseMap).map(([key, value]) => [value, key]));

  function isMorse(value) {
    if (!value.trim()) return false;
    return [...value.trim()].every(character =>
      character === "." || character === "-" || character === "/" || /\s/.test(character)
    );
  }

  function translateTextToMorse(value) {
    return value.toUpperCase().split("").map(character => {
      if (character === "\n") return "\n";
      return morseMap[character] || "";
    }).filter((encoded, index, values) =>
      encoded !== "" || values[index - 1] === "\n"
    ).join(" ");
  }

  function translateMorseToText(value) {
    return value.split("\n").map(line =>
      line.trim().split(/\s+/).map(symbol => {
        if (symbol === "/") return " ";
        return revMap[symbol] || "?";
      }).join("")
    ).join("\n");
  }

  function getMorseTimeline(value, speed) {
    const wpm = Number(speed);
    if (!Number.isFinite(wpm) || wpm <= 0) {
      throw new RangeError("WPM must be a positive number.");
    }

    const dot = 1.2 / wpm;
    const dash = dot * 3;
    const symbolGap = dot;
    const letterGap = dot * 3;
    const wordGap = dot * 7;
    const timeline = [];
    let time = 0;
    const letters = value.trim().split(/\s+/).filter(Boolean);

    letters.forEach((letter, index) => {
      if (letter === "/") {
        time += wordGap - letterGap;
        return;
      }
      if (index > 0 && letters[index - 1] !== "/") {
        time += letterGap - symbolGap;
      }
      for (const symbol of letter) {
        if (symbol === "." || symbol === "-") {
          const duration = symbol === "." ? dot : dash;
          timeline.push({ time, duration });
          time += duration + symbolGap;
        }
      }
    });

    return { timeline, totalDuration: time + 0.3 };
  }

  return Object.freeze({
    morseMap,
    revMap,
    isMorse,
    translateTextToMorse,
    translateMorseToText,
    getMorseTimeline
  });
});
