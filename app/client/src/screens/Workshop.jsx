import { useEffect, useState } from 'preact/hooks';
import { get, post, patch, put, del } from '../lib/api.js';
import { navigate } from '../lib/router.js';
import { shareText } from '../lib/share.js';
import { Avatar, BottomSheet, Field, Loading, TopBar, toast, firstName } from '../components/ui.jsx';
import { IconPlus, IconShare, IconClose, IconSeal, IconTick } from '../components/icons.jsx';
import { WishlistLinks } from '../components/Wishlists.jsx';
import { Parcel } from './Home.jsx';
import { buzz } from '../lib/motion.js';

const TABS = [['people', 'People'], ['groups', 'Groups'], ['nudges', 'Nudges'], ['activity', 'Activity']];

function useLoad(path, deps = []) {
  const [state, setState] = useState({ data: null, error: null });
  const load = () => get(path).then((data) => setState({ data, error: null })).catch((error) => setState({ data: null, error }));
  useEffect(() => { load(); }, deps);
  return [state, load, (data) => setState({ data, error: null })];
}

async function shareInvite(person, url) {
  const first = firstName(person.name);
  const how = await shareText({
    title: 'Secret Santa',
    text: `Hi ${first}! Here’s your Foreman Secret Santa link. Open it on your phone and tap “Use Face ID”:`,
    url,
  });
  if (how === 'copied') toast('Link copied');
}

export function Workshop() {
  const tab = new URLSearchParams(location.search).get('tab') || 'people';
  return (
    <div class="workshop">
      <header class="workshop-head on-table">
        <p class="hand">The workshop</p>
        <h1>Behind the scenes</h1>
        <p class="table-muted small">You run the show here. Pairings stay sealed, even from you.</p>
      </header>
      <nav class="folder-tabs" aria-label="Workshop sections">
        {TABS.map(([k, label]) => (
          <a key={k} href={`/workshop?tab=${k}`} aria-current={tab === k ? 'page' : undefined}>{label}</a>
        ))}
      </nav>
      <div class="folder">
        {tab === 'people' && <People />}
        {tab === 'groups' && <Groups />}
        {tab === 'nudges' && <Nudges />}
        {tab === 'activity' && <Activity />}
      </div>
    </div>
  );
}

// ---------------------------------------------------------------- people
function People() {
  const [{ data, error }, load] = useLoad('/admin/people');
  const [adding, setAdding] = useState(false);
  const [groups] = useLoad('/admin/groups');
  if (error) return <p class="error-line">{error.message}</p>;
  if (!data) return <Loading />;
  return (
    <>
      <div class="row folder-actions">
        <p class="small muted">{data.people.length} people</p>
        <span class="spacer" />
        <button class="btn small pine" onClick={() => setAdding(true)}><IconPlus /> Add someone</button>
      </div>
      {data.people.length === 0 ? (
        <p class="muted">Nobody here yet. Add the first person and send them their link.</p>
      ) : (
        <ul class="people-list">
          {data.people.map((p) => (
            <li key={p.id}>
              <a href={`/workshop/people/${p.id}`} class="person-row">
                <Avatar person={p} size={48} />
                <span class="person-text">
                  <b>{p.name}{p.isAdmin ? <span class="badge">head elf</span> : null}</b>
                  <span class={`status tone-${p.status.tone}`}>{p.status.text}</span>
                  <span class="small muted">{p.groups.map((g) => g.name).join(', ') || 'No group yet'}</span>
                </span>
              </a>
            </li>
          ))}
        </ul>
      )}
      {adding && <AddPerson groups={groups.data?.groups || []} onClose={() => setAdding(false)} onAdded={() => load()} />}
    </>
  );
}

