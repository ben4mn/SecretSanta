import { useEffect, useRef, useState } from 'preact/hooks';
import { api, patch, post, put, del } from '../lib/api.js';
import { refreshMe } from '../store.js';
import { paperFor } from '../lib/pattern.js';
import { Avatar, BottomSheet, Field, AutoTextarea, TopBar, toast, firstName } from '../components/ui.jsx';
import { IconCamera, IconDown, IconLink, IconPencil, IconPlus, IconStar, IconTrash, IconUp, IconTick } from '../components/icons.jsx';
import { PhotoCropper } from '../components/PhotoCropper.jsx';
import { StoreMark, STORE_NAMES, wishlistTitle, hostOf as hostOfUrl } from '../components/Wishlists.jsx';
import { buzz } from '../lib/motion.js';

const FIELDS = ['name', 'instagram', 'about', 'sizeShirt', 'sizePants', 'sizeShoe', 'sizeRing', 'favColours', 'favSnacks', 'favStores', 'pleaseNo', 'shippingAddress'];

function fromMe(me) {
  return {
    name: me.name || '', instagram: me.instagram || '', about: me.about || '',
    sizeShirt: me.sizes.shirt || '', sizePants: me.sizes.pants || '', sizeShoe: me.sizes.shoe || '', sizeRing: me.sizes.ring || '',
    favColours: me.favourites.colours || '', favSnacks: me.favourites.snacks || '', favStores: me.favourites.stores || '',
    pleaseNo: me.pleaseNo || '', shippingAddress: me.address || '',
  };
}

