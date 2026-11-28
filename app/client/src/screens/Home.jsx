import { useEffect, useState } from 'preact/hooks';
import { post } from '../lib/api.js';
import { refreshMe } from '../store.js';
import { paperFor } from '../lib/pattern.js';
import { HangingTag } from '../components/HangingTag.jsx';
import { Snow, firstName, toast, AutoTextarea } from '../components/ui.jsx';
import { IconQuestion, IconStar } from '../components/icons.jsx';
import { PushPrompt, InstallSheet } from '../components/Prompts.jsx';

function greeting(name) {
  const h = new Date().getHours();
  const part = h < 5 ? 'Up late' : h < 12 ? 'Morning' : h < 17 ? 'Afternoon' : 'Evening';
  return `${part}, ${firstName(name)}.`;
}

function sleepsLine(n) {
  if (n === 0) return null;
  if (n === 1) return 'sleep till Christmas';
  return 'sleeps till Christmas';
}

/** December as 25 little marks: days gone are crossed off, today is ringed. */
function Tally({ today }) {
  const [y, m, d] = today.split('-').map(Number);
  const inDec = m === 12;
  return (
    <div class="tally" aria-hidden="true">
      {Array.from({ length: 25 }, (_, i) => {
        const day = i + 1;
        const gone = inDec && day < d;
        const now = inDec && day === d;
        return (
          <span class={`mark ${gone ? 'gone' : ''} ${now ? 'now' : ''} ${day === 25 ? 'xmas' : ''}`} key={day}>
            {day === 25 ? <IconStar filled /> : null}
          </span>
        );
      })}
      <span class="sr-only">{y}</span>
    </div>
  );
}

function Countdown({ countdown }) {
  const { sleeps, today } = countdown;
  const isChristmas = sleeps === 0;
  return (
    <HangingTag twine={64} label={isChristmas ? 'Merry Christmas' : `${sleeps} sleeps till Christmas`} class="countdown">
      {isChristmas ? (
        <>
          <p class="hand count-kicker">It’s here!</p>
          <div class="count-merry display">Merry Christmas</div>
        </>
      ) : (
        <>
          <p class="hand count-kicker">{sleeps <= 30 ? 'Only' : 'Still'}</p>
          <div class="count-number display">{sleeps}</div>
          <p class="count-label display">{sleepsLine(sleeps)}</p>
        </>
      )}
      <Tally today={today} />
    </HangingTag>
  );
}

export function Parcel({ id, size = 64, open }) {
  const paper = paperFor(id, 22);
  return (
    <span class={`parcel ${open ? 'is-open' : ''}`} style={{ '--size': `${size}px`, backgroundImage: paper.css, backgroundColor: paper.paper }} aria-hidden="true">
      <svg class="bow" viewBox="0 0 60 30">
        <path d="M30 22 C 18 4, 4 6, 8 16 C 11 24, 24 22, 30 22 Z" fill="#e6c27c" stroke="#a8823e" stroke-width="1.4" />
        <path d="M30 22 C 42 4, 56 6, 52 16 C 49 24, 36 22, 30 22 Z" fill="#e6c27c" stroke="#a8823e" stroke-width="1.4" />
        <circle cx="30" cy="21" r="4" fill="#d4ac5e" stroke="#a8823e" stroke-width="1.2" />
      </svg>
    </span>
  );
}

function Exchange({ g }) {
  const m = g.milestone;
  let action = null;
  if (g.revealed) action = <a class="btn small pine" href={`/circle/${g.id}`}>See the whole circle</a>;
  else if (g.myGift && !g.myGift.unwrapped) action = <a class="btn small" href={`/gift/${g.id}`}>Unwrap yours</a>;
  else if (g.myGift) action = <a class="btn small quiet" href={`/gift/${g.id}`}>See who you have</a>;
  return (
    <li class="exchange">
      <Parcel id={g.id} open={g.myGift?.unwrapped} />
      <div class="exchange-body">
        <h3>{g.name}</h3>
        <p class="table-muted small">
          {g.budget ? <>${g.budget} limit. </> : null}<a class="members-link" href={`/group/${g.id}`}>{g.members.length} people, see their tags</a>
        </p>
        <p class={`milestone ms-${m.kind}`}>{m.text}{m.days > 1 && m.kind === 'exchange' && !g.exchangeDate.endsWith('-12-25') ? `, in ${m.days} days` : ''}</p>
        {g.theme && <p class="theme small">“{g.theme}”</p>}
        {action && <div class="exchange-action">{action}</div>}
      </div>
    </li>
  );
}

