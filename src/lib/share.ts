export async function copyTextToClipboard(text: string): Promise<boolean> {
  if (navigator.clipboard && window.isSecureContext) {
    try {
      await navigator.clipboard.writeText(text);
      return true;
    } catch {
      // Fallback below
    }
  }

  try {
    const textarea = document.createElement('textarea');
    textarea.value = text;
    textarea.setAttribute('readonly', '');
    textarea.style.position = 'fixed';
    textarea.style.opacity = '0';
    document.body.appendChild(textarea);
    textarea.focus();
    textarea.select();
    const copied = document.execCommand('copy');
    document.body.removeChild(textarea);
    return copied;
  } catch {
    return false;
  }
}

/** Devuelve 'shared' si usó Web Share API, 'copied' si copió al portapapeles, o 'failed'. */
export async function shareRoomLink(code: string): Promise<'shared' | 'copied' | 'failed'> {
  const shareUrl = `${window.location.origin}${window.location.pathname}?room=${code}`;
  if (typeof navigator.share === 'function') {
    try {
      await navigator.share({
        title: 'Únete a mi sala de Píntalo',
        text: `Entra a mi sala de Píntalo con el código ${code}`,
        url: shareUrl,
      });
      return 'shared';
    } catch {
      // Fallback to clipboard copy if share is dismissed or unavailable
    }
  }

  const ok = await copyTextToClipboard(shareUrl);
  return ok ? 'copied' : 'failed';
}
