import { useEffect, useState } from 'preact/hooks';
import { get, post, put } from '../lib/api.js';
import { refreshMe } from '../store.js';
import { paperFor } from '../lib/pattern.js';
import { GiftBox } from '../components/GiftBox.jsx';
import { Confetti } from '../components/Confetti.jsx';
import { Avatar, Loading, TopBar, firstName, toast, AutoTextarea, Snow } from '../components/ui.jsx';
import { IconStar, IconTick, IconQuestion } from '../components/icons.jsx';
import { Parcel } from './Home.jsx';
import { buzz } from '../lib/motion.js';

const hostOf = (url) => { try { return new URL(url).hostname.replace(/^www\./, ''); } catch { return ''; } };

export function Gift({ groupId }) {
  const [data, setData] = useState(null);
  const [error, setError] = useState(null);
  const [replay, setReplay] = useState(false);
  const [celebrate, setCelebrate] = useState(false);
  const [revealed, setRevealed] = useState(false);

  const load = () => get(`/groups/${groupId}/gift`).then(setData).catch((e) => setError(e.message));
  useEffect(() => { load(); }, [groupId]);

  if (error) return <><TopBar back="/" /><div class="sheet"><p>{error}</p></div></>;
  if (!data) return <Loading />;
  const { group, gift } = data;

  if (!gift) {
    return (
      <>
        <TopBar back="/" title={group.name} />
        <div class="not-yet on-table center">
          <Parcel id={group.id} size={120} />
          <h1>Not yet!</h1>
          <p class="table-muted">{group.milestone.text}. We’ll put a wrapped gift right here when it’s time.</p>
        </div>
      </>
    );
  }

  const r = gift.recipient;
  const showBox = !gift.unwrapped || replay;

  const opened = async () => {
    setCelebrate(true);
    setTimeout(() => setRevealed(true), 2600);
    if (!gift.unwrapped) { await post(`/groups/${groupId}/unwrap`).catch(() => {}); refreshMe(); }
  };

  return (
    <>
      <TopBar back="/" title={group.name} />
      {showBox && !revealed ? (
        <div class="unwrap on-table">
          <Snow count={24} />
          <p class="unwrap-kicker hand">This year you’re Santa for…</p>
          <GiftBox seed={group.id} onOpen={opened}>
            <div class="mini-tag">
              <Avatar person={r} size={76} />
              <span class="hand">To:</span>
              <span class="display mini-name">{firstName(r.name)}</span>
            </div>
          </GiftBox>
          {!celebrate && <p class="unwrap-hint table-muted">Pull the ribbon, or tap the box three times.</p>}
          {celebrate && <Confetti originY={0.3} />}
        </div>
      ) : (
        <>
          {celebrate && <Confetti originY={0.18} pieces={80} />}
          <RecipientTag group={group} recipient={r} fresh={celebrate} />
          <Ideas groupId={groupId} ideas={r.ideas} name={firstName(r.name)} />
          <Questions groupId={groupId} thread={gift.thread} name={firstName(r.name)} onChange={(thread) => setData({ ...data, gift: { ...gift, thread } })} />
          <div class="center on-table" style={{ marginTop: '22px' }}>
            <button class="link table-muted" onClick={() => { setReplay(true); setRevealed(false); setCelebrate(false); }}>Unwrap it again</button>
          </div>
        </>
      )}
    </>
  );
}

