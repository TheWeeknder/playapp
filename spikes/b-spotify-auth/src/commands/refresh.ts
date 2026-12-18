import { refreshTokens } from '../auth.js';
import { loadTokens, mask } from '../token-store.js';

/** Forces an access-token refresh and shows what changed (masked). */
export async function refreshCommand(): Promise<void> {
  const before = loadTokens();
  const after = await refreshTokens(before);
  console.log('Refresh worked.');
  console.log(`  access token:  ${mask(before.accessToken)} -> ${mask(after.accessToken)}`);
  const rotated = after.refreshToken !== before.refreshToken;
  console.log(`  refresh token: ${rotated ? `rotated (${mask(after.refreshToken)}), new one saved` : 'unchanged'}`);
  console.log(`  expires at:    ${new Date(after.expiresAt).toLocaleString()}`);
}
