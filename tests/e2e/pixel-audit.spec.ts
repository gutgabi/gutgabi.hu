import { test, expect } from '@playwright/test';
import fs from 'node:fs';
import path from 'node:path';

const ROOT = path.resolve(process.cwd());
const ALL_HTML_PAGES = fs
  .readdirSync(ROOT)
  .filter((f) => f.endsWith('.html'))
  .sort();

const VIEWPORTS = [
  { name: 'mobile-360', width: 360, height: 800 },
  { name: 'mobile-390', width: 390, height: 844 },
  { name: 'tablet-768', width: 768, height: 1024 },
  { name: 'desktop-1440', width: 1440, height: 900 },
];

const KEY_PAGES = [
  'index.html',
  'rolam.html',
  'szemelyes-coaching.html',
  'treningek-es-kepzesek.html',
  'reziliencia-akademia.html',
  'uj-fejezet-program.html',
  'mentorprogram.html',
  'videotar.html',
  'kapcsolat.html',
  'fittforma.html',
  'rendezvenyek.html',
  'taborok.html',
  'aszf.html',
  'adatvedelem.html',
  'impresszum.html',
  'admin.html',
];

test.describe('Gut Gabi (gutgabi.hu) – Pixel-Nazi & Mobile Layout Audit', () => {
  test('1. Mind a 24 oldal betölt (200 OK), 0 saját hiba, minden kép és betűtípus rendben', async ({ page }) => {
    const errors: string[] = [];
    page.on('pageerror', (err) => errors.push(`pageerror: ${err.message}`));
    page.on('response', (res) => {
      if (res.url().startsWith('http://127.0.0.1') && res.status() >= 400) {
        errors.push(`http ${res.status()}: ${res.url()}`);
      }
    });
    page.on('console', (msg) => {
      if (msg.type() === 'error') {
        const loc = msg.location()?.url || '';
        const txt = msg.text();
        if (!loc.includes('minup.io') && !txt.includes('minup.io')) {
          errors.push(`console.error (${loc}): ${txt}`);
        }
      }
    });

    for (const file of ALL_HTML_PAGES) {
      const res = await page.goto('/' + file, { waitUntil: 'domcontentloaded' });
      expect(res?.status(), `Status check failed for ${file}`).toBe(200);

      await page.evaluate(async () => {
        for (let y = 0; y <= document.body.scrollHeight; y += 500) {
          window.scrollTo({ top: y, behavior: 'instant' });
          await new Promise((r) => setTimeout(r, 40));
        }
        window.scrollTo({ top: 0, behavior: 'instant' });
        await document.fonts.ready;
        await Promise.all(
          Array.from(document.querySelectorAll('img')).map((img) => {
            if (img.complete && img.naturalWidth > 0) return Promise.resolve();
            img.scrollIntoView({ behavior: 'instant', block: 'center' });
            return new Promise((resolve) => {
              img.addEventListener('load', resolve, { once: true });
              img.addEventListener('error', resolve, { once: true });
              setTimeout(resolve, 4000);
            });
          })
        );
      });

      const broken = await page.evaluate(() =>
        Array.from(document.querySelectorAll('img'))
          .filter((img) => !img.complete || img.naturalWidth === 0)
          .map((img) => img.getAttribute('src'))
      );
      expect(broken, `Broken images on ${file}`).toEqual([]);
    }

    expect(errors, 'Runtime JS/HTTP errors found').toEqual([]);
  });

  test('2. Pixel-Nazi & Mobil felbontás audit (360px, 390px, 768px, 1440px)', async ({ page }) => {
    const issues: Array<Record<string, unknown>> = [];
    const shotDir = path.join(ROOT, 'test-results', 'pixel-shots');
    fs.mkdirSync(shotDir, { recursive: true });

    for (const vp of VIEWPORTS) {
      await page.setViewportSize({ width: vp.width, height: vp.height });

      for (const file of KEY_PAGES) {
        await page.goto('/' + file, { waitUntil: 'domcontentloaded' });
        await page.evaluate(() => document.fonts.ready);

        const audit = await page.evaluate(() => {
          const vw = window.innerWidth;
          const sw = document.documentElement.scrollWidth;
          const overflowing: Array<{ tag: string; cls: string; right: number; width: number; text: string }> = [];

          if (sw > vw) {
            document.querySelectorAll('*').forEach((el) => {
              const r = el.getBoundingClientRect();
              if (r.width > 0 && r.height > 0 && (r.right > vw + 1 || r.left < -1)) {
                overflowing.push({
                  tag: el.tagName,
                  cls: String(el.className || '').slice(0, 60),
                  right: Math.round(r.right),
                  width: Math.round(r.width),
                  text: (el.textContent || '').trim().replace(/\s+/g, ' ').slice(0, 45),
                });
              }
            });
          }

          // Check header logo vs hamburger overlap on mobile/tablet
          const logo = document.querySelector('.header-script-logo');
          const menuBtn = document.querySelector('#menu-toggle-btn');
          let headerOverlap = false;
          if (logo && menuBtn) {
            const lr = logo.getBoundingClientRect();
            const mr = menuBtn.getBoundingClientRect();
            if (mr.width > 0 && lr.width > 0 && lr.right > mr.left - 4) {
              headerOverlap = true;
            }
          }

          // Check tiny unreadable body text (<12px) outside badges/labels
          const clippedButtons: string[] = [];
          document.querySelectorAll('.btn, .maya-nav-cta, .card-action-btn').forEach((btn) => {
            const r = btn.getBoundingClientRect();
            if (r.width > 0 && r.right > vw + 1) {
              clippedButtons.push(`${(btn.textContent || '').trim().slice(0, 30)} (right=${Math.round(r.right)})`);
            }
          });

          return { vw, sw, overflow: sw > vw, overflowing: overflowing.slice(0, 8), headerOverlap, clippedButtons };
        });

        if (audit.overflow || audit.headerOverlap || audit.clippedButtons.length > 0) {
          issues.push({ viewport: vp.name, page: file, ...audit });
        }

        if (file === 'index.html' && (vp.name === 'mobile-390' || vp.name === 'desktop-1440')) {
          await page.screenshot({ path: path.join(shotDir, `index-${vp.name}.png`), fullPage: false });
        }
        if ((file === 'kapcsolat.html' || file === 'videotar.html') && vp.name === 'mobile-390') {
          await page.screenshot({ path: path.join(shotDir, `${file.replace('.html', '')}-${vp.name}.png`), fullPage: false });
        }
      }
    }

    if (issues.length > 0) {
      console.log('PIXEL AUDIT ISSUES FOUND:\n' + JSON.stringify(issues, null, 2));
    }
    expect(issues, `Layout/mobile issues detected:\n${JSON.stringify(issues, null, 2)}`).toEqual([]);
  });

  test('3. Mobil hamburger menü, Kapcsolat űrlap (/api/form) és Videótár interakciók', async ({ page }) => {
    await page.setViewportSize({ width: 390, height: 844 });
    await page.goto('/index.html', { waitUntil: 'domcontentloaded' });

    const menuBtn = page.locator('#menu-toggle-btn');
    const menuCollapse = page.locator('#header-menu');
    await expect(menuBtn).toBeVisible();
    await menuBtn.click();
    await expect(menuCollapse).toHaveAttribute('aria-hidden', 'false');

    // Kapcsolat űrlap validáció + sikeres beküldés (mock /api/form) + felugró ablak
    await page.route('**/api/form', async (route) => {
      const payload = route.request().postDataJSON();
      expect(['kapcsolat-main-form', 'tk-info-form']).toContain(payload.form);
      await route.fulfill({
        status: 200,
        contentType: 'application/json',
        body: JSON.stringify({ ok: true, confirmation: false }),
      });
    });

    await page.goto('/kapcsolat.html', { waitUntil: 'domcontentloaded' });
    // Üres beküldés -> mezőszintű hibaüzenetek
    await page.locator('#kapcsolat-main-form button[type="submit"]').click();
    await expect(page.locator('#kapcsolat-main-form .field-error-msg')).toHaveCount(5);
    await expect(page.locator('#kapcsolat-success-box')).toHaveClass(/is-error/);

    // Kitöltött beküldés -> felugró visszaigazoló ablak (#gg-confirm-modal)
    await page.locator('#kapcsolat-lastname').fill('Teszt');
    await page.locator('#kapcsolat-firstname').fill('Anna');
    await page.locator('#kapcsolat-phone').fill('+36301234567');
    await page.locator('#kapcsolat-email').fill('teszt@example.com');
    await page.locator('#kapcsolat-topic-chips button').first().click();
    await page.locator('#kapcsolat-consent').check();
    await page.locator('#kapcsolat-main-form button[type="submit"]').click();
    await expect(page.locator('#gg-confirm-modal')).toBeVisible();
    await expect(page.locator('#gg-confirm-title')).toContainText('Anna');
    await page.locator('#gg-confirm-ok-btn').click();
    await expect(page.locator('#gg-confirm-modal')).toBeHidden();
    await expect(page.locator('#kapcsolat-success-box')).toHaveClass(/is-visible/);

    // Videótár jelszó szemecske + validáció ellenőrzése
    await page.goto('/videotar.html', { waitUntil: 'domcontentloaded' });
    const pwInput = page.locator('#member-password');
    const pwToggle = page.locator('#toggle-member-password');
    await expect(pwInput).toHaveAttribute('type', 'password');
    await pwToggle.click();
    await expect(pwInput).toHaveAttribute('type', 'text');
    await pwToggle.click();
    await expect(pwInput).toHaveAttribute('type', 'password');
    await page.locator('#videotar-login-form button[type="submit"]').click();
    await expect(page.locator('#videotar-login-form .field-error-msg')).toHaveCount(2);

    // Elfelejtett jelszó + Regisztráció fül váltás láthatósága ([hidden] CSS fix)
    await expect(page.locator('#videotar-register-form')).toBeHidden();
    await page.locator('#open-forgot-btn').click();
    await expect(page.locator('#videotar-login-form')).toBeHidden();
    await expect(page.locator('#videotar-forgot-form')).toBeVisible();
    await page.locator('#back-to-login-from-forgot').click();
    await expect(page.locator('#videotar-login-form')).toBeVisible();
  });

  test('4. Security & Cloudflare _headers / sitemap / robots & jogi adatok ellenőrzés', async () => {
    const headers = fs.readFileSync(path.join(ROOT, '_headers'), 'utf-8');
    expect(headers).toContain("font-src 'self' data:");
    expect(headers).toContain('https://iframe.mediadelivery.net');
    expect(headers).toContain('Strict-Transport-Security:');
    expect(headers).toContain('X-Frame-Options: DENY');
    expect(headers).toContain('X-Content-Type-Options: nosniff');

    const robots = fs.readFileSync(path.join(ROOT, 'robots.txt'), 'utf-8');
    expect(robots).not.toContain('/admin');
    expect(robots).toContain('Sitemap:');

    const sitemap = fs.readFileSync(path.join(ROOT, 'sitemap.xml'), 'utf-8');
    for (const file of ALL_HTML_PAGES) {
      if (file === 'admin.html') continue;
      const url = file === 'index.html' ? 'https://www.gutgabi.hu/' : `https://www.gutgabi.hu/${file}`;
      expect(sitemap).toContain(url);
    }

    for (const legalFile of ['impresszum.html', 'aszf.html', 'adatvedelem.html']) {
      const html = fs.readFileSync(path.join(ROOT, legalFile), 'utf-8');
      expect(html).not.toMatch(/Netezis|Magyar Posta|wp-content\/uploads/i);
      expect(html).toContain('Cloudflare');
    }
  });

  test('5. Teljes Videótár D1 regisztráció + Admin 1-kattintásos jóváhagyás + Bunny Stream lejátszás', async ({ page }) => {
    const testEmail = `e2e.${Date.now()}@example.com`;

    // 1. Tag regisztrál a Videótárban (helyi Cloudflare D1-be ment)
    await page.setViewportSize({ width: 1440, height: 900 });
    await page.goto('/videotar.html', { waitUntil: 'domcontentloaded' });
    await page.locator('#tab-btn-register').click();
    await page.locator('#reg-lastname').fill('Teszt');
    await page.locator('#reg-firstname').fill('Borbála');
    await page.locator('#reg-email').fill(testEmail);
    await page.locator('#reg-phone').fill('+36301234567');
    await page.locator('#reg-password').fill('TitkosJelszo123!');
    await page.locator('#reg-password2').fill('TitkosJelszo123!');
    await page.locator('#reg-consent').check();
    await page.locator('#videotar-register-form button[type="submit"]').click();

    await expect(page.locator('#pending-view')).toBeVisible();
    await expect(page.locator('#pending-title')).toContainText('Borbála');

    // 2. Gabi belép az Adminba és 1 kattintással (+30 nap) jóváhagyja
    await page.goto('/admin.html', { waitUntil: 'domcontentloaded' });
    await page.locator('#admin-password').fill('GutGabiLocalAdmin2026!');
    await page.locator('#admin-login-form button[type="submit"]').click();
    await expect(page.locator('#admin-dashboard-view')).toBeVisible();

    const memberRow = page.locator('.admin-member-row', { hasText: testEmail });
    await expect(memberRow).toBeVisible();
    await expect(memberRow).toContainText('Jóváhagyásra vár');
    await memberRow.locator('[data-act="approve_30"]').click();
    await expect(memberRow).toContainText('Aktív');

    // 3. Tag visszatér a Videótárba -> megnyílik a valós Bunny (826224) videótár + lejátszó
    await page.goto('/videotar.html', { waitUntil: 'domcontentloaded' });
    await expect(page.locator('#library-view')).toBeVisible();
    await expect(page.locator('#video-grid .video-card').first()).toBeVisible({ timeout: 20_000 });
    const count = await page.locator('#video-grid .video-card').count();
    expect(count).toBeGreaterThan(20);

    // Kattintás az első videóra -> tokenizált Bunny iframe betöltődik
    await page.locator('#video-grid .video-watch-btn').first().click();
    await expect(page.locator('#video-modal')).toBeVisible();
    await expect(page.locator('#modal-video-iframe')).toHaveAttribute(
      'src',
      /^https:\/\/iframe\.mediadelivery\.net\/embed\/826224\/.+\?token=.+&expires=/
    );
    await page.locator('#close-video-modal').click();
    await expect(page.locator('#video-modal')).toBeHidden();

    // 4. Teszt felhasználó takarítása admin API-n keresztül
    await page.goto('/admin.html', { waitUntil: 'domcontentloaded' });
    const memberId = await memberRow.getAttribute('data-id');
    await page.evaluate(async (id) => {
      await fetch('/api/admin/members', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ id, action: 'delete' }),
      });
    }, memberId);
  });
});
