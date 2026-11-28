import { Router } from 'express';

const MAX_MESSAGE = 500;

/** Participant-facing routes for one group: my person, unwrapping, questions, "got it" marks, the final circle. */
export function giftRoutes({ db, svc, limiters, requireUser }) {
  const r = Router();
  r.use(requireUser);

  // Every route here needs a group the person belongs to.
  r.param('groupId', (req, res, next, id) => {
    const g = svc.getGroup(id);
    if (!g || !svc.isMember(g.id, req.person.id)) return res.status(404).json({ error: 'We couldn’t find that exchange.' });
    req.group = g;
    next();
  });

  /** The tag as the person's own Santa sees it: adds "Ship to" and the Santa's private "got it" ticks. */
  function santaTagOf(recipient, giverId) {
    const bought = new Set(db.prepare('SELECT idea_id FROM bought WHERE giver_id = ?').all(giverId).map((b) => b.idea_id));
    const tag = svc.tagOf(recipient);
    tag.ideas = tag.ideas.map((i) => ({ ...i, gotIt: bought.has(i.id) }));
    tag.shipTo = recipient.shipping_address || null;
    return tag;
  }

  /**
   * Where I stand in this group, for the members view.
   *  - open: names not drawn yet, nobody is marked
   *  - wrapped: drawn, but I haven't unwrapped mine (we don't spoil it here)
   *  - unwrapped: drawn and unwrapped; my person is marked
   *  - unmatched: drawn, but I'm not in the draw
   */
  function myStanding(req) {
    if (!req.group.drawn_at) return { state: 'open', recipientId: null };
    const pairing = svc.myPairing(req.group.id, req.person.id);
    if (!pairing) return { state: 'unmatched', recipientId: null };
    if (!pairing.unwrapped_at) return { state: 'wrapped', recipientId: null };
    return { state: 'unwrapped', recipientId: pairing.recipient_id };
  }

  // Every other member's tag looks the same whatever the draw says: only my own person differs,
  // and only to me. No field here depends on who anyone else gives to or receives from.
  const memberTag = (person, standing) => (person.id === standing.recipientId
    ? { ...santaTagOf(person, standing.me), isMyPerson: true }
    : { ...svc.tagOf(person), isMyPerson: false });

  const needPairing = (req, res) => {
    const pairing = req.group.drawn_at && svc.myPairing(req.group.id, req.person.id);
    if (!pairing) { res.status(409).json({ error: 'Names haven’t been drawn yet.' }); return null; }
    return pairing;
  };

  r.get('/groups/:groupId/gift', (req, res) => {
    const summary = svc.groupSummary(req.group, req.person.id);
    if (!req.group.drawn_at) return res.json({ group: summary, gift: null });
    const pairing = needPairing(req, res);
    if (!pairing) return;
    const recipient = svc.getPerson(pairing.recipient_id);
    const tag = recipient ? santaTagOf(recipient, req.person.id) : null;
    const santa = svc.santaPairing(req.group.id, req.person.id);
    res.json({
      group: summary,
      gift: { unwrapped: !!pairing.unwrapped_at, recipient: tag, thread: svc.threadOf(pairing.id) },
      fromMySanta: santa ? svc.threadOf(santa.id) : [],
    });
  });

  r.post('/groups/:groupId/unwrap', (req, res) => {
    const pairing = needPairing(req, res);
    if (!pairing) return;
    if (!pairing.unwrapped_at) {
      db.prepare('UPDATE pairings SET unwrapped_at = ? WHERE id = ?').run(new Date().toISOString(), pairing.id);
      svc.log('unwrapped', `${req.person.name} unwrapped their name in ${req.group.name}`, req.person.id);
    }
    res.json({ ok: true });
  });

  const body = (req) => String(req.body?.body || '').trim().slice(0, MAX_MESSAGE);

  // Santa -> recipient. The recipient is told only "your Secret Santa asks".
  r.post('/groups/:groupId/ask', limiters.write, (req, res) => {
    const pairing = needPairing(req, res);
    if (!pairing) return;
    const text = body(req);
    if (!text) return res.status(400).json({ error: 'Write a question first.' });
    db.prepare("INSERT INTO messages (pairing_id, from_role, body, created_at) VALUES (?, 'santa', ?, ?)").run(pairing.id, text, new Date().toISOString());
    svc.notifier.push(pairing.recipient_id, { title: 'Your Secret Santa asked you something', body: text.slice(0, 120), url: '/' }).catch(() => {});
    res.status(201).json({ thread: svc.threadOf(pairing.id) });
  });

  // Recipient -> their (unknown) santa.
  r.post('/groups/:groupId/answer', limiters.write, (req, res) => {
    const pairing = req.group.drawn_at && svc.santaPairing(req.group.id, req.person.id);
    if (!pairing) return res.status(409).json({ error: 'Nobody has asked you anything here yet.' });
    const text = body(req);
    if (!text) return res.status(400).json({ error: 'Write an answer first.' });
    db.prepare("INSERT INTO messages (pairing_id, from_role, body, created_at) VALUES (?, 'recipient', ?, ?)").run(pairing.id, text, new Date().toISOString());
    const first = req.person.name.split(' ')[0];
    svc.notifier.push(pairing.giver_id, { title: `${first} answered`, body: text.slice(0, 120), url: `/gift/${req.group.id}` }).catch(() => {});
    res.status(201).json({ thread: svc.threadOf(pairing.id) });
  });

  // Private "got it" marks. Only for ideas belonging to my person in this group.
  r.put('/groups/:groupId/ideas/:ideaId/got-it', (req, res) => {
    const pairing = needPairing(req, res);
    if (!pairing) return;
    const idea = db.prepare('SELECT id FROM ideas WHERE id = ? AND person_id = ?').get(req.params.ideaId, pairing.recipient_id);
    if (!idea) return res.status(404).json({ error: 'That idea isn’t on their list any more.' });
    if (req.body?.gotIt) db.prepare('INSERT OR IGNORE INTO bought (idea_id, giver_id, at) VALUES (?, ?, ?)').run(idea.id, req.person.id, new Date().toISOString());
    else db.prepare('DELETE FROM bought WHERE idea_id = ? AND giver_id = ?').run(idea.id, req.person.id);
    res.json({ gotIt: !!req.body?.gotIt });
  });

  // Browse everyone's tags in a group I'm in.
  r.get('/groups/:groupId/members', (req, res) => {
    const standing = { ...myStanding(req), me: req.person.id };
    const others = svc.membersOf(req.group.id).filter((m) => m.id !== req.person.id).map((m) => memberTag(m, standing));
    others.sort((a, b) => (b.isMyPerson - a.isMyPerson) || a.name.localeCompare(b.name));
    res.json({ group: svc.groupSummary(req.group, req.person.id), standing: standing.state, members: others });
  });

  r.get('/groups/:groupId/members/:personId', (req, res) => {
    const person = svc.getPerson(req.params.personId);
    // Only people who share this group: the param check already proved I'm in it.
    if (!person || !svc.isMember(req.group.id, person.id)) return res.status(404).json({ error: 'That person isn’t in this exchange.' });
    const standing = { ...myStanding(req), me: req.person.id };
    const member = person.id === req.person.id ? { ...svc.tagOf(person), isMyPerson: false, isMe: true } : memberTag(person, standing);
    res.json({ group: svc.groupSummary(req.group, req.person.id), standing: standing.state, member });
  });

  // The Christmas reveal: the whole circle, only once revealed.
  r.get('/groups/:groupId/circle', (req, res) => {
    if (!svc.isRevealed(req.group)) return res.status(403).json({ error: 'No peeking. The circle opens on exchange day.' });
    const pairs = svc.pairingsOf(req.group.id);
    const next = new Map(pairs.map((p) => [p.giver_id, p.recipient_id]));
    // Walk the loops so the circle reads in order.
    const order = [];
    const seen = new Set();
    for (const p of pairs) {
      if (seen.has(p.giver_id)) continue;
      const loop = [];
      let cur = p.giver_id;
      while (cur && !seen.has(cur)) { seen.add(cur); loop.push(cur); cur = next.get(cur); }
      order.push(loop);
    }
    const person = (id) => { const x = svc.getPerson(id); return x ? svc.brief(x) : { id, name: 'Someone', photo: null }; };
    res.json({
      group: svc.groupSummary(req.group, req.person.id),
      loops: order.map((loop) => loop.map((id) => ({ ...person(id), givesTo: next.get(id) }))),
    });
  });

  return r;
}