export function MyTag({ data }) {
  const me = data.me;
  const [form, setForm] = useState(() => fromMe(me));
  const saved = useRef(fromMe(me));
  const [errors, setErrors] = useState({});
  const [status, setStatus] = useState(null);
  const [photo, setPhoto] = useState(me.photo);
  const [cropFile, setCropFile] = useState(null);
  const welcome = new URLSearchParams(location.search).has('welcome');

  const set = (k) => (e) => setForm((f) => ({ ...f, [k]: e.currentTarget.value }));

  const save = async () => {
    const changed = Object.fromEntries(FIELDS.filter((k) => form[k] !== saved.current[k]).map((k) => [k, form[k]]));
    if (!Object.keys(changed).length) return;
    setStatus('saving');
    try {
      await patch('/me/profile', changed);
      saved.current = { ...saved.current, ...changed };
      setErrors({});
      setStatus('saved');
      refreshMe();
    } catch (e) {
      setStatus(null);
      if (e.field) setErrors({ [e.field === 'instagram' ? 'instagram' : e.field]: e.message });
      else toast(e.message);
    }
  };
  // Save as you go: on blur, and when leaving the page.
  useEffect(() => {
    const t = setTimeout(save, 1200);
    return () => clearTimeout(t);
  }, [form]);

  const onPhoto = async (blob) => {
    setCropFile(null);
    const fd = new FormData();
    fd.append('photo', blob, 'photo.jpg');
    setStatus('saving');
    try {
      const r = await api('/me/photo', { method: 'POST', form: fd });
      setPhoto(r.photo);
      setStatus('saved');
      buzz(10);
      refreshMe();
    } catch (e) { setStatus(null); toast(e.message); }
  };

  const person = { id: me.id, name: form.name || me.name, photo };
  const paper = paperFor(me.id, 30);

  return (
    <div class="mytag">
      <TopBar title="My gift tag">
        <span class={`save-state ${status || ''}`} aria-live="polite">
          {status === 'saving' ? 'Saving…' : status === 'saved' ? <><IconTick /> Saved</> : ''}
        </span>
      </TopBar>

      {welcome && (
        <div class="welcome-note on-table">
          <p class="hand">You’re in!</p>
          <p>Now fill in your tag. Everyone in your exchange can see it, so be helpful. Your address only goes to your Santa. Everything saves as you type.</p>
        </div>
      )}

      <div class="tag-wrap">
        <div class="tag my-tag-card">
          <div class="paper-strip" style={{ backgroundImage: paper.css, backgroundColor: paper.paper }} aria-hidden="true" />
          <div class="photo-pick">
            <label class="photo-btn" aria-label={photo ? 'Change your photo' : 'Add a photo'}>
              <Avatar person={person} size={112} />
              <span class="photo-badge"><IconCamera /></span>
              <input type="file" accept="image/*" class="sr-only" onChange={(e) => { const f = e.currentTarget.files?.[0]; e.currentTarget.value = ''; if (f) setCropFile(f); }} />
            </label>
            <p class="small muted">{photo ? 'Tap to change your photo' : 'Add a photo so your Santa can picture you'}</p>
          </div>
          <Field label="Your name" error={errors.name}>
            <input class="input" value={form.name} onInput={set('name')} onBlur={save} autocomplete="name" maxLength={60} />
          </Field>
          <Field label="A little about you" hint="Hobbies, what you’re into lately, your coffee order.">
            <AutoTextarea value={form.about} onInput={set('about')} onBlur={save} maxLength={400} placeholder="Into sourdough, bad puns and cold plunges…" />
          </Field>
          <Field label="Instagram" error={errors.instagram} hint="Optional. Lets your Santa snoop for ideas.">
            <span class="input-prefix"><b>@</b><input class="input" value={form.instagram} onInput={set('instagram')} onBlur={save} autocapitalize="none" autocorrect="off" spellcheck={false} maxLength={40} placeholder="yourhandle" /></span>
          </Field>
        </div>
      </div>

      <section class="sheet" aria-labelledby="sizes-h">
        <h2 id="sizes-h">Sizes</h2>
        <p class="small muted">Only fill in what you’re happy to share.</p>
        <div class="grid-2" style={{ marginTop: '14px' }}>
          <Field label="Shirt"><input class="input" value={form.sizeShirt} onInput={set('sizeShirt')} onBlur={save} placeholder="M" maxLength={30} /></Field>
          <Field label="Pants"><input class="input" value={form.sizePants} onInput={set('sizePants')} onBlur={save} placeholder="32×30" maxLength={30} /></Field>
          <Field label="Shoe"><input class="input" value={form.sizeShoe} onInput={set('sizeShoe')} onBlur={save} placeholder="10.5" maxLength={30} /></Field>
          <Field label="Ring"><input class="input" value={form.sizeRing} onInput={set('sizeRing')} onBlur={save} placeholder="7" maxLength={30} /></Field>
        </div>
      </section>

      <section class="sheet" aria-labelledby="fav-h">
        <h2 id="fav-h">Favourite things</h2>
        <Field label="Colours"><input class="input" value={form.favColours} onInput={set('favColours')} onBlur={save} placeholder="Forest green, mustard" maxLength={200} /></Field>
        <Field label="Snacks and treats"><input class="input" value={form.favSnacks} onInput={set('favSnacks')} onBlur={save} placeholder="Dark chocolate, salted anything" maxLength={200} /></Field>
        <Field label="Stores"><input class="input" value={form.favStores} onInput={set('favStores')} onBlur={save} placeholder="REI, Target, the local bookshop" maxLength={200} /></Field>
      </section>

      <section class="sheet please-no" aria-labelledby="no-h">
        <h2 id="no-h">Please, no</h2>
        <Field label="Things you don’t want or can’t use" hint="Allergies, clutter, scented candles…">
          <AutoTextarea value={form.pleaseNo} onInput={set('pleaseNo')} onBlur={save} maxLength={300} placeholder="No more mugs, I’m begging" />
        </Field>
      </section>

      <section class="sheet ship-sheet" aria-labelledby="ship-h">
        <h2 id="ship-h">Ship to</h2>
        <p class="small muted">Optional, for a Santa who’d rather post it. Only you, your Santa and the organisers can see this. Nobody else in the exchange can.</p>
        <Field label="Your address">
          <AutoTextarea value={form.shippingAddress} onInput={set('shippingAddress')} onBlur={save} maxLength={400} placeholder={'Name\nStreet\nTown, State ZIP'} autocomplete="shipping street-address" />
        </Field>
      </section>

      <Ideas ideas={me.ideas} name={firstName(me.name)} />

      <Wishlists links={me.wishlists} />

      {cropFile && <PhotoCropper file={cropFile} onCancel={() => setCropFile(null)} onDone={onPhoto} />}

      <SignOut />
    </div>
  );
}

function SignOut() {
  const out = async () => { await post('/auth/logout'); location.href = '/signin'; };
  return <div class="center on-table" style={{ marginTop: '28px' }}><button class="link table-muted" onClick={out}>Sign out of this phone</button></div>;
}

