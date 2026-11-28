import { useEffect, useState } from 'preact/hooks';
import { put } from '../lib/api.js';
import { paperFor } from '../lib/pattern.js';
import { Avatar, firstName, toast } from './ui.jsx';
import { IconStar, IconTick } from './icons.jsx';
import { WishlistLinks, SantaSeal, hostOf } from './Wishlists.jsx';
import { buzz } from '../lib/motion.js';

/**
 * Someone's gift tag, read-only. Used for your own person (Gift, and the members view) and for
 * everyone else in a group. `mine` adds the wax seal and the "To:" line.
 */
export function PersonTag({ group, person: r, fresh, mine, toLine = true, askable }) {
  const paper = paperFor(r.id, 30);
  const sizes = Object.entries(r.sizes).filter(([, v]) => v);
  const favs = [['Colours', r.favourites.colours], ['Treats', r.favourites.snacks], ['Stores', r.favourites.stores]].filter(([, v]) => v);
  return (
    <div class={`tag-wrap recipient ${fresh ? 'fresh' : ''} ${mine ? 'is-mine' : ''}`}>
      {mine && <SantaSeal size={92} class="seal-on-tag" />}
      <article class="tag recipient-tag">
        <div class="paper-strip" style={{ backgroundImage: paper.css, backgroundColor: paper.paper }} aria-hidden="true" />
        <div class="recipient-head">
          <Avatar person={r} size={128} />
          {toLine && <p class="to-line"><span class="hand">To:</span></p>}
          <h1 class={`big-name ${toLine ? '' : 'no-to'}`}>{r.name}</h1>
          {r.instagram && <a class="insta" href={`https://instagram.com/${encodeURIComponent(r.instagram)}`} target="_blank" rel="noopener noreferrer">@{r.instagram}</a>}
          {group && <p class="small muted budget-line">{group.budget ? `$${group.budget} limit, ` : ''}{group.milestone.text.replace(/^Exchange /, 'exchange ')}</p>}
        </div>

        {r.about ? <p class="about">{r.about}</p> : <p class="about muted">{firstName(r.name)} hasn’t written anything about themselves yet. A mystery!{askable ? ' You can ask them something below.' : ''}</p>}

        {sizes.length > 0 && (
          <>
            <hr class="rule" />
            <h3>Sizes</h3>
            <dl class="sizes">
              {sizes.map(([k, v]) => <div key={k}><dt>{k[0].toUpperCase() + k.slice(1)}</dt><dd>{v}</dd></div>)}
            </dl>
          </>
        )}
        {favs.length > 0 && (
          <>
            <hr class="rule" />
            <h3>Favourite things</h3>
            <dl class="favs">
              {favs.map(([k, v]) => <div key={k}><dt>{k}</dt><dd>{v}</dd></div>)}
            </dl>
          </>
        )}
        {r.pleaseNo && (
          <>
            <hr class="rule" />
            <h3>Please, no</h3>
            <p class="please-no-text">{r.pleaseNo}</p>
          </>
        )}
        {r.shipTo && <ShipTo address={r.shipTo} name={firstName(r.name)} />}
      </article>
    </div>
  );
}

function ShipTo({ address, name }) {
  const copy = async () => {
    try { await navigator.clipboard.writeText(address); buzz(8); toast('Address copied'); }
    catch { toast('Press and hold the address to copy it'); }
  };
  return (
    <>
      <hr class="rule" />
      <div class="ship-to">
        <p class="ship-to-label"><span class="hand">Ship to</span></p>
        <address>{address}</address>
        <div class="row">
          <p class="small muted">Only you, {name} and the organisers can see this.</p>
          <span class="spacer" />
          <button class="btn small quiet" onClick={copy}>Copy</button>
        </div>
      </div>
    </>
  );
}

/** Gift ideas and outside wishlists. Ticks only when `canTick` (you're this person's Santa). */
export function IdeaList({ groupId, ideas: initial, wishlists = [], name, canTick }) {
  const [ideas, setIdeas] = useState(initial);
  useEffect(() => setIdeas(initial), [initial]);
  const sorted = [...ideas].sort((a, b) => (b.starred - a.starred));
  const toggle = async (idea) => {
    const gotIt = !idea.gotIt;
    buzz(gotIt ? [10, 30, 10] : 6);
    setIdeas(ideas.map((i) => (i.id === idea.id ? { ...i, gotIt } : i)));
    try { await put(`/groups/${groupId}/ideas/${idea.id}/got-it`, { gotIt }); }
    catch (e) { toast(e.message); setIdeas(ideas); }
  };
  const empty = ideas.length === 0 && wishlists.length === 0;
  return (
    <section class="sheet ideas-sheet" aria-labelledby="their-ideas">
      <h2 id="their-ideas">{name}’s wish list</h2>
      {empty ? (
        <div class="empty-ideas">
          <p class="hand">Hmm…</p>
          <p class="muted">No ideas yet.{canTick ? ` Ask ${name} a question below, or check back.` : ' Check back closer to the day.'} We’ll keep this list up to date.</p>
        </div>
      ) : (
        <>
          {canTick && ideas.length > 0 && <p class="small muted">Tick what you’ve bought. Only you can see the ticks.</p>}
          <WishlistLinks links={wishlists} heading={ideas.length ? `${name}’s lists elsewhere` : null} />
          {ideas.length > 0 && (
            <ol class={`idea-list ${canTick ? '' : 'read-only'}`}>
              {sorted.map((idea) => (
                <li key={idea.id} class={`idea ${idea.starred ? 'starred' : ''} ${canTick && idea.gotIt ? 'got' : ''}`}>
                  {idea.linkImage ? <img class="idea-img" src={idea.linkImage} alt="" loading="lazy" referrerpolicy="no-referrer" /> : <span class="idea-img blank" aria-hidden="true"><IconStar filled={idea.starred} /></span>}
                  <div class="idea-body">
                    {idea.starred && <p class="really"><IconStar filled /> Really wants this</p>}
                    <p class="idea-title">{idea.url ? <a href={idea.url} target="_blank" rel="noopener noreferrer">{idea.title}</a> : idea.title}</p>
                    {(idea.price || idea.url) && (
                      <p class="idea-meta small">
                        {idea.price && <span class="price">{idea.price}</span>}
                        {idea.url && <a href={idea.url} target="_blank" rel="noopener noreferrer" class="muted">{hostOf(idea.url)}</a>}
                      </p>
                    )}
                    {idea.note && <p class="small idea-note">{idea.note}</p>}
                  </div>
                  {canTick && (
                    <label class="check got-it" title="Only you can see this">
                      <input type="checkbox" checked={!!idea.gotIt} onChange={() => toggle(idea)} />
                      <span class="box"><IconTick /></span>
                      <span class="sr-only">Got it</span>
                    </label>
                  )}
                </li>
              ))}
            </ol>
          )}
        </>
      )}
    </section>
  );
}
