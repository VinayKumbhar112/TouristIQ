import { useEffect, useState } from 'react';
import {
  OIDC_AUTHORITY,
  OIDC_CLIENT_ID,
  OIDC_REDIRECT_URI,
  clearOfficerToken,
  getOfficerToken,
  saveOfficerToken,
} from './config';

type Discovery = { authorization_endpoint: string; token_endpoint: string };
const DISCOVERY_KEY = 'touristiq.oidc.discovery';
const VERIFIER_KEY = 'touristiq.oidc.verifier';
const STATE_KEY = 'touristiq.oidc.state';

function base64Url(bytes: Uint8Array): string {
  let binary = '';
  bytes.forEach(byte => { binary += String.fromCharCode(byte); });
  return btoa(binary).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
}

async function pkceChallenge(verifier: string): Promise<string> {
  const digest = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(verifier));
  return base64Url(new Uint8Array(digest));
}

async function discovery(): Promise<Discovery> {
  const cached = sessionStorage.getItem(DISCOVERY_KEY);
  if (cached) return JSON.parse(cached) as Discovery;
  const response = await fetch(`${OIDC_AUTHORITY}/.well-known/openid-configuration`);
  if (!response.ok) throw new Error('Unable to load officer identity configuration');
  const value = await response.json() as Discovery;
  sessionStorage.setItem(DISCOVERY_KEY, JSON.stringify(value));
  return value;
}

export function useOfficerAuth() {
  const configured = Boolean(OIDC_AUTHORITY && OIDC_CLIENT_ID);
  const [authenticated, setAuthenticated] = useState(Boolean(getOfficerToken()));

  useEffect(() => {
    if (!configured) return;
    const params = new URLSearchParams(window.location.search);
    const code = params.get('code');
    const state = params.get('state');
    if (!code || !state || state !== sessionStorage.getItem(STATE_KEY)) return;
    void (async () => {
      try {
        const oidc = await discovery();
        const body = new URLSearchParams({
          grant_type: 'authorization_code',
          client_id: OIDC_CLIENT_ID,
          redirect_uri: OIDC_REDIRECT_URI,
          code,
          code_verifier: sessionStorage.getItem(VERIFIER_KEY) ?? '',
        });
        const response = await fetch(oidc.token_endpoint, {
          method: 'POST',
          headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
          body,
        });
        if (!response.ok) throw new Error('Officer token exchange failed');
        const token = (await response.json() as { access_token?: string }).access_token;
        if (!token) throw new Error('Identity provider returned no access token');
        saveOfficerToken(token);
        setAuthenticated(true);
        window.history.replaceState({}, document.title, window.location.pathname);
      } catch (error) {
        console.error(error);
      }
    })();
  }, [configured]);

  const beginLogin = async () => {
    const oidc = await discovery();
    const verifier = base64Url(crypto.getRandomValues(new Uint8Array(32)));
    const state = base64Url(crypto.getRandomValues(new Uint8Array(24)));
    sessionStorage.setItem(VERIFIER_KEY, verifier);
    sessionStorage.setItem(STATE_KEY, state);
    const url = new URL(oidc.authorization_endpoint);
    url.search = new URLSearchParams({
      response_type: 'code', client_id: OIDC_CLIENT_ID, redirect_uri: OIDC_REDIRECT_URI,
      scope: 'openid profile', state, code_challenge: await pkceChallenge(verifier),
      code_challenge_method: 'S256',
    }).toString();
    window.location.assign(url.toString());
  };

  return {
    configured,
    authenticated: configured ? authenticated : true,
    beginLogin,
    logout: () => { clearOfficerToken(); setAuthenticated(false); },
  };
}
