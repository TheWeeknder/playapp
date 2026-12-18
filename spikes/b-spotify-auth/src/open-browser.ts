import { execFile } from 'node:child_process';

/**
 * Opens a URL in the default browser on Windows, without a shell
 * (`cmd /c start` would cut the URL at the first "&").
 */
export function openBrowser(url: string): void {
  execFile('rundll32', ['url.dll,FileProtocolHandler', url], (error) => {
    if (error) console.log('Could not open the browser automatically. Open the URL above by hand.');
  });
}
