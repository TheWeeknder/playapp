import { parseArgs } from 'node:util';
import { callCounts } from './call-counter.js';
import { devicesCommand } from './commands/devices.js';
import { loginCommand } from './commands/login.js';
import { pauseCommand } from './commands/pause.js';
import { playCommand } from './commands/play.js';
import { playlistsCommand } from './commands/playlists.js';
import { refreshCommand } from './commands/refresh.js';
import { stateCommand } from './commands/state.js';
import { whoamiCommand } from './commands/whoami.js';

// Usage: npm run spike -- <command> [args] [--device <id>] [--limit <n>]
const { positionals, values } = parseArgs({
  allowPositionals: true,
  options: { device: { type: 'string' }, limit: { type: 'string' } },
});
const [command, ...args] = positionals;

const commands: Record<string, () => Promise<void>> = {
  login: loginCommand,
  whoami: whoamiCommand,
  playlists: () => playlistsCommand(values.limit),
  devices: devicesCommand,
  state: stateCommand,
  play: () => playCommand(args, values.device),
  pause: () => pauseCommand(values.device),
  refresh: refreshCommand,
};

const run = command === undefined ? undefined : commands[command];
if (run === undefined) {
  console.error(`Usage: npm run spike -- <${Object.keys(commands).join('|')}> [args] [--device <id>]`);
  process.exit(1);
}

process.on('exit', () => {
  console.log(`\nAPI calls this run: ${callCounts.api} (+ ${callCounts.token} token requests)`);
});

try {
  await run();
} catch (error) {
  const name = (error as Error).name;
  console.error(`${name === 'Error' ? 'Error' : name}: ${(error as Error).message}`);
  process.exitCode = 1;
}
