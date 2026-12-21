import { shareText } from './shareText';

async function exportText(button: HTMLButtonElement, section: HTMLElement) {
  const url = button.dataset.share;
  const payload = url ?? section.querySelector<HTMLElement>(`[data-text="${button.dataset.format}"]`)!.textContent!;
  const status = section.querySelector<HTMLElement>('.w-tools [role=status]')!;
  await shareText(payload, status, Boolean(url));
}

// The enlarged panel starts at either 38–41% or 50% of a proof plate.
// Sample the vertical center below the masthead. A plain divider indicates
// equal panels. If we cannot sample the scan, keep the wider crop.
function fitClipping(scan: HTMLElement) {
  const image = scan.querySelector('img')!;
  function measure() {
    if (!image.naturalWidth) return;
    const strip = document.createElement('canvas');
    strip.width = 1;
    strip.height = 64;
    const ctx = strip.getContext('2d');
    if (!ctx) return;
    try {
      ctx.drawImage(image, image.naturalWidth / 2 - 1, image.naturalHeight * .4,
        1, image.naturalHeight * .48, 0, 0, 1, strip.height);
      const pixels = ctx.getImageData(0, 0, 1, strip.height).data;
      const values = pixels.filter((_, i) => i % 4 === 0);
      // Allow small variations from WebP compression in a solid gutter.
      if (Math.max(...values) - Math.min(...values) <= 8) scan.dataset.panels = 'equal';
    } catch { /* A remote image can still be displayed without pixel access. */ }
  }
  if (image.complete) measure();
  else image.addEventListener('load', measure, { once: true });
}

export function enhanceScans(root: ParentNode) {
  for (const scan of root.querySelectorAll<HTMLElement>('.w-scan')) {
    if (scan.dataset.layout === 'full' || scan.dataset.crop) continue;
    if (scan.dataset.layout === 'slip') fitClipping(scan);
    const tabs = scan.querySelector<HTMLElement>('.w-tabs')!;
    const buttons = tabs.querySelectorAll<HTMLButtonElement>('button');
    scan.dataset.crop = 'clipping';
    tabs.hidden = false;
    for (const button of buttons) {
      button.addEventListener('click', () => {
        scan.dataset.crop = button.dataset.crop;
        for (const tab of buttons) tab.setAttribute('aria-pressed', String(tab === button));
      });
    }
  }
}

export function enhanceWitnesses(root: ParentNode) {
  enhanceScans(root);
  for (const section of root.querySelectorAll<HTMLElement>('.slip-witness-detail')) {
    const tools = section.querySelector<HTMLElement>('.w-tools')!;
    tools.hidden = false;
    for (const button of tools.querySelectorAll('button')) {
      button.addEventListener('click', () => void exportText(button, section));
    }
  }
}
