(function (global) {
  const PARTS = {
    "palm.palm": [306, 360, 224, 156],
    "index.base": [318, 312, 92, 44],
    "index.proximal": [318, 234, 92, 74],
    "index.medial": [318, 170, 92, 60],
    "index.distal": [318, 112, 92, 54],
    "index.tip": [318, 52, 92, 56],
    "middle.base": [426, 312, 92, 44],
    "middle.proximal": [426, 234, 92, 74],
    "middle.medial": [426, 170, 92, 60],
    "middle.distal": [426, 112, 92, 54],
    "middle.tip": [426, 52, 92, 56],
    "thumb.base": [256, 400, 50, 68],
    "thumb.proximal": [198, 406, 54, 60],
    "thumb.medial": [140, 408, 54, 56],
    "thumb.distal": [82, 408, 54, 56],
    "thumb.tip": [8, 404, 70, 64],
  };
  const SENSORS = [[364, 36], [472, 36], [43, 388]];
  const FINGER_KEY = ["index", "middle", "thumb"];
  const LINKS = ["tip", "distal", "medial", "proximal", "base"];
  const EPS = 0.05;
  const FPS = 25;
  // Each sheet holds 16 consecutive frames in row-major order.
  const COLS = 4;
  const COUNT = COLS * COLS;
  const TEXT = {
    demo: "Demo",
    hand: "Palm forward · unfolded hand",
    hint: "Drag, or use ← → / space",
    play: "Play 25 Hz",
    pause: "Pause",
    prev: "−1 step",
    next: "+1 step",
    turns: "Turns",
    omega: "ω rad/s",
    tilt: "Tilt °",
    parts: "Loaded parts",
    palmForward: "Palm forward",
    index: "Index",
    middle: "Middle",
    thumb: "Thumb",
    palm: "Palm",
    sensors: "Sensors",
    legend: "Gray means near-zero force on this frame. Darker red means closer to the replay maximum. Rings are sensors, not extra bones.",
    readout: "Current-frame readings",
    finger: "Finger",
    link: "Part",
    linkForce: "Part force N",
    sensor: "Sensor",
    sensorForce: "Sensor N",
    loadError: "Could not load timeline.json. Open this page through a local server.",
    links: { tip: "Tip", distal: "Distal", medial: "Medial", proximal: "Proximal", base: "Base", palm: "Palm" },
  };

  function fmt(x, n) {
    return Number(x).toFixed(n == null ? 2 : n);
  }

  function mount(root, options) {
    if (!root) throw new Error("S4 hand widget root is missing");
    const opts = options || {};
    const rawBase = opts.assetBase == null ? "" : String(opts.assetBase);
    const assetBase = rawBase === "" ? "" : rawBase.replace(/\/?$/, "/");
    const t = TEXT;
    const fingerNames = [t.index, t.middle, t.thumb];

    root.classList.add("s4-hand");
    root.tabIndex = 0;
    root.innerHTML = `
      <div class="s4-hand-stage">
        <div class="s4-hand-panel">
          <h3>${t.demo}</h3>
          <div class="s4-hand-frame"><canvas data-el="frame" width="640" height="480"></canvas></div>
          <div class="s4-hand-time"><span data-el="tlabel"></span><span>${t.hint}</span></div>
          <input data-el="scr" type="range" min="0" max="0" value="0" step="1" aria-label="Contact replay frame" />
          <div class="s4-hand-btns">
            <button data-el="prev" type="button">${t.prev}</button>
            <button data-el="play" type="button">${t.play}</button>
            <button data-el="next" type="button">${t.next}</button>
          </div>
          <div class="s4-hand-kpis">
            <div class="s4-hand-kpi"><div class="l">${t.turns}</div><div class="v" data-el="k_turns">—</div></div>
            <div class="s4-hand-kpi"><div class="l">${t.omega}</div><div class="v" data-el="k_omega">—</div></div>
            <div class="s4-hand-kpi"><div class="l">${t.tilt}</div><div class="v" data-el="k_tilt">—</div></div>
            <div class="s4-hand-kpi"><div class="l">${t.parts}</div><div class="v" data-el="k_npart">—</div></div>
          </div>
        </div>
        <div class="s4-hand-panel">
          <h3>${t.hand}</h3>
          <svg class="hand" data-el="hand" viewBox="0 0 700 530" role="img" aria-label="${t.hand}"></svg>
          <div class="s4-hand-scale"><span>0 N</span><i></i><span data-el="vmax_label">max</span></div>
          <p class="s4-hand-legend">${t.legend}</p>
        </div>
      </div>
      <details class="s4-hand-table-wrap">
        <summary>${t.readout}</summary>
        <table>
          <thead>
            <tr><th>${t.finger}</th><th>${t.link}</th><th>${t.linkForce}</th><th>${t.sensor}</th><th>${t.sensorForce}</th></tr>
          </thead>
          <tbody data-el="readout"></tbody>
        </table>
      </details>
      <p class="s4-hand-status" role="status" data-el="status">Loading contact forces…</p>
    `;

    const el = (name) => root.querySelector(`[data-el="${name}"]`);
    const canvas = el("frame");
    const ctx = canvas.getContext("2d");
    const cache = new Map();
    let steps = [];
    let idx = 0;
    let playing = false;
    let raf = 0;
    let playOrigin = 0;
    let playIdx0 = 0;
    let vmax = 1;

    function forceColor(n) {
      if (n < EPS) return "#3a4450";
      const u = Math.max(0, Math.min(1, n / vmax));
      const r = Math.round(232 - 92 * u);
      const g = Math.round(196 - 168 * u);
      const b = Math.round(176 - 148 * u);
      return `rgb(${r},${g},${b})`;
    }
    function textColor(n) {
      if (n < EPS) return "#d5dde6";
      const u = Math.max(0, Math.min(1, n / vmax));
      return u > 0.45 ? "#f4f0ea" : "#14181c";
    }
    function partForce(step, finger, link) {
      if (finger === "palm") return Number(step.link_forces_n.palm.palm);
      return Number(step.link_forces_n[finger][link]);
    }
    function frameReady(img) {
      return Boolean(img && img.complete && img.naturalWidth);
    }
    function loadFrame(n) {
      if (n < 0 || n >= steps.length) return null;
      const sheet = Math.floor(n / COUNT);
      if (cache.has(sheet)) return cache.get(sheet);
      const img = new Image();
      img.decoding = "async";
      cache.set(sheet, img);
      img.onload = () => {
        if (Math.floor(idx / COUNT) === sheet) paint(idx);
      };
      img.onerror = () => {
        if (!cache.has(sheet)) return;
        stop();
        cache.delete(sheet);
        el("status").hidden = false;
        el("status").textContent = "Frame unavailable. Move the slider to retry.";
      };
      img.src = `${assetBase}frames-${sheet}.jpg`;
      return img;
    }
    function prefetch(center) {
      const sheet = Math.floor(center / COUNT);
      loadFrame(center);
      if (playing) loadFrame((sheet + 1) * COUNT);
      for (const key of cache.keys()) {
        if (Math.abs(key - sheet) > 1) cache.delete(key);
      }
    }
    function paint(n) {
      const img = loadFrame(n);
      const {width, height} = canvas;
      if (!frameReady(img)) {
        ctx.clearRect(0, 0, width, height);
        return false;
      }
      el("status").hidden = true;
      const x = (n % COLS) * width;
      const y = Math.floor((n % COUNT) / COLS) * height;
      ctx.drawImage(img, x, y, width, height, 0, 0, width, height);
      canvas.dataset.frame = String(steps[n].step);
      return true;
    }

    function drawHand(step) {
      const bits = [];
      bits.push(`<text x="18" y="28" fill="#e8eef4" font-size="16" font-family="Sora, sans-serif">${t.palmForward}</text>`);
      bits.push(`<text x="342" y="28" fill="#8b9aab" font-size="12">${t.index}</text>`);
      bits.push(`<text x="450" y="28" fill="#8b9aab" font-size="12">${t.middle}</text>`);
      bits.push(`<text x="8" y="396" fill="#8b9aab" font-size="12">${t.thumb}</text>`);
      for (const [key, box] of Object.entries(PARTS)) {
        const [finger, link] = key.split(".");
        const [x, y, w, h] = box;
        const force = partForce(step, finger, link);
        const fill = forceColor(force);
        const ink = textColor(force);
        const rx = link === "tip" ? 18 : 10;
        bits.push(`<rect x="${x}" y="${y}" width="${w}" height="${h}" rx="${rx}" fill="${fill}" stroke="#d2d8de" stroke-width="1.5"/>`);
        bits.push(`<text x="${x + 8}" y="${y + 18}" fill="${ink}" font-size="12">${t.links[link]}</text>`);
        bits.push(`<text x="${x + 8}" y="${y + h - 8}" fill="${ink}" font-size="12" font-family="IBM Plex Mono, monospace">${fmt(force, 1)} N</text>`);
      }
      SENSORS.forEach((c, i) => {
        const reading = Number(step.tactile.raw_n[i]);
        bits.push(`<circle cx="${c[0]}" cy="${c[1]}" r="14" fill="${forceColor(reading)}" stroke="#f4f0ea" stroke-width="3"/>`);
        bits.push(`<text x="${c[0]}" y="${c[1] + 4}" text-anchor="middle" fill="${textColor(reading)}" font-size="11" font-family="IBM Plex Mono, monospace">S${i}</text>`);
      });
      bits.push(`<text x="548" y="388" fill="#8b9aab" font-size="12">${t.sensors}</text>`);
      bits.push(`<text x="548" y="412" fill="#e8eef4" font-size="12">S0 ${t.index} ${fmt(step.tactile.raw_n[0], 1)} N</text>`);
      bits.push(`<text x="548" y="434" fill="#e8eef4" font-size="12">S1 ${t.middle} ${fmt(step.tactile.raw_n[1], 1)} N</text>`);
      bits.push(`<text x="548" y="456" fill="#e8eef4" font-size="12">S2 ${t.thumb} ${fmt(step.tactile.raw_n[2], 1)} N</text>`);
      el("hand").innerHTML = bits.join("");
    }

    function render() {
      const step = steps[idx];
      prefetch(idx);
      paint(idx);
      el("tlabel").textContent = `step ${step.step} / ${steps.length}   t = ${fmt(step.time_s)} s`;
      el("k_turns").textContent = fmt(step.turns);
      el("k_omega").textContent = fmt(step.omega);
      el("k_tilt").textContent = fmt(step.tilt_deg);
      let npart = 0;
      const rows = [];
      for (let i = 0; i < 3; i++) {
        for (const link of LINKS) {
          const force = partForce(step, FINGER_KEY[i], link);
          if (force >= EPS) npart += 1;
          const sensor = link === "tip" ? `S${i}` : "—";
          const reading = link === "tip" ? fmt(step.tactile.raw_n[i], 2) : "—";
          rows.push(`<tr><td>${fingerNames[i]}</td><td>${t.links[link]}</td><td>${fmt(force, 2)}</td><td>${sensor}</td><td>${reading}</td></tr>`);
        }
      }
      const palm = partForce(step, "palm", "palm");
      if (palm >= EPS) npart += 1;
      rows.push(`<tr><td>${t.palm}</td><td>${t.palm}</td><td>${fmt(palm, 2)}</td><td>—</td><td>—</td></tr>`);
      el("k_npart").textContent = String(npart);
      el("readout").innerHTML = rows.join("");
      drawHand(step);
      el("scr").value = String(idx);
    }

    function setIdx(n) {
      if (!steps.length) return;
      idx = Math.max(0, Math.min(steps.length - 1, n));
      render();
    }
    function stop() {
      playing = false;
      if (raf) {
        cancelAnimationFrame(raf);
        raf = 0;
      }
      el("play").textContent = t.play;
    }
    function tick(now) {
      if (!playing) return;
      const target = Math.min(steps.length - 1, playIdx0 + Math.floor(((now - playOrigin) / 1000) * FPS));
      prefetch(target);
      if (frameReady(loadFrame(target))) {
        if (target !== idx) setIdx(target);
      } else {
        playOrigin = now - ((idx - playIdx0) / FPS) * 1000;
      }
      if (idx >= steps.length - 1 && frameReady(loadFrame(idx))) {
        stop();
        return;
      }
      raf = requestAnimationFrame(tick);
    }
    function togglePlay() {
      if (!steps.length) return;
      if (playing) {
        stop();
        return;
      }
      if (idx >= steps.length - 1) setIdx(0);
      playing = true;
      playIdx0 = idx;
      playOrigin = performance.now();
      el("play").textContent = t.pause;
      prefetch(idx);
      raf = requestAnimationFrame(tick);
    }

    el("play").onclick = togglePlay;
    el("prev").onclick = () => { stop(); setIdx(idx - 1); };
    el("next").onclick = () => { stop(); setIdx(idx + 1); };
    el("scr").oninput = () => { stop(); setIdx(Number(el("scr").value)); };
    root.addEventListener("keydown", (ev) => {
      if (!steps.length) return;
      if (ev.key === "ArrowLeft") { ev.preventDefault(); stop(); setIdx(idx - 1); }
      if (ev.key === "ArrowRight") { ev.preventDefault(); stop(); setIdx(idx + 1); }
      if (ev.key === " " && !ev.target.matches("button,summary")) { ev.preventDefault(); togglePlay(); }
    });

    fetch(assetBase + "timeline.json")
      .then((r) => {
        if (!r.ok) throw new Error(String(r.status));
        return r.json();
      })
      .then((data) => {
        steps = data.steps;
        vmax = 1;
        for (const step of steps) {
          vmax = Math.max(vmax, ...step.tactile.raw_n);
          for (const name of FINGER_KEY) vmax = Math.max(vmax, ...LINKS.map((lk) => step.link_forces_n[name][lk]));
          vmax = Math.max(vmax, step.link_forces_n.palm.palm);
        }
        el("vmax_label").textContent = fmt(vmax, 0) + " N";
        el("scr").max = String(steps.length - 1);
        render();
      })
      .catch((err) => {
        const status = el("status");
        status.hidden = false;
        status.textContent = t.loadError + " " + err;
      });

    return { setIdx, stop };
  }

  global.S4HandWidget = { mount };
})(window);
