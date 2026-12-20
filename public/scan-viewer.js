// One viewer for static pages, Worker-rendered records and dynamically inserted slips.
let openScan;
document.addEventListener('click', (event) => {
  if (event.defaultPrevented || event.button !== 0 || event.ctrlKey || event.metaKey ||
      event.shiftKey || event.altKey || !(event.target instanceof Element)) return;

  const trigger = event.target.closest('a[href^="/scans/"], [data-scan-viewer]');
  if (!trigger || trigger.hasAttribute('download') || trigger.closest('.plate-modal')) return;

  const thumb = trigger.querySelector('img');
  const src = trigger.dataset.scanViewer || trigger.getAttribute('href') || thumb?.getAttribute('src');
  if (!src?.startsWith('/scans/') || typeof HTMLDialogElement === 'undefined') return;

  event.preventDefault();
  const id = src.match(/CERT-\d+-\d+[a-z]?/i)?.[0];
  const alt = thumb?.alt || (id ? `Archival scan for ${id}` : 'Archival scan');
  openScan ??= createViewer();
  openScan(trigger, src, alt);
});

function createViewer() {
  const viewer = document.createElement('dialog');
  viewer.id = 'scan-viewer';
  viewer.className = 'plate-modal';
  viewer.setAttribute('aria-label', 'Archival scan viewer');
  viewer.innerHTML = `
    <div class="scan-tools">
      <a target="_blank" rel="noopener noreferrer">Full image ↗</a>
      <div role="group" aria-label="Magnification">
        <button type="button" id="scan-out" aria-label="Zoom out">−</button>
        <button type="button" id="scan-fit">Fit</button>
        <button type="button" id="scan-in" aria-label="Zoom in">+</button>
      </div>
      <button type="button" id="scan-close" aria-label="Close scan">✕</button>
    </div>
    <div class="scan-window" tabindex="0" role="region" aria-label="Scan details">
      <div class="scan-canvas">
        <span role="status"></span>
        <img alt="" draggable="false" hidden />
      </div>
    </div>
  `;
  document.body.append(viewer);
  let opener = null;
  const viewport = viewer.querySelector('.scan-window');
  const image = viewer.querySelector('img');
  const full = viewer.querySelector('a');
  const message = viewer.querySelector('span');
  const plus = viewer.querySelector('#scan-in');
  const minus = viewer.querySelector('#scan-out');
  const fit = viewer.querySelector('#scan-fit');
  const close = viewer.querySelector('#scan-close');
  let scale = 1;
  let drag = null;

  // Preserve the point being inspected as the scan grows beyond the viewport.
  function zoom(value, x = viewport.clientWidth / 2, y = viewport.clientHeight / 2) {
    if (image.hidden || !image.naturalWidth) return;
    const before = image.getBoundingClientRect();
    const origin = viewport.getBoundingClientRect();
    const u = (origin.left + x - before.left) / before.width;
    const v = (origin.top + y - before.top) / before.height;
    const fitted = Math.min(viewport.clientWidth / image.naturalWidth, viewport.clientHeight / image.naturalHeight, 1);
    scale = Math.max(1, Math.min(8, value));
    image.style.width = `${Math.floor(image.naturalWidth * fitted * scale)}px`;
    viewport.scrollLeft = u * image.offsetWidth - x;
    viewport.scrollTop = v * image.offsetHeight - y;
    minus.disabled = fit.disabled = scale === 1;
    plus.disabled = scale === 8;
    image.classList.toggle('magnified', scale > 1);
  }

  function open(trigger, src, alt) {
    opener = trigger;
    image.hidden = true;
    plus.disabled = minus.disabled = fit.disabled = true;
    message.textContent = 'Loading scan…';
    viewer.showModal();
    close.focus();
    full.href = src;
    image.alt = alt;
    image.src = src;
  }

  image.addEventListener('load', () => {
    message.textContent = '';
    image.hidden = false;
    zoom(1);
  });
  image.addEventListener('error', () => {
    message.textContent = 'Unable to load this scan. Try the original archive.';
  });
  plus.addEventListener('click', () => zoom(scale * 2));
  minus.addEventListener('click', () => zoom(scale / 2));
  fit.addEventListener('click', () => zoom(1));
  viewer.addEventListener('keydown', (event) => {
    if (event.ctrlKey || event.metaKey || event.altKey) return;
    if (event.key === '+' || event.key === '=') zoom(scale * 2);
    if (event.key === '-') zoom(scale / 2);
    if (event.key === '0') zoom(1);
  });
  window.addEventListener('resize', () => {
    if (viewer.open) zoom(scale);
  });

  // Touch uses native scrolling. Mouse users can grab the enlarged image.
  image.addEventListener('click', (ev) => {
    if (scale === 1) zoom(2, ev.offsetX + image.offsetLeft, ev.offsetY + image.offsetTop);
  });
  image.addEventListener('pointerdown', (ev) => {
    if (scale === 1 || ev.pointerType === 'touch' || ev.button !== 0) return;
    image.setPointerCapture(ev.pointerId);
    drag = { x: ev.clientX + viewport.scrollLeft, y: ev.clientY + viewport.scrollTop };
  });
  image.addEventListener('pointermove', (ev) => {
    if (!drag) return;
    viewport.scrollLeft = drag.x - ev.clientX;
    viewport.scrollTop = drag.y - ev.clientY;
  });
  image.addEventListener('lostpointercapture', () => { drag = null; });
  close.addEventListener('click', () => viewer.close());
  viewer.addEventListener('click', (event) => {
    event.stopPropagation();
    if (event.target === viewer) viewer.close();
  });
  viewer.addEventListener('close', () => {
    if (viewer.open) return;
    drag = null;
    image.removeAttribute('src');
    opener?.focus({ preventScroll: true });
    opener = null;
  });

  return open;
}
