const preview = document.querySelector('#hero');
const toggle = document.querySelector('#toggle');
const clock = document.querySelector('figcaption time');
let autoplay = !matchMedia('(prefers-reduced-motion: reduce)').matches && !navigator.connection?.saveData;

function updatePreview() {
  toggle.textContent = preview.paused ? '▶' : 'Ⅱ';
  toggle.setAttribute('aria-label', preview.paused ? 'Play preview' : 'Pause preview');
}
toggle.hidden = false;
toggle.onclick = () => {
  autoplay = preview.paused;
  if (autoplay) preview.play().catch(updatePreview);
  else preview.pause();
};
preview.onplay = preview.onpause = updatePreview;
preview.ontimeupdate = () => { clock.textContent = `${preview.currentTime.toFixed(1)} s`; };
preview.onerror = () => {
  clock.textContent = 'Preview unavailable';
  toggle.hidden = true;
};

const visibility = new IntersectionObserver(entries => {
  for (const { target, isIntersecting } of entries) {
    if (!isIntersecting) target.pause();
    else if (target === preview && autoplay) preview.play().catch(updatePreview);
  }
});
document.querySelectorAll('video').forEach(video => visibility.observe(video));

function whenNear(id, src, ready) {
  const root = document.getElementById(id);
  const observer = new IntersectionObserver(entries => {
    if (!entries.some(entry => entry.isIntersecting)) return;
    observer.disconnect();
    const script = document.createElement('script');
    script.src = src;
    script.onload = ready;
    script.onerror = () => {
      root.querySelector('[role=status]').textContent = 'Replay unavailable. Reload to retry.';
    };
    document.head.append(script);
  }, { rootMargin: '250px' });
  observer.observe(root);
}
whenNear('mass-sense', 'pages/mass-sense/replay.js');
whenNear('s4-hand-root', 'pages/s4-tactile-contact/widget.js', () => {
  const root = document.getElementById('s4-hand-root');
  const replay = S4HandWidget.mount(root, { assetBase: 'pages/s4-tactile-contact/' });
  new IntersectionObserver(([entry]) => {
    if (!entry.isIntersecting) replay.stop();
  }).observe(root);
});

const filters = document.querySelectorAll('[data-filter]');
for (const button of filters) {
  button.onclick = () => {
    filters.forEach(item => item.setAttribute('aria-pressed', String(item === button)));
    for (const clip of document.querySelectorAll('#gallery article')) {
      clip.hidden = button.dataset.filter !== 'all' && clip.dataset.tags !== button.dataset.filter;
    }
  };
}

function openNote() {
  const target = document.getElementById(location.hash.slice(1));
  if (target?.matches('details')) target.open = true;
}
window.addEventListener('hashchange', openNote);
openNote();