function SantaNote({ item }) {
  const [text, setText] = useState('');
  const [busy, setBusy] = useState(false);
  const last = item.thread[item.thread.length - 1];
  const waiting = last.from === 'santa';
  const send = async () => {
    if (!text.trim()) return;
    setBusy(true);
    try { await post(`/groups/${item.groupId}/answer`, { body: text }); setText(''); toast('Sent to your Santa'); await refreshMe(); }
    catch (e) { toast(e.message); }
    finally { setBusy(false); }
  };
  return (
    <div class="note">
      <span class="pin" aria-hidden="true" />
      <p class="note-from"><IconQuestion /><span>Your Secret Santa asks…</span></p>
      <p class="small muted note-group">{item.groupName}</p>
      <ul class="thread">
        {item.thread.slice(-4).map((t) => (
          <li key={t.id} class={t.from === 'santa' ? 'them' : 'me'}>{t.body}</li>
        ))}
      </ul>
      {waiting ? (
        <div class="answer">
          <AutoTextarea value={text} onInput={(e) => setText(e.currentTarget.value)} placeholder="Write your answer" aria-label="Your answer" maxLength={500} />
          <button class="btn small" onClick={send} disabled={busy || !text.trim()}>Send answer</button>
        </div>
      ) : (
        <p class="small muted">Answered. Your Santa can see it.</p>
      )}
    </div>
  );
}

export function Home({ data }) {
  const { me, countdown, groups, inbox, push } = data;
  useEffect(() => { refreshMe(); }, []);
  const pct = me.completeness;
  return (
    <>
      <Snow />
      <div class="home on-table">
        <Countdown countdown={countdown} />

        <h1 class="greeting">{greeting(me.name)}</h1>

        {groups.filter((g) => g.myGift && !g.myGift.unwrapped).map((g) => (
          <a class="waiting-gift" href={`/gift/${g.id}`} key={g.id}>
            <span class="wobble"><Parcel id={g.id} size={92} /></span>
            <span>
              <b class="display">Something’s waiting for you.</b>
              <span class="table-muted">Names are drawn in {g.name}. Open it when nobody’s reading over your shoulder.</span>
              <span class="btn small">Unwrap it</span>
            </span>
          </a>
        ))}

        {inbox.length > 0 && (
          <section class="stack" aria-label="Questions from your Secret Santa">
            {inbox.map((item) => <SantaNote key={item.groupId} item={item} />)}
          </section>
        )}

        {pct < 100 && (
          <a class="tag-progress" href="/me">
            <span class="progress-ring" style={{ '--p': pct }} aria-hidden="true"><span>{pct}%</span></span>
            <span>
              <b>{pct < 40 ? 'Your gift tag is nearly blank.' : 'Your gift tag is coming along.'}</b>
              <span class="table-muted small"> {me.ideas.length || me.wishlists?.length ? 'A photo and a few details help your Santa.' : 'Add a gift idea or two so your Santa isn’t guessing.'}</span>
            </span>
          </a>
        )}

        <section aria-labelledby="ex-h">
          <h2 id="ex-h" class="section-h">{groups.length === 1 ? 'Your exchange' : 'Your exchanges'}</h2>
          {groups.length ? (
            <ul class="exchanges">{groups.map((g) => <Exchange key={g.id} g={g} />)}</ul>
          ) : (
            <p class="table-muted">You’re not in an exchange yet. Ben will add you to one soon.</p>
          )}
        </section>

        <PushPrompt push={push} />
      </div>
      <InstallSheet />
    </>
  );
}
