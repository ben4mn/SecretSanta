import { IconLink } from './icons.jsx';

export const STORE_NAMES = { amazon: 'Amazon', target: 'Target', etsy: 'Etsy', walmart: 'Walmart' };
export const hostOf = (url) => { try { return new URL(url).hostname.replace(/^www\./, ''); } catch { return ''; } };
export const wishlistTitle = (w) => w.label || (STORE_NAMES[w.store] ? `${STORE_NAMES[w.store]} wishlist` : 'Wishlist');

/** A little ink stamp for each store we know; a plain link mark for anything else. */
export function StoreMark({ store }) {
  const glyph = {
    amazon: <><text x="20" y="25" text-anchor="middle" class="sm-letter">a</text><path d="M11 27.5c5 3.4 13 3.4 18 0" stroke="#f0a640" stroke-width="2.4" fill="none" stroke-linecap="round" /><path d="M26.4 25.6l2.9 1.7-1.2 3" stroke="#f0a640" stroke-width="2" fill="none" stroke-linecap="round" stroke-linejoin="round" /></>,
    target: <><circle cx="20" cy="20" r="10.5" fill="none" stroke="#fff6ea" stroke-width="3.6" /><circle cx="20" cy="20" r="4.2" fill="#fff6ea" /></>,
    etsy: <text x="20" y="27" text-anchor="middle" class="sm-letter sm-serif">E</text>,
    walmart: <g stroke="#ffc83d" stroke-width="3.4" stroke-linecap="round">{[0, 60, 120, 180, 240, 300].map((a) => <path key={a} d="M20 16.6V9.6" transform={`rotate(${a} 20 20)`} />)}</g>,
  }[store];
  return (
    <span class={`store-mark ${store ? `sm-${store}` : 'sm-other'}`} aria-hidden="true">
      {glyph ? <svg viewBox="0 0 40 40">{glyph}</svg> : <IconLink />}
    </span>
  );
}

/** The outside wishlists, read-only: shown wherever gift ideas are. */
export function WishlistLinks({ links, heading }) {
  if (!links?.length) return null;
  return (
    <div class="wishlists">
      {heading && <h3 class="wishlists-h">{heading}</h3>}
      <ul class="wishlist-list">
        {links.map((w) => (
          <li key={w.id || w.url}>
            <a class="wishlist" href={w.url} target="_blank" rel="noopener noreferrer">
              <StoreMark store={w.store} />
              <span class="wishlist-text">
                <b>{wishlistTitle(w)}</b>
                <span class="small muted">{STORE_NAMES[w.store] && w.label ? `${STORE_NAMES[w.store]} · ` : ''}{hostOf(w.url)}</span>
              </span>
              <span class="wishlist-go" aria-hidden="true">↗</span>
            </a>
          </li>
        ))}
      </ul>
    </div>
  );
}

/** The wax seal that marks your own person. */
export function SantaSeal({ size = 96, class: cls = '' }) {
  return (
    <span class={`santa-seal ${cls}`} style={{ '--seal': `${size}px` }} role="img" aria-label="You’re their Santa">
      <svg viewBox="0 0 64 64" aria-hidden="true">
        <path d="M32 4c6 0 9 3 13 4.5s8 1.5 10 6-1 8 .5 12.5 4.5 8 2.5 12.5-6.5 5-9 9-3 8.5-8 10-8-2-12-1.5S22 61 18 59s-4-6.5-7.5-9.5S3 45 2.5 40.5s3-7.5 3-12-3.5-8-1.5-12.5S12 11 16 8.5 26 4 32 4z" fill="#9e2a2b" />
        <circle cx="32" cy="32" r="22" fill="none" stroke="#771c1f" stroke-width="2.2" opacity=".8" />
        <circle cx="32" cy="32" r="19.5" fill="none" stroke="#e6c27c" stroke-width=".9" stroke-dasharray="1.6 2.2" opacity=".7" />
      </svg>
      <span class="santa-seal-text" aria-hidden="true">You’re their<br />Santa</span>
    </span>
  );
}
