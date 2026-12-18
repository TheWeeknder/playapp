import { parseArgs } from 'node:util';
import { callCounts } from './call-counter.js';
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
