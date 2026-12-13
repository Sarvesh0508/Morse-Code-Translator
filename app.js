// --- Morse Code Mapping Data ---
    const { morseMap, revMap, isMorse, translateTextToMorse, translateMorseToText, getMorseTimeline } = window.MorseCore;

// --- DOM Elements ---
    const inputText = document.getElementById('inputText');
    const outputText = document.getElementById('outputText');
    const detectBadge = document.getElementById('detectBadge');
    const outputLabel = document.getElementById('outputLabel');
    const playBtn = document.getElementById('playBtn');
    const stopBtn = document.getElementById('stopBtn');
    const exportWavBtn = document.getElementById('exportWavBtn');
    const blinkLight = document.getElementById('blinkLight');
    const statusText = document.getElementById('statusText');
    const clearBtn = document.getElementById('clearBtn');
    const copyBtn = document.getElementById('copyBtn');
    const saveBtn = document.getElementById('saveBtn');
    const themeToggle = document.getElementById('themeToggle');
    const searchDict = document.getElementById('searchDict');
    const cheatGrid = document.getElementById('cheatGrid');
    const historyList = document.getElementById('historyList');
    const clearHistoryBtn = document.getElementById('clearHistoryBtn');
    
    // Sliders
    const wpmSlider = document.getElementById('wpmSlider');
    const wpmVal = document.getElementById('wpmVal');
    const freqSlider = document.getElementById('freqSlider');
    const freqVal = document.getElementById('freqVal');
    const volSlider = document.getElementById('volSlider');
    const volVal = document.getElementById('volVal');

    // --- Global State ---
    let currentInputMode = 'text'; // 'text' or 'morse'
    let currentTranslation = '';
    let playbackTimeouts = [];
    let activeNodes = [];
    let audioCtx = null;
    // Local browser history is untrusted input: recover safely if storage is malformed.
    let history = [];
    try {
      const storedHistory = JSON.parse(localStorage.getItem('morseflix_history') || '[]');
      history = Array.isArray(storedHistory)
        ? storedHistory.filter(item => item && typeof item.orig === 'string' && typeof item.trans === 'string').slice(0, 10)
        : [];
    } catch (error) {
      localStorage.removeItem('morseflix_history');
    }

    // --- Auto-Translate & Detection Engine ---
    function runTranslation() {
      const input = inputText.value;
      
      if (!input.trim()) {
        outputText.innerHTML = `<span class="output-placeholder">Start typing to see live conversion...</span>`;
        detectBadge.textContent = 'Auto-Detecting';
        currentTranslation = '';
        return;
      }

      if (isMorse(input)) {
        currentInputMode = 'morse';
        detectBadge.textContent = 'Detected: Morse Code';
        outputLabel.textContent = 'Decoded English Text';
        currentTranslation = translateMorseToText(input);
        outputText.textContent = currentTranslation;
      } else {
        currentInputMode = 'text';
        detectBadge.textContent = 'Detected: Text';
        outputLabel.textContent = 'Morse Code Output';
        currentTranslation = translateTextToMorse(input);
        outputText.textContent = currentTranslation;
      }
    }

    inputText.addEventListener('input', runTranslation);

    // --- Audio Synthesis Timings & Engine ---
    function stopAudio() {
      // Clear timeouts
      playbackTimeouts.forEach(clearTimeout);
      playbackTimeouts = [];

      // Stop source nodes
      activeNodes.forEach(node => {
        try { node.stop(); } catch(e) {}
      });
      activeNodes = [];

      // Close Audio Context
      if (audioCtx) {
        try { audioCtx.close(); } catch(e) {}
        audioCtx = null;
      }

      blinkLight.classList.remove('active');
      statusText.textContent = 'Idle';
    }

    function playMorseCode() {
      stopAudio();
      
      const morse = currentInputMode === 'text' ? currentTranslation : inputText.value.trim();
      if (!morse) {
        showToast('Please type something to translate and play!');
        return;
      }

      const wpm = parseInt(wpmSlider.value);
      const frequency = parseInt(freqSlider.value);
      const volume = parseInt(volSlider.value) / 100;

      const { timeline, totalDuration } = getMorseTimeline(morse, wpm);

      // Create Web Audio Context
      audioCtx = new (window.AudioContext || window.webkitAudioContext)();
      const mainGain = audioCtx.createGain();
      mainGain.gain.setValueAtTime(volume * 0.2, audioCtx.currentTime); // keep max output comfortable
      mainGain.connect(audioCtx.destination);

      statusText.textContent = 'Synthesizing...';

      timeline.forEach(event => {
        const osc = audioCtx.createOscillator();
        const gainNode = audioCtx.createGain();

        osc.frequency.setValueAtTime(frequency, audioCtx.currentTime + event.time);
        
        // Prevent clicking sounds by ramping volume envelope
        gainNode.gain.setValueAtTime(0, audioCtx.currentTime + event.time);
        gainNode.gain.linearRampToValueAtTime(1, audioCtx.currentTime + event.time + 0.005);
        gainNode.gain.setValueAtTime(1, audioCtx.currentTime + event.time + event.duration - 0.005);
        gainNode.gain.linearRampToValueAtTime(0, audioCtx.currentTime + event.time + event.duration);

        osc.connect(gainNode);
        gainNode.connect(mainGain);

        osc.start(audioCtx.currentTime + event.time);
        osc.stop(audioCtx.currentTime + event.time + event.duration);

        activeNodes.push(osc);

        // Sync LED flasher
        const startTimeout = setTimeout(() => {
          blinkLight.classList.add('active');
          statusText.textContent = 'Transmitting...';
        }, event.time * 1000);

        const endTimeout = setTimeout(() => {
          blinkLight.classList.remove('active');
        }, (event.time + event.duration) * 1000);

        playbackTimeouts.push(startTimeout, endTimeout);
      });

      const finishTimeout = setTimeout(() => {
        statusText.textContent = 'Idle';
        blinkLight.classList.remove('active');
      }, totalDuration * 1000);

      playbackTimeouts.push(finishTimeout);
    }

    playBtn.addEventListener('click', playMorseCode);
    stopBtn.addEventListener('click', stopAudio);

    // --- Offline WAV Exporter ---
    function bufferToWav(buffer) {
      let numOfChan = buffer.numberOfChannels,
          length = buffer.length * numOfChan * 2 + 44,
          bufferArr = new ArrayBuffer(length),
          view = new DataView(bufferArr),
          channels = [], i, sample,
          offset = 0,
          pos = 0;

      // write WAV header
      setUint32(0x46464952);                         // "RIFF"
      setUint32(length - 8);                         // file length - 8
      setUint32(0x45564157);                         // "WAVE"

      setUint32(0x20746d66);                         // "fmt " chunk
      setUint32(16);                                 // chunk length
      setUint16(1);                                  // sample format (raw PCM)
      setUint16(numOfChan);                          // channel count
      setUint32(buffer.sampleRate);                  // sample rate
      setUint32(buffer.sampleRate * 2 * numOfChan);  // byte rate
      setUint16(numOfChan * 2);                      // block align
      setUint16(16);                                 // bits per sample

      setUint32(0x61746164);                         // "data" - chunk
      setUint32(length - pos - 4);                   // chunk length

      for(i=0; i<buffer.numberOfChannels; i++)
        channels.push(buffer.getChannelData(i));

      while(pos < length) {
        for(i=0; i<numOfChan; i++) {
          sample = Math.max(-1, Math.min(1, channels[i][offset]));
          sample = (sample < 0 ? sample * 0x8000 : sample * 0x7FFF);
          view.setInt16(pos, sample, true);
          pos += 2;
        }
        offset++;
      }

      return new Blob([bufferArr], {type: "audio/wav"});

      function setUint16(data) {
        view.setUint16(pos, data, true);
        pos += 2;
      }

      function setUint32(data) {
        view.setUint32(pos, data, true);
        pos += 4;
      }
    }

    function exportMorseWav() {
      const morse = currentInputMode === 'text' ? currentTranslation : inputText.value.trim();
      if (!morse) {
        showToast('Please type something to export!');
        return;
      }

      const wpm = parseInt(wpmSlider.value);
      const frequency = parseInt(freqSlider.value);

      const { timeline, totalDuration } = getMorseTimeline(morse, wpm);

      const sampleRate = 44100;
      const offlineCtx = new OfflineAudioContext(1, sampleRate * totalDuration, sampleRate);

      timeline.forEach(event => {
        const osc = offlineCtx.createOscillator();
        const gainNode = offlineCtx.createGain();

        osc.frequency.setValueAtTime(frequency, event.time);

        gainNode.gain.setValueAtTime(0, event.time);
        gainNode.gain.linearRampToValueAtTime(0.2, event.time + 0.005);
        gainNode.gain.setValueAtTime(0.2, event.time + event.duration - 0.005);
        gainNode.gain.linearRampToValueAtTime(0, event.time + event.duration);

        osc.connect(gainNode);
        gainNode.connect(offlineCtx.destination);

        osc.start(event.time);
        osc.stop(event.time + event.duration);
      });

      statusText.textContent = 'Generating WAV...';

      offlineCtx.startRendering().then(renderedBuffer => {
        const wavBlob = bufferToWav(renderedBuffer);
        const url = URL.createObjectURL(wavBlob);
        const a = document.createElement('a');
        a.style.display = 'none';
        a.href = url;
        a.download = `morseflix_${Date.now()}.wav`;
        document.body.appendChild(a);
        a.click();
        
        setTimeout(() => {
          document.body.removeChild(a);
          window.URL.revokeObjectURL(url);
        }, 100);

        showToast('WAV downloaded successfully!');
        statusText.textContent = 'Idle';
      }).catch(err => {
        console.error(err);
        statusText.textContent = 'Export failed';
        showToast('Failed to generate WAV.');
      });
    }

    exportWavBtn.addEventListener('click', exportMorseWav);

    // --- Action Handlers ---
    clearBtn.addEventListener('click', () => {
      inputText.value = '';
      runTranslation();
      stopAudio();
      showToast('Workspace cleared!');
    });

    copyBtn.addEventListener('click', () => {
      if (!currentTranslation) {
        showToast('Nothing to copy!');
        return;
      }
      navigator.clipboard.writeText(currentTranslation).then(() => {
        showToast('Copied to clipboard!');
      }).catch(err => {
        showToast('Copy failed.');
      });
    });

    // Save Translation to Log
    function renderHistory() {
      historyList.replaceChildren();
      if (history.length === 0) {
        const emptyState = document.createElement('div');
        emptyState.className = 'no-history';
        emptyState.textContent = 'No saved translations.';
        historyList.appendChild(emptyState);
        return;
      }
      history.forEach((item, idx) => {
        const row = document.createElement('div');
        row.className = 'history-item';
        const content = document.createElement('div');
        content.className = 'history-text';
        content.tabIndex = 0;
        content.setAttribute('role', 'button');
        content.setAttribute('aria-label', 'Load saved translation');
        const original = document.createElement('span');
        original.className = 'history-orig';
        original.textContent = item.orig;
        const translated = document.createElement('span');
        translated.className = 'history-trans';
        translated.textContent = item.trans;
        content.append(original, translated);
        content.addEventListener('click', () => loadHistoryItem(idx));
        content.addEventListener('keydown', event => {
          if (event.key === 'Enter' || event.key === ' ') {
            event.preventDefault();
            loadHistoryItem(idx);
          }
        });
        const actions = document.createElement('div');
        actions.className = 'history-actions';
        const copyButton = document.createElement('button');
        copyButton.className = 'history-btn';
        copyButton.type = 'button';
        copyButton.title = 'Copy translation';
        copyButton.setAttribute('aria-label', 'Copy saved translation');
        const copyIcon = document.createElement('i');
        copyIcon.className = 'fa-solid fa-copy';
        copyButton.appendChild(copyIcon);
        copyButton.addEventListener('click', () => copyHistoryItem(idx));
        const deleteButton = document.createElement('button');
        deleteButton.className = 'history-btn';
        deleteButton.type = 'button';
        deleteButton.title = 'Delete item';
        deleteButton.setAttribute('aria-label', 'Delete saved translation');
        const deleteIcon = document.createElement('i');
        deleteIcon.className = 'fa-solid fa-trash';
        deleteButton.appendChild(deleteIcon);
        deleteButton.addEventListener('click', () => deleteHistoryItem(idx));
        actions.append(copyButton, deleteButton);
        row.append(content, actions);
        historyList.appendChild(row);
      });
    }

    saveBtn.addEventListener('click', () => {
      const orig = inputText.value.trim();
      const trans = currentTranslation.trim();
      if (!orig || !trans) {
        showToast('Nothing to save!');
        return;
      }

      // Prevent duplicate saving
      if (history.length > 0 && history[0].orig === orig) {
        showToast('Already saved!');
        return;
      }

      history.unshift({ orig, trans });
      if (history.length > 10) history.pop(); // limit to 10 logs
      
      localStorage.setItem('morseflix_history', JSON.stringify(history));
      renderHistory();
      showToast('Saved to history!');
    });

    window.copyHistoryItem = function(idx) {
      navigator.clipboard.writeText(history[idx].trans).then(() => {
        showToast('Copied saved translation!');
      });
    };

    window.deleteHistoryItem = function(idx) {
      history.splice(idx, 1);
      localStorage.setItem('morseflix_history', JSON.stringify(history));
      renderHistory();
      showToast('Deleted log entry.');
    };

    window.loadHistoryItem = function(idx) {
      inputText.value = history[idx].orig;
      runTranslation();
      showToast('Loaded into workspace!');
    };

    clearHistoryBtn.addEventListener('click', () => {
      history = [];
      localStorage.removeItem('morseflix_history');
      renderHistory();
      showToast('History log cleared.');
    });

    // --- Interactive Cheat Sheet ---
    function renderCheatSheet(filter = '', tab = 'all') {
      cheatGrid.innerHTML = '';
      
      Object.entries(morseMap).forEach(([char, code]) => {
        if (char === ' ') return; // Skip space character representation

        // Determine category
        let category = 'symbols';
        if (/[A-Z]/.test(char)) category = 'letters';
        else if (/[0-9]/.test(char)) category = 'numbers';

        // Filters
        if (tab !== 'all' && category !== tab) return;
        if (filter && !char.includes(filter.toUpperCase()) && !code.includes(filter)) return;

        const card = document.createElement('div');
        card.className = 'cheat-card';
        card.onclick = () => insertCheatChar(char);
        card.title = `Click to insert "${char}"`;
        card.innerHTML = `
          <span class="cheat-char">${char}</span>
          <span class="cheat-morse">${code}</span>
        `;
        cheatGrid.appendChild(card);
      });
    }

    function insertCheatChar(char) {
      const start = inputText.selectionStart;
      const end = inputText.selectionEnd;
      const text = inputText.value;
      
      inputText.value = text.substring(0, start) + char + text.substring(end);
      inputText.focus();
      inputText.selectionStart = inputText.selectionEnd = start + char.length;
      runTranslation();
    }

    // Filter dictionary
    searchDict.addEventListener('input', (e) => {
      const activeTab = document.querySelector('.tab-btn.active').dataset.tab;
      renderCheatSheet(e.target.value, activeTab);
    });

    // Tab buttons
    document.querySelectorAll('.tab-btn').forEach(btn => {
      btn.addEventListener('click', (e) => {
        document.querySelectorAll('.tab-btn').forEach(b => b.classList.remove('active'));
        e.target.classList.add('active');
        renderCheatSheet(searchDict.value, e.target.dataset.tab);
      });
    });

    // --- Theme Switcher ---
    themeToggle.addEventListener('click', () => {
      document.body.classList.toggle('light-mode');
      const isLight = document.body.classList.contains('light-mode');
      localStorage.setItem('morseflix_theme', isLight ? 'light' : 'dark');
      showToast(`Switched to ${isLight ? 'Light' : 'Dark'} Mode!`);
    });

    // Initialize Theme
    const savedTheme = localStorage.getItem('morseflix_theme');
    if (savedTheme === 'light') {
      document.body.classList.add('light-mode');
    }

    // --- Slider UI Sync ---
    wpmSlider.addEventListener('input', (e) => {
      wpmVal.textContent = `${e.target.value} WPM`;
    });
    freqSlider.addEventListener('input', (e) => {
      freqVal.textContent = `${e.target.value} Hz`;
    });
    volSlider.addEventListener('input', (e) => {
      volVal.textContent = `${e.target.value}%`;
    });

    // --- Toast Notification Overlay ---
    function showToast(msg) {
      const toast = document.getElementById('toast');
      document.getElementById('toastMsg').textContent = msg;
      
      gsap.killTweensOf(toast);
      gsap.set(toast, { y: 50, opacity: 0 });
      
      gsap.to(toast, {
        y: 0,
        opacity: 1,
        duration: 0.4,
        ease: "power2.out",
        onStart: () => { toast.style.pointerEvents = 'auto'; }
      });

      gsap.to(toast, {
        y: 20,
        opacity: 0,
        delay: 2.2,
        duration: 0.4,
        ease: "power2.in",
        onComplete: () => { toast.style.pointerEvents = 'none'; }
      });
    }

    // --- Animations on Load ---
    gsap.from(".logo", { y: -50, opacity: 0, duration: 1, ease: "back.out(1.7)" });
    gsap.from("#translatorCard", { x: -80, opacity: 0, duration: 0.8, ease: "power2.out" });
    gsap.from(".card:not(#translatorCard)", { x: 80, opacity: 0, duration: 0.8, stagger: 0.15, ease: "power2.out" });

    // --- App Init ---
    renderHistory();
    renderCheatSheet();