function AddPerson({ groups, onClose, onAdded }) {
  const [f, setF] = useState({ name: '', email: '', groupIds: groups.length === 1 ? [groups[0].id] : [] });
  const [created, setCreated] = useState(null);
  const [error, setError] = useState(null);
  const [busy, setBusy] = useState(false);
  const submit = async (e) => {
    e.preventDefault(); setBusy(true); setError(null);
    try { const out = await post('/admin/people', f); setCreated(out); onAdded(); buzz(10); }
    catch (err) { setError(err.message); }
    finally { setBusy(false); }
  };
  const toggleGroup = (id) => setF({ ...f, groupIds: f.groupIds.includes(id) ? f.groupIds.filter((x) => x !== id) : [...f.groupIds, id] });
  return (
    <BottomSheet onClose={onClose} label="Add someone">
      {created ? (
        <div class="stack invite-made">
          <Avatar person={created.person} size={72} />
          <h2>{firstName(created.person.name)}’s invite is ready</h2>
          <p class="muted">It works once and lasts 14 days. Text it to them and they’ll be in with one tap.</p>
          <button class="btn block" onClick={() => shareInvite(created.person, created.invite.url)}><IconShare /> Send {firstName(created.person.name)} the link</button>
          <button class="link" onClick={onClose}>Done</button>
        </div>
      ) : (
        <form onSubmit={submit}>
          <h2>Add someone</h2>
          <Field label="Name"><input class="input" value={f.name} onInput={(e) => setF({ ...f, name: e.currentTarget.value })} required maxLength={60} placeholder="Aunt Linda" /></Field>
          <Field label="Email (optional)" hint="Only needed for emailed sign-in links."><input class="input" type="email" value={f.email} onInput={(e) => setF({ ...f, email: e.currentTarget.value })} placeholder="linda@example.com" autocapitalize="none" /></Field>
          {groups.length > 0 && (
            <fieldset class="checks">
              <legend>Exchanges</legend>
              {groups.map((g) => (
                <label class="check" key={g.id}>
                  <input type="checkbox" checked={f.groupIds.includes(g.id)} onChange={() => toggleGroup(g.id)} disabled={!!g.drawnAt} />
                  <span class="box"><IconTick /></span>
                  <span>{g.name}{g.drawnAt ? <span class="small muted"> (already drawn)</span> : null}</span>
                </label>
              ))}
            </fieldset>
          )}
          {error && <p class="error-line">{error}</p>}
          <button class="btn block" disabled={busy || !f.name.trim()}>Add and make their link</button>
        </form>
      )}
    </BottomSheet>
  );
}

