import { render } from 'preact';
import { useEffect } from 'preact/hooks';
import '@fontsource-variable/fraunces/soft.css';
import '@fontsource-variable/fraunces/soft-italic.css';
import '@fontsource/alegreya-sans/400.css';
import '@fontsource/alegreya-sans/500.css';
import '@fontsource/alegreya-sans/700.css';
import '@fontsource/reenie-beanie/400.css';
import './styles.css';
import './screens.css';
import { usePath, match, navigate, installLinkInterceptor } from './lib/router.js';
import { useMe } from './store.js';
import { Loading, TabBar, ToastHost } from './components/ui.jsx';
import { Invite, Setup, SignIn } from './screens/Welcome.jsx';
import { Home } from './screens/Home.jsx';
import { MyTag } from './screens/MyTag.jsx';
import { Gift } from './screens/Gift.jsx';
import { Circle } from './screens/Circle.jsx';
import { Members, Member } from './screens/Members.jsx';
import { Workshop, PersonDetail, GroupDetail } from './screens/Workshop.jsx';

const PUBLIC = [
  ['/invite/:token', (p) => <Invite token={p.token} />],
  ['/setup/:token', (p) => <Setup token={p.token} />],
  ['/signin', () => <SignIn />],
];

const PRIVATE = [
  ['/', (p, data) => <Home data={data} />],
  ['/me', (p, data) => <MyTag data={data} />],
  ['/gift/:id', (p) => <Gift groupId={p.id} />],
  ['/circle/:id', (p) => <Circle groupId={p.id} />],
  ['/group/:id', (p) => <Members groupId={p.id} />],
  ['/group/:id/:person', (p) => <Member groupId={p.id} personId={p.person} />],
  ['/workshop', () => <Workshop />, true],
  ['/workshop/people/:id', (p) => <PersonDetail id={p.id} />, true],
  ['/workshop/groups/:id', (p) => <GroupDetail id={p.id} />, true],
];

function Private({ path }) {
  const me = useMe();
  useEffect(() => { if (me.status === 'signed-out') navigate('/signin', { replace: true }); }, [me.status]);
  if (me.status !== 'ready') {
    if (me.status === 'error') return <div class="app"><div class="sheet"><p>{me.error?.message}</p><button class="link" onClick={() => location.reload()}>Try again</button></div></div>;
    return <div class="app"><Loading /></div>;
  }
  const isAdmin = me.data.me.isAdmin;
  for (const [pattern, view, adminOnly] of PRIVATE) {
    const params = match(pattern, path);
    if (!params) continue;
    if (adminOnly && !isAdmin) break;
    return (
      <>
        <main class="app" key={path}>{view(params, me.data)}</main>
        <TabBar path={path} isAdmin={isAdmin} />
      </>
    );
  }
  return (
    <>
      <main class="app on-table">
        <div class="lost">
          <p class="hand">Hmm.</p>
          <h1>This page wandered off.</h1>
          <a class="btn" href="/">Go home</a>
        </div>
      </main>
      <TabBar path={path} isAdmin={isAdmin} />
    </>
  );
}

function App() {
  const path = usePath();
  for (const [pattern, view] of PUBLIC) {
    const params = match(pattern, path);
    if (params) return <>{view(params)}<ToastHost /></>;
  }
  return <><Private path={path} /><ToastHost /></>;
}

async function boot() {
  installLinkInterceptor();
  // Dev only: the server serves a software passkey when DEV_VIRTUAL_AUTHENTICATOR=1.
  try {
    const cfg = await fetch('/api/config', { credentials: 'same-origin' }).then((r) => r.json());
    if (cfg.devVirtualAuthenticator) {
      const devUrl = `${location.origin}/dev/soft-authenticator.js`;
      await import(/* @vite-ignore */ devUrl);
    }
  } catch { /* offline: carry on */ }
  render(<App />, document.getElementById('app'));
  if (import.meta.env.PROD && 'serviceWorker' in navigator) navigator.serviceWorker.register('/sw.js').catch(() => {});
}
boot();
