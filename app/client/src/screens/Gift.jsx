import { useEffect, useState } from 'preact/hooks';
import { get, post } from '../lib/api.js';
import { refreshMe } from '../store.js';
import { GiftBox } from '../components/GiftBox.jsx';
import { Confetti } from '../components/Confetti.jsx';
import { Avatar, Loading, TopBar, firstName, toast, AutoTextarea, Snow } from '../components/ui.jsx';
import { IconQuestion } from '../components/icons.jsx';
import { PersonTag, IdeaList } from '../components/PersonTag.jsx';
import { Parcel } from './Home.jsx';
import { buzz } from '../lib/motion.js';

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
          <a class="btn small quiet" href={`/group/${groupId}`}>Browse everyone’s tags</a>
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
          <PersonTag group={group} person={r} fresh={celebrate} askable />
          <IdeaList groupId={groupId} ideas={r.ideas} wishlists={r.wishlists} name={firstName(r.name)} canTick />
          <Questions groupId={groupId} thread={gift.thread} name={firstName(r.name)} onChange={(thread) => setData({ ...data, gift: { ...gift, thread } })} />
          <div class="center on-table" style={{ marginTop: '22px' }}>
            <button class="link table-muted" onClick={() => { setReplay(true); setRevealed(false); setCelebrate(false); }}>Unwrap it again</button>
          </div>
          <div class="center on-table">
            <a class="link table-muted" href={`/group/${groupId}`}>See everyone’s tags in {group.name}</a>
          </div>
        </>
      )}
    </>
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
