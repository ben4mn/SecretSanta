import { useEffect, useState } from 'preact/hooks';
import { get } from './lib/api.js';

// One shared copy of /api/me. Screens call refreshMe() after changes.
let state = { status: 'idle', data: null, error: null };
const subs = new Set();
const set = (s) => { state = { ...state, ...s }; subs.forEach((f) => f(state)); };

export async function refreshMe() {
  if (state.status === 'idle') set({ status: 'loading' });
  try { set({ status: 'ready', data: await get('/me'), error: null }); }
  catch (e) { set({ status: e.status === 401 ? 'signed-out' : 'error', data: null, error: e }); }
  return state;
}
export function clearMe() { set({ status: 'signed-out', data: null }); }

export function useMe() {
  const [s, setS] = useState(state);
  useEffect(() => {
    subs.add(setS);
    if (state.status === 'idle') refreshMe();
    return () => subs.delete(setS);
  }, []);
  return s;
}