export function PersonDetail({ id }) {
  const [{ data, error }, , setData] = useLoad(`/admin/people/${id}`, [id]);
  const [groups] = useLoad('/admin/groups');
  const [f, setF] = useState(null);
  const [confirmRemove, setConfirmRemove] = useState(false);
  useEffect(() => { if (data) setF({ name: data.person.name, email: data.person.email || '', groupIds: data.person.groups.map((g) => g.id) }); }, [data?.person?.id]);
  if (error) return <><TopBar back="/workshop" /><p class="error-line">{error.message}</p></>;
  if (!data || !f) return <Loading />;
  const p = data.person;

  const save = async () => {
    try { const out = await patch(`/admin/people/${p.id}`, f); setData({ ...data, person: out.person }); toast('Saved'); }
    catch (e) { toast(e.message); }
  };
  const newLink = async () => {
    const had = !!p.invite;
    const out = await post(`/admin/people/${p.id}/invite`);
    setData({ ...data, person: out.person });
    toast(had ? 'Fresh link made. The old one no longer works.' : 'Link made');
  };
  const email = async () => { try { await post(`/admin/people/${p.id}/email-invite`); toast(`Emailed ${firstName(p.name)}`); } catch (e) { toast(e.message); } };
  const revoke = async (cred) => {
    if (!confirm(`Remove Face ID on ${p.name}’s ${cred.device}? They’ll need a new link to sign in there.`)) return;
    const out = await del(`/admin/people/${p.id}/passkeys/${cred.id}`);
    setData({ ...data, person: out.person });
  };
  const remove = async () => { await del(`/admin/people/${p.id}`); toast(`${p.name} removed`); navigate('/workshop'); };

  return (
    <>
      <TopBar back="/workshop" title={p.name} />
      <div class="sheet person-detail">
        <div class="row">
          <Avatar person={p} size={72} />
          <div>
            <h2>{p.name}</h2>
            <p class={`status tone-${p.status.tone}`}>{p.status.text}</p>
          </div>
        </div>
      </div>

      {(p.address || p.wishlists?.length > 0) && (
        <section class="sheet stack">
          {p.address && (
            <div class="ship-to">
              <p class="ship-to-label"><span class="hand">Ship to</span></p>
              <address>{p.address}</address>
              <p class="small muted">Only {firstName(p.name)}, their Santa and admins see this.</p>
            </div>
          )}
          <WishlistLinks links={p.wishlists} heading="Wishlists elsewhere" />
        </section>
      )}

      <section class="sheet stack">
        <h3>Their link</h3>
        {p.invite ? (
          <>
            <p class="small muted">Single use, expires {new Date(p.invite.expiresAt).toLocaleDateString('en-US', { month: 'short', day: 'numeric' })}. {p.status.passkeys.length ? 'Opening it adds Face ID on a new phone.' : ''}</p>
            <button class="btn block" onClick={() => shareInvite(p, p.invite.url)}><IconShare /> Share link</button>
          </>
        ) : (
          <p class="small muted">{p.status.passkeys.length ? 'They’re signed in. Make a new link if they get a new phone.' : 'No working link right now.'}</p>
        )}
        <div class="row wrap">
          <button class="btn small quiet" onClick={newLink}>{p.invite ? 'Make a fresh link' : 'Make a link'}</button>
          {data.emailEnabled && p.email && <button class="btn small quiet" onClick={email}>Email it</button>}
        </div>
      </section>

      <section class="sheet">
        <h3>Details</h3>
        <Field label="Name"><input class="input" value={f.name} onInput={(e) => setF({ ...f, name: e.currentTarget.value })} maxLength={60} /></Field>
        <Field label="Email"><input class="input" type="email" value={f.email} onInput={(e) => setF({ ...f, email: e.currentTarget.value })} autocapitalize="none" /></Field>
        {groups.data && (
          <fieldset class="checks">
            <legend>Exchanges</legend>
            {groups.data.groups.map((g) => (
              <label class="check" key={g.id}>
                <input type="checkbox" checked={f.groupIds.includes(g.id)} disabled={!!g.drawnAt}
                  onChange={() => setF({ ...f, groupIds: f.groupIds.includes(g.id) ? f.groupIds.filter((x) => x !== g.id) : [...f.groupIds, g.id] })} />
                <span class="box"><IconTick /></span>
                <span>{g.name}{g.drawnAt ? <span class="small muted"> (drawn, locked)</span> : null}</span>
              </label>
            ))}
          </fieldset>
        )}
        <button class="btn block pine" onClick={save} style={{ marginTop: '14px' }}>Save changes</button>
      </section>

      <section class="sheet">
        <h3>Face ID</h3>
        {p.status.passkeys.length === 0 ? <p class="small muted">Not set up on any phone yet.</p> : (
          <ul class="passkeys">
            {p.status.passkeys.map((c) => (
              <li key={c.id} class="row">
                <span>
                  <b>{c.device}</b>
                  <span class="small muted"> added {new Date(c.addedAt).toLocaleDateString('en-US', { month: 'short', day: 'numeric' })}{c.lastUsed ? `, last used ${new Date(c.lastUsed).toLocaleDateString('en-US', { month: 'short', day: 'numeric' })}` : ''}</span>
                </span>
                <span class="spacer" />
                <button class="link danger" onClick={() => revoke(c)}>Remove</button>
              </li>
            ))}
          </ul>
        )}
      </section>

      {!p.isAdmin && (
        <div class="center on-table" style={{ marginTop: '20px' }}>
          {confirmRemove ? (
            <div class="sheet stack">
              <p><b>Remove {p.name}?</b> They’ll be signed out and taken out of any exchange that hasn’t been drawn.</p>
              <div class="row"><button class="btn small" onClick={remove}>Remove {firstName(p.name)}</button><button class="link" onClick={() => setConfirmRemove(false)}>Keep</button></div>
            </div>
          ) : <button class="link table-muted" onClick={() => setConfirmRemove(true)}>Remove {firstName(p.name)} from Secret Santa</button>}
        </div>
      )}
    </>
  );
}