// ---------------------------------------------------------------------------
function hostOf(url) { try { return new URL(url).hostname.replace(/^www\./, ''); } catch { return ''; } }

function Ideas({ ideas: initial, name }) {
  const [ideas, setIdeas] = useState(initial);
  const [editing, setEditing] = useState(null); // idea object, or {} for new
  useEffect(() => setIdeas(initial), [initial]);

  const move = async (i, dir) => {
    const next = [...ideas];
    const j = i + dir;
    if (j < 0 || j >= next.length) return;
    [next[i], next[j]] = [next[j], next[i]];
    setIdeas(next);
    buzz(6);
    try { setIdeas((await post('/me/ideas/order', { ids: next.map((x) => x.id) })).ideas); } catch (e) { toast(e.message); }
  };
  const toggleStar = async (idea) => {
    buzz(8);
    setIdeas(ideas.map((x) => (x.id === idea.id ? { ...x, starred: !x.starred } : x)));
    try { setIdeas((await patch(`/me/ideas/${idea.id}`, { starred: !idea.starred })).ideas); refreshMe(); } catch (e) { toast(e.message); }
  };

  return (
    <section class="sheet ideas-sheet" aria-labelledby="ideas-h">
      <div class="row">
        <h2 id="ideas-h">Gift ideas</h2>
        <span class="spacer" />
        {ideas.length > 0 && <span class="small muted">{ideas.length} on the list</span>}
      </div>
      {ideas.length === 0 ? (
        <div class="empty-ideas">
          <p class="hand">Dear Santa…</p>
          <p class="muted">Your list is empty, {name}. Even one idea helps. Paste a link and we’ll grab the picture.</p>
        </div>
      ) : (
        <ol class="idea-list">
          {ideas.map((idea, i) => (
            <li key={idea.id} class={`idea ${idea.starred ? 'starred' : ''}`}>
              {idea.linkImage ? <img class="idea-img" src={idea.linkImage} alt="" loading="lazy" referrerpolicy="no-referrer" /> : <span class="idea-img blank" aria-hidden="true"><IconLink /></span>}
              <div class="idea-body">
                <p class="idea-title">{idea.title}</p>
                {(idea.price || idea.url) && (
                  <p class="idea-meta small">
                    {idea.price && <span class="price">{idea.price}</span>}
                    {idea.url && <a href={idea.url} target="_blank" rel="noopener noreferrer" class="muted">{hostOf(idea.url)}</a>}
                  </p>
                )}
                {idea.note && <p class="small idea-note">{idea.note}</p>}
                <div class="idea-tools">
                  <button class={`icon-btn star ${idea.starred ? 'on' : ''}`} onClick={() => toggleStar(idea)} aria-pressed={idea.starred} aria-label={idea.starred ? 'Unmark “really want this”' : 'Mark “I really want this”'}><IconStar filled={idea.starred} /></button>
                  <button class="icon-btn" onClick={() => setEditing(idea)} aria-label={`Edit ${idea.title}`}><IconPencil /></button>
                  <span class="spacer" />
                  <button class="icon-btn" onClick={() => move(i, -1)} disabled={i === 0} aria-label="Move up"><IconUp /></button>
                  <button class="icon-btn" onClick={() => move(i, 1)} disabled={i === ideas.length - 1} aria-label="Move down"><IconDown /></button>
                </div>
              </div>
            </li>
          ))}
        </ol>
      )}
      <button class="btn block pine" onClick={() => setEditing({})} style={{ marginTop: '16px' }}><IconPlus /> Add a gift idea</button>
      {editing && <IdeaSheet idea={editing} onClose={() => setEditing(null)} onSaved={(list) => { setIdeas(list); setEditing(null); refreshMe(); }} />}
    </section>
  );
}

