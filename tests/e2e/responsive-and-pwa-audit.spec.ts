import { expect, Page, test } from '@playwright/test';

interface ViewportCase {
  label: string;
  width: number;
  height: number;
}

const VIEWPORTS: ViewportCase[] = [
  { label: 'Mobil Dikey', width: 390, height: 844 },
  { label: 'Tablet Dikey', width: 768, height: 1024 },
  { label: 'Tablet Yatay', width: 1024, height: 768 },
];

async function assertNoHorizontalOverflow(page: Page, viewportLabel: string, screenName: string) {
  const metrics = await page.evaluate(() => ({
    scrollWidth: document.documentElement.scrollWidth,
    innerWidth: window.innerWidth,
  }));
  console.log(
    `[OVERFLOW] ${viewportLabel} | ${screenName}: scrollWidth=${metrics.scrollWidth}px innerWidth=${metrics.innerWidth}px`
  );
  expect(
    metrics.scrollWidth,
    `Horizontal overflow detected on ${screenName} (${viewportLabel}): scrollWidth=${metrics.scrollWidth} > innerWidth+1=${metrics.innerWidth + 1}`
  ).toBeLessThanOrEqual(metrics.innerWidth + 1);
}

async function assertTouchTargetAtLeast64(page: Page, testId: string, viewportLabel: string) {
  const locator = page.getByTestId(testId).first();
  await expect(locator, `${testId} should be visible on ${viewportLabel}`).toBeVisible();
  const box = await locator.boundingBox();
  expect(box, `${testId} boundingBox should exist on ${viewportLabel}`).not.toBeNull();
  console.log(
    `[CCI-64PX] ${viewportLabel} | ${testId}: ${Math.round(box!.width)}x${Math.round(box!.height)}px`
  );
  expect(
    box!.width,
    `${testId} width (${box!.width}px) < 64px on ${viewportLabel}`
  ).toBeGreaterThanOrEqual(64);
  expect(
    box!.height,
    `${testId} height (${box!.height}px) < 64px on ${viewportLabel}`
  ).toBeGreaterThanOrEqual(64);
}

test.describe('PWA Install Readiness & Multi-Viewport Responsive / CCI (>= 64px) Audit', () => {
  test('verifies PWA manifest link, valid standalone manifest.json, and servable sw.js', async ({
    page,
    request,
  }) => {
    await page.goto('/');

    const manifestHref = await page.locator('link[rel="manifest"]').getAttribute('href');
    expect(manifestHref).toBeTruthy();

    const manifestRes = await request.get(manifestHref!);
    expect(manifestRes.status()).toBe(200);
    const manifestJson = await manifestRes.json();

    expect(['standalone', 'fullscreen']).toContain(manifestJson.display);
    expect(typeof manifestJson.name).toBe('string');
    expect(manifestJson.name.length).toBeGreaterThan(3);
    expect(typeof manifestJson.short_name).toBe('string');
    expect(manifestJson.short_name.length).toBeGreaterThan(2);
    expect(Array.isArray(manifestJson.icons)).toBe(true);
    expect(manifestJson.icons.length).toBeGreaterThanOrEqual(1);

    const swRes = await request.get('/sw.js');
    expect(swRes.status()).toBe(200);
    const swBody = await swRes.text();
    expect(swBody.trim().length).toBeGreaterThan(20);
    expect(swBody).toContain('addEventListener');
  });

  test('verifies zero horizontal overflow and >=64px child CCI targets across Mobile & Tablet viewports', async ({
    browser,
  }) => {
    for (const vp of VIEWPORTS) {
      const context = await browser.newContext({
        viewport: { width: vp.width, height: vp.height },
      });
      const page = await context.newPage();

      try {
        const email = `resp.${vp.width}x${vp.height}.${Date.now()}@example.com`;

        // 1. Landing & Pairing screen overflow audit
        await page.goto('/');
        await expect(page.getByTestId('tab-parent-portal')).toBeVisible();
        await assertNoHorizontalOverflow(page, vp.label, 'Landing (Parent Tab)');

        await page.getByTestId('tab-child-pairing').click();
        await expect(page.getByTestId('input-pairing-code')).toBeVisible();
        await assertNoHorizontalOverflow(page, vp.label, 'Landing (Child Pairing Tab)');

        // 2. Parent Registration, Child Creation & Pairing Code Generation -> Parent Dashboard audit
        await page.getByTestId('tab-parent-portal').click();
        await page.getByTestId('input-display-name').fill('Deniz Anne');
        await page.getByTestId('input-email').fill(email);
        await page.getByTestId('input-password').fill('GuvenliSifre123!');
        await page.getByTestId('input-pin').fill('1234');
        await page.getByTestId('submit-parent-auth').click();

        await expect(page.getByTestId('parent-dashboard')).toBeVisible();
        await page.getByTestId('input-child-nickname').fill('Kaan');
        await page.getByTestId('create-child-btn').click();
        await page.getByTestId('generate-pairing-code-btn').click();
        await expect(page.getByTestId('generated-pairing-code')).toBeVisible();
        await assertNoHorizontalOverflow(page, vp.label, 'Parent Dashboard');

        // 3. Child Kiosk Screen -> overflow + >=64px CCI touch target audit
        await page.getByTestId('launch-kiosk-with-code-btn').click();
        await expect(page.getByTestId('child-kiosk-page')).toBeVisible();
        await assertNoHorizontalOverflow(page, vp.label, 'Child Kiosk');

        const kioskTargets = [
          'kiosk-call-contact-btn',
          'kiosk-tab-call',
          'kiosk-tab-games',
          'kiosk-theme-toggle',
          'kiosk-exit-lock-btn',
        ];
        for (const targetId of kioskTargets) {
          await assertTouchTargetAtLeast64(page, targetId, vp.label);
        }

        // 4. Adaptive Games Screen -> overflow + >=64px option card + clickable verification
        await page.getByTestId('kiosk-tab-games').click();
        await expect(page.getByTestId('adaptive-games-view')).toBeVisible();
        await assertNoHorizontalOverflow(page, vp.label, 'Adaptive Games');
        await assertTouchTargetAtLeast64(page, 'adaptive-option-correct', vp.label);

        await page.getByTestId('adaptive-option-correct').click();
        await expect(page.getByTestId('adaptive-feedback')).toBeVisible();
      } finally {
        await context.close();
      }
    }
  });
});
