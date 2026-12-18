import { parseArgs } from 'node:util';
import { loginCommand } from './commands/login.js';
import { refreshCommand } from './commands/refresh.js';

// Usage: npm run spike -- <command> [args]
const { positionals } = parseArgs({ allowPositionals: true, options: {} });
const [command] = positionals;

const commands: Record<string, () => Promise<void>> = {
  login: loginCommand,
  refresh: refreshCommand,
};

const run = command === undefined ? undefined : commands[command];
if (run === undefined) {
  console.error(`Usage: npm run spike -- <${Object.keys(commands).join('|')}>`);
  process.exit(1);
}

try {
  await run();
} catch (error) {
  console.error(`Error: ${(error as Error).message}`);
  process.exitCode = 1;
}
