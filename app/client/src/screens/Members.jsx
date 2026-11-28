import { useEffect, useState } from 'preact/hooks';
import { get } from '../lib/api.js';
import { paperFor } from '../lib/pattern.js';
import { Avatar, Loading, TopBar, firstName } from '../components/ui.jsx';
import { PersonTag, IdeaList } from '../components/PersonTag.jsx';
import { SantaSeal } from '../components/Wishlists.jsx';
import { IconQuestion } from '../components/icons.jsx';
import { Parcel } from './Home.jsx';

const plural = (n, one, many = `${one}s`) => `${n} ${n === 1 ? one : many}`;
function countsLine(m) {
  const bits = [];
  if (m.ideas.length) bits.push(plural(m.ideas.length, 'idea'));
  if (m.wishlists.length) bits.push(plural(m.wishlists.length, 'list'));
  return bits.length ? bits.join(' · ') : 'No ideas yet';
}

function useLoad(path) {
  const [state, setState] = useState({ data: null, error: null });
  useEffect(() => { setState({ data: null, error: null }); get(path).then((data) => setState({ data, error: null })).catch((error) => setState({ data: null, error })); }, [path]);
  return state;
}

function Standing({ standing, group }) {
  if (standing === 'wrapped') {
    return (
      <a class="waiting-gift members-wrapped" href={`/gift/${group.id}`}>
        <span class="wobble"><Parcel id={group.id} size={78} /></span>
        <span>
          <b class="display">Unwrap yours first.</b>
          <span class="table-muted">Names are drawn. Once you’ve opened your gift, we’ll mark your person here.</span>
          <span class="btn small">Unwrap it</span>
        </span>
      </a>
    );
  }
  const text = {
    open: `Names aren’t drawn yet, so have a good snoop.${group.milestone.kind === 'draw' ? ` ${group.milestone.text}.` : ''}`,
    unwrapped: 'Your person is pinned at the top. Everyone else is here for ideas. Nobody can see who has whom.',
    unmatched: 'You’re not in this year’s draw, but you can still look around.',
  }[standing];
  return <p class="table-muted members-lede">{text}</p>;
}

/** A small hanging tag for one member in the grid. */
function MiniTag({ groupId, m }) {
  const paper = paperFor(m.id, 18);
  return (
    <li>
      <a class="member-mini tag-wrap" href={`/group/${groupId}/${m.id}`}>
        <span class="tag">
          <span class="mini-strip" style={{ backgroundImage: paper.css, backgroundColor: paper.paper }} aria-hidden="true" />
          <Avatar person={m} size={72} />
          <b class="display member-name">{m.name}</b>
          {m.about && <span class="small muted member-about">{m.about}</span>}
          <span class="small member-counts">{countsLine(m)}</span>
        </span>
      </a>
    </li>
  );
}

/** Your own person: wide, sealed, and pinned first. */
function MineCard({ groupId, m }) {
  const paper = paperFor(m.id, 26);
  return (
    <a class="member-mine tag-wrap" href={`/group/${groupId}/${m.id}`}>
      <SantaSeal size={88} class="seal-on-card" />
      <span class="tag">
        <span class="paper-strip" style={{ backgroundImage: paper.css, backgroundColor: paper.paper }} aria-hidden="true" />
        <span class="mine-body">
          <Avatar person={m} size={96} />
          <span>
            <span class="hand mine-to">To:</span>
            <b class="display mine-name">{m.name}</b>
            <span class="small member-counts">{countsLine(m)}</span>
          </span>
        </span>
        <span class="mine-cta">Open {firstName(m.name)}’s tag</span>
      </span>
    </a>
  );
}

export function Members({ groupId }) {
  const { data, error } = useLoad(`/groups/${groupId}/members`);
  if (error) return <><TopBar back="/" /><div class="sheet"><p>{error.message}</p></div></>;
  if (!data) return <Loading />;
  const { group, standing, members } = data;
  const mine = members.find((m) => m.isMyPerson);
  const rest = members.filter((m) => !m.isMyPerson);
  return (
    <>
      <TopBar back="/" title={group.name} />
      <div class="members on-table">
        <p class="hand members-kicker">Have a snoop</p>
        <h1>Everyone’s tags</h1>
        <Standing standing={standing} group={group} />

        {mine && (
          <section aria-labelledby="mine-h" class="mine-section">
            <h2 id="mine-h" class="section-h">Your person</h2>
            <MineCard groupId={groupId} m={mine} />
          </section>
        )}

        <section aria-labelledby="rest-h">
          <h2 id="rest-h" class="section-h">{mine ? 'Everyone else' : `${plural(rest.length, 'person', 'people')} in ${group.name}`}</h2>
          {rest.length ? (
            <ul class="member-grid">{rest.map((m) => <MiniTag key={m.id} groupId={groupId} m={m} />)}</ul>
          ) : (
            <p class="table-muted">Nobody else is in this exchange yet.</p>
          )}
        </section>
      </div>
    </>
  );
}

export function Member({ groupId, personId }) {
  const { data, error } = useLoad(`/groups/${groupId}/members/${personId}`);
  if (error) return <><TopBar back={`/group/${groupId}`} /><div class="sheet"><p>{error.message}</p></div></>;
  if (!data) return <Loading />;
  const { group, member: m } = data;
  const name = firstName(m.name);
  return (
    <>
      <TopBar back={`/group/${groupId}`} title={m.isMyPerson ? 'Your person' : m.isMe ? 'Your tag' : group.name} />
      {m.isMe && <p class="table-muted members-lede on-table">This is how everyone in {group.name} sees your tag. <a href="/me">Edit it</a></p>}
      <PersonTag group={group} person={m} mine={m.isMyPerson} toLine={m.isMyPerson} askable={m.isMyPerson} />
      <IdeaList groupId={groupId} ideas={m.ideas} wishlists={m.wishlists} name={name} canTick={m.isMyPerson} />
      {m.isMyPerson && (
        <div class="center on-table" style={{ marginTop: '18px' }}>
          <a class="btn pine" href={`/gift/${groupId}`}><IconQuestion /> Ask {name} something</a>
          <p class="small table-muted" style={{ marginTop: '8px' }}>Anonymously, from your gift page.</p>
        </div>
      )}
    </>
  );
}
