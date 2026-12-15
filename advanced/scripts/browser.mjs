// Launch a Chromium for headless tooling (target compiling, e2e tests).
// Tries: $TETHER_CHROMIUM → Playwright's own → installed Edge → installed Chrome → /opt/pw-browsers.
import { existsSync } from 'node:fs';

export async function launchBrowser(options = {}) {
  const { chromium } = await import('playwright');
  const attempts = [];
  if (process.env.TETHER_CHROMIUM) attempts.push({ executablePath: process.env.TETHER_CHROMIUM });
  attempts.push({});
  attempts.push({ channel: 'msedge' });
  attempts.push({ channel: 'chrome' });
  if (existsSync('/opt/pw-browsers/chromium')) attempts.push({ executablePath: '/opt/pw-browsers/chromium' });
  let last;
  for (const a of attempts) {
    try {
      return await chromium.launch({ headless: true, ...options, ...a });
    } catch (e) {
      last = e;
    }
  }
  throw new Error(
    'No Chromium found. Run "npx playwright install chromium", or set TETHER_CHROMIUM to a Chrome/Edge executable.\n' +
      (last?.message ?? ''),
  );
}