function IdeaSheet({ idea, onClose, onSaved }) {
  const isNew = !idea.id;
  const [f, setF] = useState({ title: idea.title || '', url: idea.url || '', price: idea.price || '', note: idea.note || '', starred: !!idea.starred });
  const [preview, setPreview] = useState(idea.url ? { title: idea.linkTitle, image: idea.linkImage } : null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState(null);
  const set = (k) => (e) => setF({ ...f, [k]: e.currentTarget.type === 'checkbox' ? e.currentTarget.checked : e.currentTarget.value });

  const lookUp = async () => {
    if (!f.url.trim() || (idea.url && f.url === idea.url)) return;
    setPreview({ loading: true });
    try {
      const p = await post('/unfurl', { url: f.url });
      setPreview(p);
      if (!f.title.trim() && p.title) setF((x) => ({ ...x, title: p.title.slice(0, 120) }));
    } catch { setPreview(null); }
  };

  const submit = async (e) => {
    e.preventDefault();
    setBusy(true); setError(null);
    try {
      const out = isNew ? await post('/me/ideas', f) : await patch(`/me/ideas/${idea.id}`, f);
      buzz(10);
      toast(isNew ? 'Added to your list' : 'Idea saved');
      onSaved(out.ideas);
    } catch (err) { setError(err.message); }
    finally { setBusy(false); }
  };
  const remove = async () => {
    setBusy(true);
    try { const out = await del(`/me/ideas/${idea.id}`); toast('Removed'); onSaved(out.ideas); }
    catch (err) { setError(err.message); setBusy(false); }
  };

  return (
    <BottomSheet onClose={onClose} label={isNew ? 'Add a gift idea' : 'Edit gift idea'}>
      <form onSubmit={submit} class="idea-form">
        <h2>{isNew ? 'Add a gift idea' : 'Edit this idea'}</h2>
        <Field label="Link (optional)" hint="Paste it from Amazon, Etsy, anywhere.">
          <input class="input" type="url" inputmode="url" value={f.url} onInput={set('url')} onBlur={lookUp} placeholder="https://" autocapitalize="none" />
        </Field>
        {preview && (preview.loading ? <p class="small muted">Looking it up…</p> : (preview.image || preview.title) && (
          <div class="link-preview">
            {preview.image && <img src={preview.image} alt="" referrerpolicy="no-referrer" />}
            <p class="small">{preview.title}</p>
          </div>
        ))}
        <Field label="What is it?">
          <input class="input" value={f.title} onInput={set('title')} required maxLength={120} placeholder="Wool socks, the thick kind" />
        </Field>
        <div class="grid-2">
          <Field label="Rough price"><input class="input" value={f.price} onInput={set('price')} maxLength={20} placeholder="$25" inputmode="decimal" /></Field>
          <span />
        </div>
        <Field label="Note for your Santa">
          <input class="input" value={f.note} onInput={set('note')} maxLength={300} placeholder="Size 10, any colour but beige" />
        </Field>
        <label class="check">
          <input type="checkbox" checked={f.starred} onChange={set('starred')} />
          <span class="box"><IconStar filled /></span>
          <span><b>I really want this one</b></span>
        </label>
        {error && <p class="error-line" role="alert">{error}</p>}
        <button class="btn block" type="submit" disabled={busy || !f.title.trim()}>{isNew ? 'Add to my list' : 'Save idea'}</button>
        {!isNew && <button type="button" class="link danger" onClick={remove} disabled={busy}><IconTrash style={{ width: '18px', verticalAlign: '-3px' }} /> Remove this idea</button>}
      </form>
    </BottomSheet>
  );
}

// ---------------------------------------------------------------------------
const MAX_LISTS = 5;

function Wishlists({ links: initial }) {
  const [links, setLinks] = useState(initial || []);
  const [editing, setEditing] = useState(null); // { index } or { index: -1 } for new
  useEffect(() => setLinks(initial || []), [initial]);

  const saveAll = async (next) => {
    const out = await put('/me/wishlists', { links: next.map(({ url, label }) => ({ url, label })) });
    setLinks(out.wishlists);
    refreshMe();
    return out.wishlists;
  };

  return (
    <section class="sheet ideas-sheet" aria-labelledby="lists-h">
      <div class="row">
        <h2 id="lists-h">Wishlists elsewhere</h2>
        <span class="spacer" />
        {links.length > 0 && <span class="small muted">{links.length} of {MAX_LISTS}</span>}
      </div>
      <p class="small muted">Already keep a list on Amazon, Target, Etsy or Walmart? Link it here and your Santa can shop straight from it.</p>
      {links.length > 0 && (
        <ul class="wishlist-list editable">
          {links.map((w, i) => (
            <li key={w.id || w.url}>
              <div class="wishlist">
                <StoreMark store={w.store} />
                <span class="wishlist-text">
                  <b>{wishlistTitle(w)}</b>
                  <a class="small muted" href={w.url} target="_blank" rel="noopener noreferrer">{hostOfUrl(w.url)}</a>
                </span>
                <button class="icon-btn" onClick={() => setEditing({ index: i })} aria-label={`Edit ${wishlistTitle(w)}`}><IconPencil /></button>
              </div>
            </li>
          ))}
        </ul>
      )}
      {links.length < MAX_LISTS
        ? <button class="btn block quiet" onClick={() => setEditing({ index: -1 })} style={{ marginTop: '16px' }}><IconLink /> Link a wishlist</button>
        : <p class="small muted" style={{ marginTop: '12px' }}>That’s the most we can hold. Remove one to add another.</p>}
      {editing && (
        <WishlistSheet
          link={editing.index >= 0 ? links[editing.index] : null}
          onClose={() => setEditing(null)}
          onSave={async (row) => {
            const next = editing.index >= 0 ? links.map((w, i) => (i === editing.index ? row : w)) : [...links, row];
            await saveAll(next);
            buzz(10); toast(editing.index >= 0 ? 'List saved' : 'List linked');
            setEditing(null);
          }}
          onRemove={async () => { await saveAll(links.filter((_, i) => i !== editing.index)); toast('Removed'); setEditing(null); }}
        />
      )}
    </section>
  );
}

function WishlistSheet({ link, onClose, onSave, onRemove }) {
  const [f, setF] = useState({ url: link?.url || '', label: link?.label || '' });
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState(null);
  const looksHttp = /^http:\/\//i.test(f.url.trim());
  const submit = async (e) => {
    e.preventDefault();
    setBusy(true); setError(null);
    try { await onSave({ url: f.url.trim(), label: f.label.trim() }); }
    catch (err) { setError(err.message); setBusy(false); }
  };
  const remove = async () => {
    setBusy(true);
    try { await onRemove(); } catch (err) { setError(err.message); setBusy(false); }
  };
  return (
    <BottomSheet onClose={onClose} label={link ? 'Edit wishlist link' : 'Link a wishlist'}>
      <form onSubmit={submit} class="idea-form">
        <h2>{link ? 'Edit this list' : 'Link a wishlist'}</h2>
        <p class="small muted">In the store’s app, open your list, tap Share, then Copy Link, and paste it here.</p>
        <Field label="Link" error={looksHttp ? 'It needs to start with https://' : null} hint="Amazon, Target, Etsy, Walmart or any https:// list.">
          <input class="input" type="url" inputmode="url" value={f.url} onInput={(e) => setF({ ...f, url: e.currentTarget.value })} placeholder="https://www.amazon.com/hz/wishlist/…" autocapitalize="none" autocorrect="off" spellcheck={false} required maxLength={600} />
        </Field>
        <Field label="Name it (optional)" hint="Like “Books” or “Kitchen stuff”.">
          <input class="input" value={f.label} onInput={(e) => setF({ ...f, label: e.currentTarget.value })} maxLength={40} placeholder={STORE_NAMES[storeGuess(f.url)] ? `${STORE_NAMES[storeGuess(f.url)]} wishlist` : 'My wishlist'} />
        </Field>
        {error && <p class="error-line" role="alert">{error}</p>}
        <button class="btn block" type="submit" disabled={busy || !f.url.trim() || looksHttp}>{link ? 'Save list' : 'Add this list'}</button>
        {link && <button type="button" class="link danger" onClick={remove} disabled={busy}><IconTrash style={{ width: '18px', verticalAlign: '-3px' }} /> Remove this list</button>}
      </form>
    </BottomSheet>
  );
}

// A rough client-side guess, only for the placeholder. The server decides for real.
function storeGuess(url) {
  const h = hostOfUrl(/^https?:\/\//i.test(url) ? url : `https://${url}`).toLowerCase();
  if (/(^|\.)(amazon\.[a-z.]+|amzn\.(to|com)|a\.co)$/.test(h)) return 'amazon';
  if (/(^|\.)target\.com$/.test(h)) return 'target';
  if (/(^|\.)etsy\.(com|me)$/.test(h)) return 'etsy';
  if (/(^|\.)walmart\.(com|ca)$/.test(h)) return 'walmart';
  return null;
}
