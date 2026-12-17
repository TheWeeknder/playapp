import { parseArgs } from 'node:util';
import type { FocusEvent, FocusWatcher } from './focus.js';
import { PaymoWatcher } from './watchers/paymo-watcher.js';
import { PollingWatcher } from './watchers/polling-watcher.js';

// Usage: npm start -- --lib paymo   (default)
//        npm start -- --lib get-windows
const { values } = parseArgs({ options: { lib: { type: 'string', default: 'paymo' } } });

let watcher: FocusWatcher;
if (values.lib === 'paymo') {
  watcher = new PaymoWatcher();
} else if (values.lib === 'get-windows') {
  watcher = new PollingWatcher();
} else {
  console.error(`Unknown --lib "${values.lib}". Use "paymo" or "get-windows".`);
  process.exit(1);
}

console.log(`Watching focused window with ${values.lib}. Press Ctrl+C to stop.`);

watcher.start((e) => console.log(formatLine(e)));

process.on('SIGINT', () => {
  watcher.stop();
  console.log('Stopped.');
  // Exit explicitly: paymo's native watch thread may keep the process alive after unsubscribe.
  process.exit(0);
});

function formatLine(e: FocusEvent | null): string {
  if (e === null) return `${formatTime(Date.now())}  (no focused window)`;
  return `${formatTime(e.timestamp)}  ${e.processName}  pid=${e.pid}  "${e.title}"  ${e.path ?? '(no path)'}`;
}

/** Local time as "YYYY-MM-DD HH:mm:ss.SSS". */
function formatTime(ms: number): string {
  const d = new Date(ms);
  const pad = (n: number, width = 2) => String(n).padStart(width, '0');
  return (
    `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())} ` +
    `${pad(d.getHours())}:${pad(d.getMinutes())}:${pad(d.getSeconds())}.${pad(d.getMilliseconds(), 3)}`
  );
}
