import { startRegistration, startAuthentication, browserSupportsWebAuthnAutofill } from '@simplewebauthn/browser';

// In development (DEV_VIRTUAL_AUTHENTICATOR=1) the server serves a software authenticator that
// stands in for Face ID. The real WebAuthn path below is always the default.
const soft = () => window.__santaSoftAuthenticator;

export async function createPasskey(optionsJSON) {
  if (soft()) return soft().create(optionsJSON);
  return startRegistration({ optionsJSON });
}

export async function usePasskey(optionsJSON, { autofill = false } = {}) {
  if (soft()) return soft().get(optionsJSON, { prefer: localStorage.getItem('santa:dev-prefer') || undefined });
  return startAuthentication({ optionsJSON, useBrowserAutofill: autofill });
}

export const canAutofill = () => !soft() && browserSupportsWebAuthnAutofill();

/** Turn WebAuthn errors into plain words. Returns null when the person simply cancelled. */
export function passkeyMessage(err) {
  const name = err?.name || err?.cause?.name;
  if (name === 'NotAllowedError' || name === 'AbortError') return null;
  if (name === 'InvalidStateError') return 'This phone already has Face ID set up for you. Use “Sign in with Face ID” instead.';
  if (name === 'NotSupportedError' || name === 'SecurityError') return 'This browser can’t use Face ID here. Open the link in Safari on your iPhone.';
  return err?.message || 'Face ID didn’t go through. Try again.';
}