// ---------------------------------------------------------------- groups
function Groups() {
  const [{ data, error }] = useLoad('/admin/groups');
  if (error) return <p class="error-line">{error.message}</p>;
  if (!data) return <Loading />;
  return (
    <>
      <div class="row folder-actions">
        <p class="small muted">{data.groups.length} exchange{data.groups.length === 1 ? '' : 's'}</p>
        <span class="spacer" />
        <a class="btn small pine" href="/workshop/groups/new"><IconPlus /> New exchange</a>
      </div>
      <ul class="group-list">
        {data.groups.map((g) => (
          <li key={g.id}>
            <a class="group-row" href={`/workshop/groups/${g.id}`}>
              <Parcel id={g.id} size={56} />
              <span class="person-text">
                <b>{g.name}</b>
                <span class="small muted">{g.budget ? `$${g.budget} limit, ` : ''}{g.members.length} people</span>
                <span class={`status ${g.drawnAt ? 'tone-done' : 'tone-waiting'}`}>
                  {g.drawnAt ? `Drawn. ${g.unwrapped} of ${g.members.length} unwrapped.` : g.drawAt ? `Draw scheduled: ${g.milestone.text.replace('Names drawn ', '')}` : 'Not drawn yet'}
                </span>
              </span>
            </a>
          </li>
        ))}
      </ul>
      {data.groups.length === 0 && <p class="muted">No exchanges yet. Start one, then add people to it.</p>}
    </>
  );
}

export function GroupDetail({ id }) {
  const isNew = id === 'new';
  const [{ data, error }, , setData] = useLoad(isNew ? '/admin/groups' : `/admin/groups/${id}`, [id]);
  const [people] = useLoad('/admin/people');
  const [f, setF] = useState(null);
  const [sheet, setSheet] = useState(null); // 'draw' | 'redraw' | 'glass'
  useEffect(() => {
    if (!data) return;
    const g = isNew ? null : data.group;
    const year = new Date().getFullYear();
    setF({
      name: g?.name || '', budget: g?.budget ?? '', exchangeDate: g?.exchangeDate || `${year}-12-25`,
      drawDate: g?.drawDate || '', drawTime: g?.drawTime || '19:00', theme: g?.theme || '', avoidLastYear: !!g?.avoidLastYear,
    });
  }, [data?.group?.id, isNew]);
  if (error) return <><TopBar back="/workshop?tab=groups" /><p class="error-line">{error.message}</p></>;
  if (!data || !f) return <Loading />;
  const g = isNew ? null : data.group;
  const set = (k) => (e) => setF({ ...f, [k]: e.currentTarget.type === 'checkbox' ? e.currentTarget.checked : e.currentTarget.value });

  const save = async (e) => {
    e?.preventDefault();
    try {
      if (isNew) { const out = await post('/admin/groups', f); toast('Exchange started'); navigate(`/workshop/groups/${out.group.id}`, { replace: true }); }
      else { const out = await patch(`/admin/groups/${g.id}`, f); setData({ ...data, group: out.group }); toast('Saved'); }
    } catch (err) { toast(err.message); }
  };

  return (
    <>
      <TopBar back="/workshop?tab=groups" title={isNew ? 'New exchange' : g.name} />
      {g && <DrawPanel g={g} onChange={(group) => setData({ ...data, group })} openSheet={setSheet} />}

      <form class="sheet" onSubmit={save}>
        <h3>{isNew ? 'Start an exchange' : 'The basics'}</h3>
        <Field label="Name"><input class="input" value={f.name} onInput={set('name')} required maxLength={60} placeholder="The Foreman Exchange" /></Field>
        <div class="grid-2" style={{ marginTop: '18px' }}>
          <Field label="Budget ($)"><input class="input" inputmode="numeric" value={f.budget} onInput={set('budget')} placeholder="100" /></Field>
          <Field label="Exchange day"><input class="input" type="date" value={f.exchangeDate} onInput={set('exchangeDate')} required /></Field>
          <Field label="Draw names on" hint="Leave blank to draw by hand."><input class="input" type="date" value={f.drawDate} onInput={set('drawDate')} disabled={!!g?.drawnAt} /></Field>
          <Field label="At"><input class="input" type="time" value={f.drawTime} onInput={set('drawTime')} disabled={!!g?.drawnAt || !f.drawDate} /></Field>
        </div>
        <Field label="Theme or house rule (optional)"><input class="input" value={f.theme} onInput={set('theme')} maxLength={300} placeholder="Something handmade, or something read" /></Field>
        <label class="check">
          <input type="checkbox" checked={f.avoidLastYear} onChange={set('avoidLastYear')} />
          <span class="box"><IconTick /></span>
          <span>Avoid last year’s matches</span>
        </label>
        <button class="btn block pine" style={{ marginTop: '10px' }}>{isNew ? 'Start exchange' : 'Save changes'}</button>
      </form>

      {g && people.data && <Members g={g} people={people.data.people} onChange={(group) => setData({ ...data, group })} />}
      {g && g.members.length >= 2 && <Exclusions g={g} onChange={(group) => setData({ ...data, group })} />}

      {sheet && g && <DrawSheet kind={sheet} g={g} onClose={() => setSheet(null)} onChange={(group) => setData({ ...data, group })} />}
    </>
  );
}

