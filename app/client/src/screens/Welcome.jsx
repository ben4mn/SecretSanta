import { useEffect, useState } from 'preact/hooks';
import { get, post } from '../lib/api.js';
import { createPasskey, usePasskey, canAutofill, passkeyMessage } from '../lib/passkey.js';
import { navigate } from '../lib/router.js';
import { refreshMe } from '../store.js';
import { HangingTag } from '../components/HangingTag.jsx';
import { Loading, Snow } from '../components/ui.jsx';
import { buzz } from '../lib/motion.js';
import { paperFor } from '../lib/pattern.js';

const FaceIdGlyph = () => (
  <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" aria-hidden="true">
    <path d="M3 8V5.5A2.5 2.5 0 0 1 5.5 3H8M16 3h2.5A2.5 2.5 0 0 1 21 5.5V8M21 16v2.5a2.5 2.5 0 0 1-2.5 2.5H16M8 21H5.5A2.5 2.5 0 0 1 3 18.5V16" />
    <path d="M8.5 9v1.5M15.5 9v1.5M12 9v4h-1M9 16c1.7 1.3 4.3 1.3 6 0" />
  </svg>
);

function useBusy() {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState(null);
  const run = async (fn) => {
    setBusy(true); setError(null);
    try { await fn(); }
    catch (e) { const m = passkeyMessage(e); if (m) setError(m); }
    finally { setBusy(false); }
  };
  return { busy, error, setError, run };
}

// ---------------------------------------------------------------------------
export function Invite({ token }) {
  const [info, setInfo] = useState(null);
  const { busy, error, run } = useBusy();

  useEffect(() => {
    get(`/invite/${encodeURIComponent(token)}`).then(setInfo).catch((e) => setInfo({ problem: e.status === 404 ? 'missing' : 'error', message: e.message }));
  }, [token]);

  if (!info) return <div class="app bare"><Loading /></div>;

  if (info.problem) {
    const copy = {
      used: ['This link has done its job.', 'It only works once. If this is your phone, sign in with Face ID. If it’s a new phone, ask Ben for a fresh link.'],
      expired: ['This link has gone stale.', 'Invite links last two weeks. Ask Ben to send a fresh one.'],
      replaced: ['There’s a newer link for you.', 'Ben sent you a fresher invite. Look for the latest message from him.'],
      missing: ['We can’t find that invite.', 'Check you copied the whole link, or ask Ben to send it again.'],
      error: ['Something went sideways.', info.message || 'Try opening the link again.'],
    }[info.problem];
    return (
      <div class="app bare on-table">
        <HangingTag twine={60}>
          <h2>{copy[0]}</h2>
          <p class="muted" style={{ marginTop: '10px' }}>{copy[1]}</p>
        </HangingTag>
        <div class="center" style={{ marginTop: '28px' }}>
          <a class="btn quiet on-table" href="/signin">Sign in with Face ID</a>
        </div>
      </div>
    );
  }

  const go = () => run(async () => {
    const { ceremonyId, options } = await post(`/auth/invite/${encodeURIComponent(token)}/options`);
    const response = await createPasskey(options);
    const out = await post(`/auth/invite/${encodeURIComponent(token)}/verify`, { ceremonyId, response });
    buzz([12, 40, 20]);
    await refreshMe();
    navigate(out.first ? '/me?welcome=1' : '/', { replace: true });
  });

  const paper = paperFor(info.personId, 26);
  return (
    <div class="app bare on-table welcome">
      <Snow count={28} />
      <HangingTag twine={78} label={`Gift tag for ${info.name}`}>
        <div class="to-line"><span class="hand">To:</span></div>
        <div class="big-name display">{info.firstName}</div>
        <hr class="rule" />
        <p class="from-line"><span class="hand">From:</span> the Foreman Secret Santa</p>
        <div class="welcome-paper" style={{ backgroundImage: paper.css, backgroundColor: paper.paper }} aria-hidden="true" />
      </HangingTag>

      <div class="welcome-copy">
        {!info.returning && <p class="hand paper-note-hand">that’s your very own wrapping paper</p>}
        {info.returning ? (
          <>
            <h1>New phone?</h1>
            <p>Tap below and this phone will remember your face too. Your gift tag and ideas come along.</p>
          </>
        ) : (
          <>
            <h1>You’re on the list.</h1>
            <p>
              {info.groups?.length ? <>You’re in <b>{info.groups.join(' and ')}</b>. </> : null}
              Tap below and your iPhone will ask for Face ID. That’s your key from now on. No passwords to forget.
            </p>
          </>
        )}
        {error && <p class="error-line" role="alert">{error}</p>}
        <button class="btn block" onClick={go} disabled={busy}>
          <FaceIdGlyph /> {busy ? 'Waiting for Face ID…' : 'Use Face ID'}
        </button>
        <p class="small table-muted center">Not {info.firstName}? Close this page and ask Ben for your own link.</p>
      </div>
    </div>
  );
}

