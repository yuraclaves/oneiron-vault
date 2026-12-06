export function esc(s) {
  return String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
}

// Avatar par défaut : silhouette de mog ou de chocobo sur un rond coloré (stable pour un même joueur).
const SILS = ['mog-a', 'mog-b', 'mog-c', 'chocobo-a', 'chocobo-b', 'chocobo-c'];
const COLORS = ['#ff86bd', '#5ee0f0', '#ffd04d', '#a6f08a', '#b99bff', '#ff9f6b', '#7fb2ff', '#f27ad8'];
function hash(s) {
  let h = 2166136261;
  for (const c of String(s)) h = Math.imul(h ^ c.codePointAt(0), 16777619);
  h ^= h >>> 16; h = Math.imul(h, 0x85ebca6b); h ^= h >>> 13; h = Math.imul(h, 0xc2b2ae35); h ^= h >>> 16; // mélange final
  return h >>> 0;
}
/** p : { id?, name, avatar? } ; size : 'sm' | 'md' | 'lg' | 'xl' */
export function avatar(p, size = 'md') {
  if (p && p.avatar) return `<span class="av av-${size}"><img src="${esc(p.avatar)}" alt="" loading="lazy" decoding="async"></span>`;
  const h = hash((p && p.name ? p.name.toLowerCase() : '') || (p && p.id) || '?');
  const sil = SILS[h % SILS.length];
  const col = COLORS[(h >>> 4) % COLORS.length];
  return `<span class="av av-${size} av-default" style="--av:${col}" aria-hidden="true"><i class="${sil}"></i></span>`;
}
