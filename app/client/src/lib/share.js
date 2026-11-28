// Share a link the way phones like to: the share sheet if there is one, otherwise copy it.
export async function shareText({ title, text, url }) {
  if (navigator.share) {
    try { await navigator.share({ title, text, url }); return 'shared'; }
    catch (e) { if (e.name === 'AbortError') return 'cancelled'; }
  }
  const value = url ? `${text ? text + ' ' : ''}${url}` : text;
  try { await navigator.clipboard.writeText(value); return 'copied'; }
  catch {
    const ta = document.createElement('textarea');
    ta.value = value; document.body.appendChild(ta); ta.select();
    document.execCommand('copy'); ta.remove();
    return 'copied';
  }
}
