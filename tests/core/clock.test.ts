import { describe, expect, it } from 'vitest';
import { createConfig } from '../../src/main/core/config.js';
import { focus } from './fixtures/build.js';
import { TEST_PROFILES } from './helpers/profiles.js';
import { run, tick } from './helpers/run.js';

// synthetic: a system clock change makes timestamps jump backwards.
const config = createConfig({ profiles: TEST_PROFILES }); // enter 10 s
const play = (profileId: string) => ({ type: 'play', profileId, playlistId: `pl-${profileId}` });

describe('timestamps going backwards', () => {
  it('an earlier timestamp is treated as the latest one seen', () => {
    const { state, effects } = run(config, [
      focus(100_000, 'Code.exe', '<redacted>'), // focus candidate, deadline 110 000
      focus(50_000, 'RobloxPlayerBeta.exe', 'Roblox'), // clock jumped back: treated as 100 000
      tick(60_000), // also "in the past": fires nothing
    ]);
    expect(effects).toEqual([]);
    expect(state.candidate).toEqual({ profileId: 'gaming', deadline: 110_000 }); // not 60 000

    const later = run(config, [tick(109_999), tick(110_000)], state);
    expect(later.effects).toEqual([{ ...play('gaming'), at: 110_000 }]);
  });
});
