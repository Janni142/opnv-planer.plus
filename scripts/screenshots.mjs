/**
 * Erzeugt die Screenshots in docs/screenshots/ mit Playwright + Chromium.
 * Voraussetzung: Server läuft auf BASE_URL (Standard http://localhost:4000).
 *
 *   node scripts/screenshots.mjs
 */
import { chromium, devices } from 'playwright';
import fs from 'node:fs';
import path from 'node:path';

// In dieser Umgebung liegt Chromium unter /opt/pw-browsers – sonst nimmt
// Playwright den mitgelieferten Browser.
const EXECUTABLE = process.env.CHROMIUM_PATH ?? '/opt/pw-browsers/chromium';
const launchOptions = fs.existsSync(EXECUTABLE)
  ? { executablePath: EXECUTABLE, args: ['--force-color-profile=srgb', '--lang=de-DE'] }
  : { args: ['--force-color-profile=srgb', '--lang=de-DE'] };

const BASE = process.env.BASE_URL ?? 'http://localhost:4000';
const OUT = path.resolve('docs/screenshots');
fs.mkdirSync(OUT, { recursive: true });

const phone = { ...devices['Pixel 7'], locale: 'de-DE', timezoneId: 'Europe/Berlin' };

async function shot(page, name, { wait = 900, scrollTo = null, fullPage = false } = {}) {
  await page.waitForTimeout(wait);
  if (scrollTo) {
    await page.locator(scrollTo).first().scrollIntoViewIfNeeded().catch(() => {});
    await page.waitForTimeout(500);
  }
  await page.screenshot({ path: path.join(OUT, `${name}.png`), fullPage });
  console.log('  ✓', `${name}.png`);
}

/** ISO-Zeitstempel für "heute um HH:MM" in der Zeitzone der Seite. */
async function localIso(page, hours, minutes) {
  return page.evaluate(
    ([h, m]) => {
      const d = new Date();
      d.setHours(h, m, 0, 0);
      return d.toISOString();
    },
    [hours, minutes],
  );
}

async function setTheme(page, theme) {
  await page.evaluate((t) => {
    localStorage.setItem('oepnv-theme', JSON.stringify ? t : t);
    document.documentElement.setAttribute('data-theme', t);
  }, theme);
}

const run = async () => {
  const browser = await chromium.launch(launchOptions);
  const ctx = await browser.newContext(phone);
  const page = await ctx.newPage();

  console.log('Screenshots werden erzeugt …');

  // Anmelden, damit Favoriten/Community-Aktionen sichtbar sind
  await page.goto(`${BASE}/login`, { waitUntil: 'networkidle' });
  await setTheme(page, 'dark');
  await page.reload({ waitUntil: 'networkidle' });
  await shot(page, '05-login');

  await page.getByRole('button', { name: /Ohne Registrierung/ }).click();
  await page.waitForURL(`${BASE}/`, { timeout: 15000 }).catch(() => {});
  await page.waitForTimeout(1200);

  // 1. Planer mit Ergebnis inkl. Durchbindung.
  // Die Durchbindung 12 -> 34 gilt abends, deshalb 20:30 Uhr als Abfahrtszeit.
  const evening = await localIso(page, 20, 30);
  const url = new URL(`${BASE}/`);
  url.searchParams.set('from', 'de:demo:steilshoop');
  url.searchParams.set('to', 'de:demo:billstedt');
  url.searchParams.set('fromName', 'Steilshoop');
  url.searchParams.set('toName', 'Billstedt');
  url.searchParams.set('departure', evening);
  await page.goto(url.toString(), { waitUntil: 'networkidle' });
  await page.waitForTimeout(2200);
  await shot(page, '00-planer-suche');
  await shot(page, '01-planer-durchbindung', { scrollTo: '.through-banner', wait: 400 });

  // 2. Abfahrtstafel
  await page.goto(`${BASE}/abfahrten/${encodeURIComponent('de:demo:hbf')}?name=${encodeURIComponent('Hamburg Hauptbahnhof')}`, {
    waitUntil: 'networkidle',
  });
  await shot(page, '02-abfahrten', { wait: 1600, scrollTo: '.dep-row' });

  // 3. Durchbindungen-Liste
  await page.goto(`${BASE}/durchbindungen`, { waitUntil: 'networkidle' });
  await shot(page, '03-durchbindungen', { wait: 1200, scrollTo: 'article.card' });

  // 4. Durchbindung im Detail
  await page.goto(`${BASE}/durchbindungen`, { waitUntil: 'networkidle' });
  await page.waitForTimeout(900);
  const first = page.locator('a[href^="/durchbindungen/"]').first();
  await first.click();
  await shot(page, '04-durchbindung-detail', { wait: 1400 });

  // 6. Formular
  await page.goto(`${BASE}/durchbindungen/neu`, { waitUntil: 'networkidle' });
  await shot(page, '06-durchbindung-eintragen', { wait: 1200, scrollTo: 'form.card' });

  // 7. Feed
  await page.goto(`${BASE}/feed`, { waitUntil: 'networkidle' });
  await shot(page, '07-feed', { wait: 1200, scrollTo: 'article.card' });

  // 8. Störungen
  await page.goto(`${BASE}/stoerungen`, { waitUntil: 'networkidle' });
  await shot(page, '08-stoerungen', { wait: 1200, scrollTo: 'article.card' });

  // 9. Karte
  await page.goto(`${BASE}/karte`, { waitUntil: 'networkidle' });
  await shot(page, '09-karte', { wait: 3000 });

  // 10. Werkzeuge
  await page.goto(`${BASE}/werkzeuge`, { waitUntil: 'networkidle' });
  await shot(page, '10-werkzeuge', { wait: 1400 });

  // 11. Konto (helles Design)
  await setTheme(page, 'light');
  await page.goto(`${BASE}/konto`, { waitUntil: 'networkidle' });
  await shot(page, '11-konto-hell', { wait: 1200 });

  // 12. Community
  await page.goto(`${BASE}/community`, { waitUntil: 'networkidle' });
  await shot(page, '12-community-hell', { wait: 1200 });

  await ctx.close();

  // 13. Desktop-Ansicht
  const desktop = await browser.newContext({
    viewport: { width: 1440, height: 900 },
    deviceScaleFactor: 2,
    locale: 'de-DE',
    timezoneId: 'Europe/Berlin',
  });
  const dp = await desktop.newPage();
  await dp.goto(`${BASE}/`, { waitUntil: 'networkidle' });
  await setTheme(dp, 'dark');
  const durl = new URL(`${BASE}/`);
  durl.searchParams.set('from', 'de:demo:steilshoop');
  durl.searchParams.set('to', 'de:demo:billstedt');
  durl.searchParams.set('fromName', 'Steilshoop');
  durl.searchParams.set('toName', 'Billstedt');
  durl.searchParams.set('departure', await localIso(dp, 20, 30));
  await dp.goto(durl.toString(), { waitUntil: 'networkidle' });
  await shot(dp, '13-desktop-planer', { wait: 2200 });
  await desktop.close();

  await browser.close();
  console.log('Fertig – Dateien liegen in docs/screenshots/');
};

run().catch((err) => {
  console.error(err);
  process.exit(1);
});
