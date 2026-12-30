(() => {
  const root = document.querySelector("#mass-sense");
  const get = selector => root.querySelector(selector);
  const base = new URL(".", document.currentScript.src);
  const video = get("video");
  const canvas = get("canvas");
  const play = get("#sense-play");
  const slider = get("input");
  const status = get("#sense-status");
  const dip = get("#sense-dip");
  const tabs = get(".sense-switch");
  const fmt = n => `${n.toFixed(2)}×`;
  let active, fps, warmup, step, pending, animation;
  let load, movie;

  function draw() {
    if (!active) return;
    const w = canvas.clientWidth, h = canvas.clientHeight;
    const ratio = window.devicePixelRatio || 1;
    canvas.width = w * ratio;
    canvas.height = h * ratio;
    const ctx = canvas.getContext("2d");
    ctx.scale(ratio, ratio);
    const x = i => 23 + (w - 31) * i / active.values.length;
    const y = value => 12 + (h - 42) * (4 - value) / 3;
    function line(points, color, width = 1) {
      ctx.beginPath();
      for (const [a, b] of points) ctx.lineTo(a, b);
      ctx.lineWidth = width;
      ctx.strokeStyle = color;
      ctx.stroke();
    }
    ctx.font = "12px monospace";
    ctx.fillStyle = "#afbfce";
    for (let n = 1; n <= 4; n++) {
      ctx.fillText(n, 2, y(n) + 4);
      line([[x(0), y(n)], [w - 8, y(n)]], "#364350");
    }
    for (let t = 0; t <= 20; t += 5) {
      ctx.textAlign = t === 0 ? "left" : t === 20 ? "right" : "center";
      ctx.fillText(`${t}s`, x(t * fps), h - 7);
    }
    ctx.setLineDash([5, 5]);
    line([[x(0), y(active.mass)], [w - 8, y(active.mass)]], "#ffb552", 1.8);
    ctx.setLineDash([]);
    const path = active.values.map((v, i) => [x(i), y(v)]);
    line(path, "#41756e", 1.5);
    line(path.slice(0, step + 1), "#73e2c7", 2);
    line([[x(step), y(4)], [x(step), y(1)]], "#c7d8e5");
    ctx.beginPath();
    ctx.arc(...path[step], 4.5, 0, 2 * Math.PI);
    ctx.fillStyle = "#73e2c7";
    ctx.fill();
  }

  function show(i) {
    if (i === step) return;
    step = i;
    slider.value = i;
    const time = `${(i / fps).toFixed(2)} s`;
    const value = fmt(active.values[i]);
    get("#sense-now").textContent = value;
    get("#sense-time").textContent = time;
    slider.setAttribute("aria-valuetext", `${time}, estimate ${value}`);
    draw();
  }

  async function select(trial, i = 0) {
    load?.abort();
    load = new AbortController();
    const { signal } = load;
    // A queued tick from the previous clip can overwrite the requested seek.
    cancelAnimationFrame(animation);
    video.pause();
    video.removeAttribute("src");
    video.load();
    if (movie) URL.revokeObjectURL(movie);
    active = trial;
    step = null;
    pending = i;
    for (const tab of tabs.children) {
      tab.setAttribute("aria-pressed", Number(tab.value) === trial.mass);
    }
    play.disabled = slider.disabled = true;
    play.textContent = "Play";
    status.textContent = "Loading replay…";
    get("#sense-true").textContent = fmt(trial.mass);
    video.poster = new URL(`${trial.file}.jpg`, base);
    show(i);
    // These small clips must also seek on static servers without range support.
    try {
      const response = await fetch(new URL(`${trial.file}.mp4`, base), { signal });
      if (!response.ok) throw Error(response.status);
      const clip = await response.blob();
      if (signal.aborted) return;
      movie = URL.createObjectURL(clip);
      video.src = movie;
    } catch {
      if (!signal.aborted) status.textContent = "Could not load video. Select a mass to retry.";
    }
  }

  video.addEventListener("loadedmetadata", () => {
    if (!active || video.currentSrc !== movie) return;
    video.currentTime = pending / fps;
    show(pending);
    const values = active.values.slice(warmup);
    const mean = values.reduce((a, b) => a + b, 0) / values.length;
    const sd = Math.sqrt(values.reduce((a, b) => a + (b - mean) ** 2, 0) / values.length);
    status.textContent = `This trial after 0.64 s: mean ${fmt(mean)} · SD ${sd.toFixed(3)}×`;
    play.disabled = slider.disabled = false;
  });
  video.addEventListener("error", () => {
    status.textContent = "Video unavailable. Select another mass or reload to retry.";
    play.disabled = slider.disabled = true;
  });
  function tick() {
    if (video.paused) return;
    show(Math.min(active.values.length - 1, Math.floor(video.currentTime * fps + .0001)));
    if (!video.paused) animation = requestAnimationFrame(tick);
  }
  video.addEventListener("play", () => {
    play.textContent = "Pause";
    tick();
  });
  video.addEventListener("pause", () => {
    cancelAnimationFrame(animation);
    play.textContent = video.ended ? "Replay" : "Play";
  });
  video.addEventListener("ended", () => show(active.values.length - 1));
  play.onclick = async () => {
    if (!video.paused) return video.pause();
    try {
      if (video.ended) video.currentTime = 0;
      await video.play();
    } catch (e) {
      if (e.name !== "AbortError") status.textContent = "Playback failed. Reload to retry.";
    }
  };
  slider.oninput = () => {
    video.pause();
    video.currentTime = slider.valueAsNumber / fps;
    show(slider.valueAsNumber);
  };
  new ResizeObserver(draw).observe(canvas);
  fetch(new URL("traces.json", base)).then(r => {
    if (!r.ok) throw Error(r.status);
    return r.json();
  }).then(data => {
    fps = data.fps;
    warmup = data.warmup;
    const trials = data.cases.sort((a, b) => a.mass - b.mass);
    for (const trial of trials) {
      const tab = document.createElement("button");
      tab.type = "button";
      tab.textContent = `${trial.mass}×`;
      tab.value = trial.mass;
      tab.onclick = () => select(trial);
      tabs.append(tab);
    }
    dip.hidden = false;
    dip.onclick = () => select(trials.find(t => t.mass === 3.8), 93);
    select(trials.find(t => t.mass === 3));
  }).catch(() => {
    status.textContent = "Estimates unavailable. Watch the 3× trial or reload to retry.";
    video.src = new URL("mass-30.mp4", base);
    video.controls = true;
    get(".sense-controls").style.display = "none";
  });
})();