// ---------------------------------------------------------------------------
export function Setup({ token }) {
  const [open, setOpen] = useState(null);
  const [name, setName] = useState('Ben');
  const { busy, error, run } = useBusy();
  useEffect(() => { get(`/setup/${encodeURIComponent(token)}`).then((r) => setOpen(r.open)).catch(() => setOpen(false)); }, [token]);
  if (open === null) return <div class="app bare"><Loading /></div>;

  const go = () => run(async () => {
    const { ceremonyId, options } = await post(`/auth/setup/${encodeURIComponent(token)}/options`, { name });
    const response = await createPasskey(options);
    await post(`/auth/setup/${encodeURIComponent(token)}/verify`, { ceremonyId, response });
    buzz([12, 40, 20]);
    await refreshMe();
    navigate('/workshop', { replace: true });
  });

  return (
    <div class="app bare on-table welcome">
      <HangingTag twine={70}>
        <div class="to-line"><span class="hand">To:</span></div>
        <div class="big-name display" style={{ fontSize: '38px' }}>the head elf</div>
        <hr class="rule" />
        <p class="from-line">Setting up the workshop</p>
      </HangingTag>
      <div class="welcome-copy">
        {open ? (
          <>
            <h1>Open the workshop.</h1>
            <p>This link works once. It makes you the admin and sets up Face ID on this phone.</p>
            <div class="sheet">
              <label class="field"><span>What should everyone call you?</span>
                <input class="input" value={name} onInput={(e) => setName(e.currentTarget.value)} autocomplete="given-name" />
              </label>
            </div>
            {error && <p class="error-line" role="alert">{error}</p>}
            <button class="btn block" onClick={go} disabled={busy || !name.trim()}><FaceIdGlyph /> {busy ? 'Waiting for Face ID…' : 'Use Face ID'}</button>
          </>
        ) : (
          <>
            <h1>This door is closed.</h1>
            <p>The setup link has already been used. Sign in with Face ID instead.</p>
            <a class="btn block" href="/signin">Sign in</a>
          </>
        )}
      </div>
    </div>
  );
}

// ---------------------------------------------------------------------------
export function SignIn() {
  const [cfg, setCfg] = useState({});
  const [email, setEmail] = useState('');
  const [sent, setSent] = useState(false);
  const { busy, error, setError, run } = useBusy();

  const finish = async () => {
    buzz(12);
    await refreshMe();
    navigate('/', { replace: true });
  };

  useEffect(() => {
    get('/config').then(setCfg).catch(() => {});
    // Conditional UI: on iPhone, tapping the email field offers the saved passkey.
    let cancelled = false;
    (async () => {
      if (!(await canAutofill())) return;
      try {
        const { ceremonyId, options } = await post('/auth/login/options');
        const response = await usePasskey(options, { autofill: true });
        if (cancelled) return;
        await post('/auth/login/verify', { ceremonyId, response });
        await finish();
      } catch { /* person ignored the suggestion */ }
    })();
    return () => { cancelled = true; };
  }, []);

  const go = () => run(async () => {
    const { ceremonyId, options } = await post('/auth/login/options');
    const response = await usePasskey(options);
    await post('/auth/login/verify', { ceremonyId, response });
    await finish();
  });

  const sendLink = () => run(async () => {
    if (!email.includes('@')) { setError('Type the email Ben has for you.'); return; }
    await post('/auth/email-link', { email });
    setSent(true);
  });

  return (
    <div class="app bare on-table welcome">
      <Snow count={28} />
      <HangingTag twine={78}>
        <p class="hand" style={{ fontSize: '30px', color: 'var(--ink-soft)' }}>Welcome back</p>
        <div class="big-name display" style={{ fontSize: '40px', marginTop: '6px' }}>Foreman Secret Santa</div>
      </HangingTag>
      <div class="welcome-copy">
        {error && <p class="error-line" role="alert">{error}</p>}
        <button class="btn block" onClick={go} disabled={busy}><FaceIdGlyph /> {busy ? 'Waiting for Face ID…' : 'Sign in with Face ID'}</button>
        {cfg.emailEnabled ? (
          <div class="sheet">
            {sent ? (
              <p>If that email is on Ben’s list, a sign-in link is on its way. It works once.</p>
            ) : (
              <>
                <label class="field"><span>New phone? Get a link by email</span>
                  <input class="input" type="email" inputmode="email" value={email} onInput={(e) => setEmail(e.currentTarget.value)} autocomplete="username webauthn" placeholder="you@example.com" />
                </label>
                <button class="link" onClick={sendLink} disabled={busy}>Email me a sign-in link</button>
              </>
            )}
          </div>
        ) : (
          <p class="small table-muted center">New phone, or Face ID not working? Ask Ben for a fresh link.</p>
        )}
      </div>
    </div>
  );
}