function DrawPanel({ g, onChange, openSheet }) {
  const reveal = async (on) => {
    try { const out = await post(`/admin/groups/${g.id}/reveal`, { on }); onChange(out.group); toast(on ? 'Circle revealed to everyone' : 'Circle hidden again'); }
    catch (e) { toast(e.message); }
  };
  if (!g.drawnAt) {
    return (
      <section class="draw-panel on-table">
        <button class="seal-btn" onClick={() => openSheet('draw')} disabled={g.members.length < 2} aria-label="Draw names now">
          <IconSeal />
        </button>
        <div>
          <h2>Draw names</h2>
          <p class="table-muted small">{g.members.length < 2 ? 'Add at least two people first.' : g.drawAt ? `${g.milestone.text}, or press the seal to draw now.` : 'Press the seal when everyone’s in.'}</p>
        </div>
      </section>
    );
  }
  return (
    <section class="sheet drawn-panel">
      <div class="row">
        <IconSeal class="seal-small" />
        <div>
          <h3>Names are drawn</h3>
          <p class="small muted">On {new Date(g.drawnAt).toLocaleDateString('en-US', { month: 'short', day: 'numeric' })}. {g.unwrapped} of {g.members.length} have unwrapped theirs. Pairings are sealed.</p>
        </div>
      </div>
      <label class="check">
        <input type="checkbox" checked={g.revealForced || g.revealed} onChange={(e) => reveal(e.currentTarget.checked)} />
        <span class="box"><IconTick /></span>
        <span>Show everyone the whole circle {g.revealed && !g.revealForced ? <span class="small muted">(it’s exchange day)</span> : null}</span>
      </label>
      <div class="row wrap">
        <button class="btn small quiet" onClick={() => openSheet('redraw')}>Redraw names</button>
        <button class="link danger small" onClick={() => openSheet('glass')}>Break the seal</button>
      </div>
    </section>
  );
}

