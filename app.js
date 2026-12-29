(() => {
  const playBtn = document.getElementById("playBtn");
  const timerDisplay = document.getElementById("timerDisplay");
  const presetName = document.getElementById("presetName");
  const savePresetBtn = document.getElementById("savePresetBtn");
  const presetList = document.getElementById("presetList");
  const chipBtns = document.querySelectorAll(".chip-btn");

  const sliders = {
    brown: document.getElementById("brownSlider"),
    pink: document.getElementById("pinkSlider"),
    white: document.getElementById("whiteSlider"),
    binaural: document.getElementById("binauralSlider"),
    filter: document.getElementById("filterSlider")
  };

  const labels = {
    brown: document.getElementById("brownVal"),
    pink: document.getElementById("pinkVal"),
    white: document.getElementById("whiteVal"),
    binaural: document.getElementById("binauralVal"),
    filter: document.getElementById("filterVal")
  };

  const PRESET_KEY = "focus_noise_presets_v1";

  let audioCtx = null;
  let isPlaying = false;
  let nodes = {};
  let sleepInterval = null;
  let sleepSecondsLeft = 0;

  // Generate 3-second seamless noise buffers
  function createNoiseBuffer(ctx, type) {
    const bufferSize = ctx.sampleRate * 3;
    const buffer = ctx.createBuffer(1, bufferSize, ctx.sampleRate);
    const data = buffer.getChannelData(0);

    if (type === "white") {
      for (let i = 0; i < bufferSize; i++) {
        data[i] = (Math.random() * 2 - 1) * 0.4;
      }
    } else if (type === "pink") {
      let b0 = 0, b1 = 0, b2 = 0, b3 = 0, b4 = 0, b5 = 0, b6 = 0;
      for (let i = 0; i < bufferSize; i++) {
        const white = Math.random() * 2 - 1;
        b0 = 0.99886 * b0 + white * 0.0555179;
        b1 = 0.99332 * b1 + white * 0.0750759;
        b2 = 0.96900 * b2 + white * 0.1538520;
        b3 = 0.86650 * b3 + white * 0.3104856;
        b4 = 0.55000 * b4 + white * 0.5329522;
        b5 = -0.7616 * b5 - white * 0.0168980;
        data[i] = (b0 + b1 + b2 + b3 + b4 + b5 + b6 + white * 0.5362) * 0.08;
        b6 = white * 0.115926;
      }
    } else if (type === "brown") {
      let lastOut = 0;
      for (let i = 0; i < bufferSize; i++) {
        const white = Math.random() * 2 - 1;
        data[i] = (lastOut + 0.02 * white) / 1.02;
        lastOut = data[i];
        data[i] *= 2.5;
      }
    }
    return buffer;
  }

  function initAudio() {
    const AudioContextClass = window.AudioContext || window.webkitAudioContext;
    audioCtx = new AudioContextClass();

    const masterGain = audioCtx.createGain();
    masterGain.gain.value = 0;

    const filter = audioCtx.createBiquadFilter();
    filter.type = "lowpass";
    filter.frequency.value = parseFloat(sliders.filter.value);

    filter.connect(masterGain);
    masterGain.connect(audioCtx.destination);

    // Create 3 noise channels
    ["brown", "pink", "white"].forEach((type) => {
      const source = audioCtx.createBufferSource();
      source.buffer = createNoiseBuffer(audioCtx, type);
      source.loop = true;

      const gain = audioCtx.createGain();
      gain.gain.value = parseFloat(sliders[type].value);

      source.connect(gain);
      gain.connect(filter);
      source.start();

      nodes[type] = gain;
    });

    // Binaural 6Hz beat (180Hz Left, 186Hz Right)
    const oscL = audioCtx.createOscillator();
    const oscR = audioCtx.createOscillator();
    oscL.frequency.value = 180;
    oscR.frequency.value = 186;

    const panL = audioCtx.createStereoPanner();
    const panR = audioCtx.createStereoPanner();
    panL.pan.value = -1;
    panR.pan.value = 1;

    const binauralGain = audioCtx.createGain();
    binauralGain.gain.value = parseFloat(sliders.binaural.value) * 0.15;

    oscL.connect(panL).connect(binauralGain);
    oscR.connect(panR).connect(binauralGain);
    binauralGain.connect(masterGain);

    oscL.start();
    oscR.start();

    nodes.binaural = binauralGain;
    nodes.filter = filter;
    nodes.master = masterGain;
  }

  function setPlaying(play) {
    if (!audioCtx) initAudio();
    if (audioCtx.state === "suspended") audioCtx.resume();

    const now = audioCtx.currentTime;
    nodes.master.gain.cancelScheduledValues(now);
    nodes.master.gain.setValueAtTime(nodes.master.gain.value, now);

    if (play) {
      nodes.master.gain.linearRampToValueAtTime(0.9, now + 0.4);
      isPlaying = true;
      playBtn.textContent = "⏸ Pause Audio";
      playBtn.classList.add("playing");
    } else {
      nodes.master.gain.linearRampToValueAtTime(0, now + 0.4);
      isPlaying = false;
      playBtn.textContent = "▶ Start Audio";
      playBtn.classList.remove("playing");
    }
  }

  playBtn.addEventListener("click", () => setPlaying(!isPlaying));

  function syncSlidersToAudio() {
    labels.brown.textContent = `${Math.round(sliders.brown.value * 100)}%`;
    labels.pink.textContent = `${Math.round(sliders.pink.value * 100)}%`;
    labels.white.textContent = `${Math.round(sliders.white.value * 100)}%`;
    labels.binaural.textContent = `${Math.round(sliders.binaural.value * 100)}%`;
    labels.filter.textContent = `${sliders.filter.value} Hz`;

    if (!audioCtx) return;
    const now = audioCtx.currentTime;
    nodes.brown.gain.setTargetAtTime(parseFloat(sliders.brown.value), now, 0.05);
    nodes.pink.gain.setTargetAtTime(parseFloat(sliders.pink.value), now, 0.05);
    nodes.white.gain.setTargetAtTime(parseFloat(sliders.white.value), now, 0.05);
    nodes.binaural.gain.setTargetAtTime(parseFloat(sliders.binaural.value) * 0.15, now, 0.05);
    nodes.filter.frequency.setTargetAtTime(parseFloat(sliders.filter.value), now, 0.05);
  }

  Object.values(sliders).forEach((s) => s.addEventListener("input", syncSlidersToAudio));

  // Sleep Timer
  function startSleepTimer(minutes) {
    clearInterval(sleepInterval);
    chipBtns.forEach((b) =>
      b.classList.toggle("selected", Number(b.dataset.minutes) === minutes)
    );

    if (minutes <= 0) {
      sleepSecondsLeft = 0;
      timerDisplay.textContent = "Sleep Timer: Off";
      return;
    }

    sleepSecondsLeft = minutes * 60;
    updateTimerText();

    sleepInterval = setInterval(() => {
      sleepSecondsLeft -= 1;
      if (sleepSecondsLeft <= 0) {
        clearInterval(sleepInterval);
        timerDisplay.textContent = "Sleep Timer: Done";
        if (isPlaying) setPlaying(false);
      } else {
        updateTimerText();
      }
    }, 1000);
  }

  function updateTimerText() {
    const mins = Math.floor(sleepSecondsLeft / 60);
    const secs = String(sleepSecondsLeft % 60).padStart(2, "0");
    timerDisplay.textContent = `Sleep Timer: ${mins}:${secs} remaining`;
  }

  chipBtns.forEach((btn) => {
    btn.addEventListener("click", () => startSleepTimer(Number(btn.dataset.minutes)));
  });

  // Local Presets
  function getPresets() {
    try {
      return JSON.parse(localStorage.getItem(PRESET_KEY)) || [];
    } catch {
      return [];
    }
  }

  function savePresets(list) {
    localStorage.setItem(PRESET_KEY, JSON.stringify(list));
  }

  function renderPresets() {
    const presets = getPresets();
    if (presets.length === 0) {
      presetList.innerHTML = `<p class="subtitle">No saved mixes yet.</p>`;
      return;
    }

    presetList.innerHTML = presets
      .map(
        (p, index) => `
      <div class="preset-item">
        <span>${p.name.replace(/</g, "&lt;")}</span>
        <div class="preset-actions">
          <button class="small-btn" data-load="${index}" type="button">Load</button>
          <button class="small-btn" data-del="${index}" type="button">✕</button>
        </div>
      </div>`
      )
      .join("");
  }

  savePresetBtn.addEventListener("click", () => {
    const name = presetName.value.trim();
    if (!name) return;
    const presets = getPresets();
    presets.unshift({
      name,
      brown: sliders.brown.value,
      pink: sliders.pink.value,
      white: sliders.white.value,
      binaural: sliders.binaural.value,
      filter: sliders.filter.value
    });
    savePresets(presets);
    presetName.value = "";
    renderPresets();
  });

  presetList.addEventListener("click", (e) => {
    const loadIdx = e.target.getAttribute("data-load");
    const delIdx = e.target.getAttribute("data-del");
    const presets = getPresets();

    if (loadIdx !== null) {
      const p = presets[Number(loadIdx)];
      if (!p) return;
      sliders.brown.value = p.brown;
      sliders.pink.value = p.pink;
      sliders.white.value = p.white;
      sliders.binaural.value = p.binaural;
      sliders.filter.value = p.filter;
      syncSlidersToAudio();
    }

    if (delIdx !== null) {
      presets.splice(Number(delIdx), 1);
      savePresets(presets);
      renderPresets();
    }
  });

  renderPresets();
})();
