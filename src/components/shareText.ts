// Share a canonical link when the device supports it. A cancelled share
// leaves the clipboard untouched. Plain text always goes to the clipboard.
export async function shareText(payload: string, status: HTMLElement, share = false) {
  if (share && navigator.share) {
    try {
      await navigator.share({ url: payload, title: document.title });
      return;
    } catch (error) {
      if (error instanceof DOMException && error.name === 'AbortError') return;
    }
  }
  try {
    await navigator.clipboard.writeText(payload);
    status.textContent = share ? 'Link copied' : 'Copied ✓';
    setTimeout(() => { status.textContent = ''; }, 2200);
  } catch {
    const field = document.createElement('textarea');
    field.setAttribute('aria-label', 'Select and copy this text');
    field.readOnly = true;
    field.value = payload;
    status.after(field);
    field.focus();
    field.select();
    field.addEventListener('blur', () => field.remove(), { once: true });
  }
}