function DrawSheet({ kind, g, onClose, onChange }) {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState(null);
  const [typed, setTyped] = useState('');
  const [pairs, setPairs] = useState(null);
  const draw = async () => {
    setBusy(true); setError(null);
    try { const out = await post(`/admin/groups/${g.id}/draw`, { redraw: kind === 'redraw' }); buzz([20, 60, 40]); onChange(out.group); toast('Names drawn. Everyone has a gift waiting.'); onClose(); }
    catch (e) { setError(e.message); }
    finally { setBusy(false); }
  };
  const glass = async () => {
    setBusy(true); setError(null);
    try { setPairs((await post(`/admin/groups/${g.id}/pairings`, { confirmName: typed })).pairings); }
    catch (e) { setError(e.message); }
    finally { setBusy(false); }
  };
  return (
    <BottomSheet onClose={onClose} label="Draw names">
      {kind === 'draw' && (
        <div class="stack">
          <h2>Draw names for {g.name}?</h2>
          <p class="muted">{g.members.length} people, {g.exclusions.length ? `${g.exclusions.length} pair${g.exclusions.length === 1 ? '' : 's'} kept apart` : 'no pairs kept apart'}. Everyone will find a wrapped gift on their home screen. Nobody, including you, sees the pairings.</p>
          {error && <p class="error-line">{error}</p>}
          <button class="btn block" onClick={draw} disabled={busy}>Draw names now</button>
        </div>
      )}
      {kind === 'redraw' && (
        <div class="stack">
          <h2>Redraw {g.name}?</h2>
          <p class="muted">Everyone gets a new person and has to unwrap again. Anonymous questions so far will be lost. Only do this if something went wrong.</p>
          {error && <p class="error-line">{error}</p>}
          <button class="btn block" onClick={draw} disabled={busy}>Redraw names</button>
        </div>
      )}
      {kind === 'glass' && (
        pairs ? (
          <div class="stack">
            <h2>The sealed list</h2>
            <p class="small muted">This peek has been logged.</p>
            <ul class="glass-list">{pairs.map((p) => <li key={p.giver}><b>{p.giver}</b> <span class="muted">gives to</span> <b>{p.recipient}</b></li>)}</ul>
            <button class="btn block quiet" onClick={onClose}>Close it up</button>
          </div>
        ) : (
          <div class="stack">
            <h2>Break the seal?</h2>
            <p class="muted">This shows every pairing in {g.name}, including whoever has <b>you</b>. It’s logged in Activity. Only for emergencies.</p>
            <Field label={`Type “${g.name}” to confirm`}><input class="input" value={typed} onInput={(e) => setTyped(e.currentTarget.value)} autocapitalize="none" autocomplete="off" /></Field>
            {error && <p class="error-line">{error}</p>}
            <button class="btn block" onClick={glass} disabled={busy || typed.trim() !== g.name}>Show pairings</button>
          </div>
        )
      )}
    </BottomSheet>
  );
}

function Members({ g, people, onChange }) {
  const ids = new Set(g.members.map((m) => m.id));
  const toggle = async (pid) => {
    const next = ids.has(pid) ? [...ids].filter((x) => x !== pid) : [...ids, pid];
    try { const out = await put(`/admin/groups/${g.id}/members`, { personIds: next }); onChange(out.group); }
    catch (e) { toast(e.message); }
  };
  return (
    <section class="sheet">
      <h3>Who’s in</h3>
      {g.drawnAt && <p class="small muted">Locked while names are drawn.</p>}
      <ul class="member-picks">
        {people.map((p) => (
          <li key={p.id}>
            <label class="check">
              <input type="checkbox" checked={ids.has(p.id)} onChange={() => toggle(p.id)} disabled={!!g.drawnAt} />
              <span class="box"><IconTick /></span>
              <Avatar person={p} size={34} />
              <span>{p.name} {!g.members.find((m) => m.id === p.id)?.ready && ids.has(p.id) ? <span class="small muted">(hasn’t joined)</span> : null}</span>
            </label>
          </li>
        ))}
      </ul>
    </section>
  );
}

