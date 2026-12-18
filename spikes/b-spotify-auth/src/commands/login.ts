import { login } from '../auth.js';
import { mask } from '../token-store.js';

/** Runs the PKCE flow and saves the tokens to .tokens.json. */
export async function loginCommand(): Promise<void> {
  const tokens = await login();
  console.log('Logged in. Tokens saved to .tokens.json (gitignored).');
  console.log(`  access token:  ${mask(tokens.accessToken)}`);
  console.log(`  refresh token: ${mask(tokens.refreshToken)}`);
  console.log(`  expires at:    ${new Date(tokens.expiresAt).toLocaleString()}`);
  console.log(`  scopes:        ${tokens.scope}`);
}