function RecipientTag({ group, recipient: r, fresh }) {
  const paper = paperFor(r.id, 30);
  const sizes = Object.entries(r.sizes).filter(([, v]) => v);
  const favs = [['Colours', r.favourites.colours], ['Treats', r.favourites.snacks], ['Stores', r.favourites.stores]].filter(([, v]) => v);
  return (
    <div class={`tag-wrap recipient ${fresh ? 'fresh' : ''}`}>
      <article class="tag recipient-tag">
        <div class="paper-strip" style={{ backgroundImage: paper.css, backgroundColor: paper.paper }} aria-hidden="true" />
        <div class="recipient-head">
          <Avatar person={r} size={128} />
          <p class="to-line"><span class="hand">To:</span></p>
          <h1 class="big-name">{r.name}</h1>
          {r.instagram && <a class="insta" href={`https://instagram.com/${encodeURIComponent(r.instagram)}`} target="_blank" rel="noopener noreferrer">@{r.instagram}</a>}
          <p class="small muted budget-line">{group.budget ? `$${group.budget} limit, ` : ''}{group.milestone.text.replace(/^Exchange /, 'exchange ')}</p>
        </div>

        {r.about ? <p class="about">{r.about}</p> : <p class="about muted">{firstName(r.name)} hasn’t written anything about themselves yet. A mystery! You can ask them something below.</p>}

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
      </article>
    </div>
  );
}

function Ideas({ groupId, ideas: initial, name }) {
  const [ideas, setIdeas] = useState(initial);
  const sorted = [...ideas].sort((a, b) => (b.starred - a.starred));
  const toggle = async (idea) => {
    const gotIt = !idea.gotIt;
    buzz(gotIt ? [10, 30, 10] : 6);
    setIdeas(ideas.map((i) => (i.id === idea.id ? { ...i, gotIt } : i)));
    try { await put(`/groups/${groupId}/ideas/${idea.id}/got-it`, { gotIt }); }
    catch (e) { toast(e.message); setIdeas(ideas); }
  };
  return (
    <section class="sheet ideas-sheet" aria-labelledby="their-ideas">
      <h2 id="their-ideas">{name}’s wish list</h2>
      {ideas.length === 0 ? (
        <div class="empty-ideas">
          <p class="hand">Hmm…</p>
          <p class="muted">No ideas yet. Ask {name} a question below, or check back. We’ll keep this list up to date.</p>
        </div>
      ) : (
        <>
          <p class="small muted">Tick what you’ve bought. Only you can see the ticks.</p>
          <ol class="idea-list">
            {sorted.map((idea) => (
              <li key={idea.id} class={`idea ${idea.starred ? 'starred' : ''} ${idea.gotIt ? 'got' : ''}`}>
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
                <label class="check got-it" title="Only you can see this">
                  <input type="checkbox" checked={!!idea.gotIt} onChange={() => toggle(idea)} />
                  <span class="box"><IconTick /></span>
                  <span class="sr-only">Got it</span>
                </label>
              </li>
            ))}
          </ol>
        </>
      )}
    </section>
  );
}

function Questions({ groupId, thread, name, onChange }) {
  const [text, setText] = useState('');
  const [busy, setBusy] = useState(false);
  const send = async () => {
    if (!text.trim()) return;
    setBusy(true);
    try { const out = await post(`/groups/${groupId}/ask`, { body: text }); onChange(out.thread); setText(''); buzz(10); toast('Asked anonymously'); }
    catch (e) { toast(e.message); }
    finally { setBusy(false); }
  };
  const ideas = ['What’s your coffee order?', 'Socks: fun or plain?', 'What did you use up this year?'];
  return (
    <section class="sheet questions" aria-labelledby="ask-h">
      <h2 id="ask-h"><IconQuestion /> Ask {name} something</h2>
      <p class="small muted">They’ll see “Your Secret Santa asks…” and never who asked.</p>
      {thread.length > 0 && (
        <ul class="thread">
          {thread.map((t) => (
            <li key={t.id} class={t.from === 'santa' ? 'me' : 'them'}>
              <span class="who">{t.from === 'santa' ? 'You asked' : `${name} said`}</span>
              {t.body}
            </li>
          ))}
        </ul>
      )}
      {thread.length === 0 && (
        <div class="suggestions">
          {ideas.map((q) => <button key={q} class="chip" onClick={() => setText(q)}>{q}</button>)}
        </div>
      )}
      <AutoTextarea value={text} onInput={(e) => setText(e.currentTarget.value)} placeholder={`Ask ${name} anything`} aria-label="Your question" maxLength={500} />
      <button class="btn block" onClick={send} disabled={busy || !text.trim()}>Ask anonymously</button>
    </section>
  );
}