function Exclusions({ g, onChange }) {
  const [first, setFirst] = useState(null);
  const name = (pid) => g.members.find((m) => m.id === pid)?.name || '?';
  const savePairs = async (pairs) => {
    try { const out = await put(`/admin/groups/${g.id}/exclusions`, { pairs }); onChange(out.group); }
    catch (e) { toast(e.message); }
  };
  const pick = (pid) => {
    if (g.drawnAt) return;
    if (!first) { setFirst(pid); buzz(6); return; }
    if (first === pid) { setFirst(null); return; }
    const exists = g.exclusions.some((x) => (x.a === first && x.b === pid) || (x.a === pid && x.b === first));
    if (!exists) savePairs([...g.exclusions, { a: first, b: pid }]);
    buzz(10);
    setFirst(null);
  };
  return (
    <section class="sheet">
      <h3>Keep apart</h3>
      <p class="small muted">Couples, or anyone who shouldn’t draw each other. {g.drawnAt ? 'Locked while names are drawn.' : 'Tap two people to tie them together.'}</p>
      {g.exclusions.length > 0 && (
        <ul class="pairs">
          {g.exclusions.map((x) => (
            <li key={`${x.a}${x.b}`} class="pair-chip">
              <span>{firstName(name(x.a))}</span>
              <svg viewBox="0 0 40 16" aria-hidden="true" class="knot"><path d="M2 8 C 12 0, 16 16, 20 8 S 30 0, 38 8" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" /></svg>
              <span>{firstName(name(x.b))}</span>
              {!g.drawnAt && <button class="icon-btn" aria-label={`Untie ${name(x.a)} and ${name(x.b)}`} onClick={() => savePairs(g.exclusions.filter((y) => y !== x))}><IconClose /></button>}
            </li>
          ))}
        </ul>
      )}
      {!g.drawnAt && (
        <div class="pick-grid">
          {g.members.map((m) => (
            <button key={m.id} class={`pick ${first === m.id ? 'on' : ''}`} onClick={() => pick(m.id)} aria-pressed={first === m.id}>
              <Avatar person={m} size={46} />
              <span>{firstName(m.name)}</span>
            </button>
          ))}
        </div>
      )}
      {first && <p class="small" role="status">Now tap who {firstName(name(first))} shouldn’t draw.</p>}
    </section>
  );
}

// ---------------------------------------------------------------- nudges + activity
function Nudges() {
  const [{ data, error }] = useLoad('/admin/nudges');
  if (error) return <p class="error-line">{error.message}</p>;
  if (!data) return <Loading />;
  if (!data.nudges.length) return (
    <div class="empty-ideas"><p class="hand">Nobody to nag!</p><p class="muted">Everyone has joined, added a photo and put ideas on their list.</p></div>
  );
  return (
    <>
      <p class="small muted folder-actions">A friendly text for anyone who’s behind. Tap to send it from your phone.</p>
      <ul class="people-list">
        {data.nudges.map((n) => (
          <li key={n.id} class="person-row">
            <Avatar person={n} size={44} />
            <span class="person-text"><b>{n.name}</b><span class="status tone-todo">{n.reason}</span></span>
            {n.message ? (
              <button class="btn small quiet" onClick={async () => { const how = await shareText({ title: 'Secret Santa', text: n.message }); if (how === 'copied') toast('Message copied'); }}><IconShare /> Nudge</button>
            ) : <a class="btn small quiet" href={`/workshop/people/${n.id}`}>Make link</a>}
          </li>
        ))}
      </ul>
    </>
  );
}

function Activity() {
  const [{ data, error }] = useLoad('/admin/activity');
  if (error) return <p class="error-line">{error.message}</p>;
  if (!data) return <Loading />;
  if (!data.activity.length) return <p class="muted">Quiet so far. Things people do will show up here.</p>;
  return (
    <ol class="activity">
      {data.activity.map((a) => (
        <li key={a.id} class={`act-${a.kind}`}>
          <span>{a.text}</span>
          <time class="small muted" datetime={a.at}>{a.ago}</time>
        </li>
      ))}
    </ol>
  );
}
