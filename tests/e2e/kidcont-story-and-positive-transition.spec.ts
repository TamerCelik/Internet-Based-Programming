import { expect, test } from '@playwright/test';

const API_URL = 'http://127.0.0.1:4000';

test.describe('KidCont Enhancements: Positive Transition, Theme Toggle, Confetti & Shared Story Book', () => {
  test('verifies positive screen transition (+5 min bonus), theme toggle, level-up confetti, and P2P story book', async ({
    browser,
    request,
  }) => {
    // 1. Seed parent, child (10 min limit), and exhaust daily screen time via API
    const email = `kidcont.e2e.${Date.now()}@example.com`;
    const regRes = await request.post(`${API_URL}/api/auth/register`, {
      data: {
        email,
        password: 'GuvenliSifre123!',
        pin: '1234',
        displayName: 'Selin Anne',
        kvkkConsent: true,
      },
    });
    expect(regRes.status()).toBe(201);
    const { token: parentToken } = await regRes.json();

    const childRes = await request.post(`${API_URL}/api/pairing/children`, {
      headers: { Authorization: `Bearer ${parentToken}` },
      data: { nickname: 'Batu', ageGroup: '6-8', dailyLimitMinutes: 10 },
    });
    expect(childRes.status()).toBe(201);
    const { child } = await childRes.json();

    // Exhaust child's 10-minute daily limit so Positive Transition triggers upon pairing
    const usageRes = await request.post(`${API_URL}/api/screentime/${child.id}/usage`, {
      headers: { Authorization: `Bearer ${parentToken}` },
      data: { minutesUsed: 10 },
    });
    expect(usageRes.status()).toBe(200);

    const codeRes = await request.post(`${API_URL}/api/pairing/generate`, {
      headers: { Authorization: `Bearer ${parentToken}` },
      data: { childId: child.id },
    });
    const { code: pairingCode } = await codeRes.json();

    const parentContext = await browser.newContext({ viewport: { width: 1280, height: 800 } });
    const childContext = await browser.newContext({ viewport: { width: 768, height: 1024 } });
    const parentPage = await parentContext.newPage();
    const childPage = await childContext.newPage();

    try {
      // 2. Child pairs with exhausted screen time -> Positive Transition card must appear automatically
      await childPage.goto('/');
      await childPage.getByTestId('tab-child-pairing').click();
      await childPage.getByTestId('input-pairing-code').fill(pairingCode);
      await childPage.getByTestId('submit-claim-code').click();

      await expect(childPage.getByTestId('positive-transition-card')).toBeVisible();

      // Child completes positive mini-task -> earns +5 min bonus and enters Kiosk cleanly
      await childPage.getByTestId('positive-task-correct').click();
      await expect(childPage.getByTestId('kiosk-remaining-time')).toContainText('5 dk');
      await expect(childPage.getByTestId('kiosk-call-contact-btn').first()).toBeVisible();

      // 3. Kiosk Day/Night Theme toggle
      await childPage.getByTestId('kiosk-theme-toggle').click();
      await expect(childPage.getByTestId('kiosk-theme-toggle')).toContainText('Gündüz');

      // 4. Adaptive Game Level-Up triggers ConfettiBurst celebration
      await childPage.getByTestId('kiosk-tab-games').click();
      await childPage.getByTestId('adaptive-option-correct').click();
      await expect(childPage.getByTestId('adaptive-feedback')).toContainText('Seri: 1/2');
      await childPage.getByTestId('adaptive-option-correct').click();
      await expect(childPage.getByTestId('confetti-burst')).toBeVisible();

      // 5. Parent logs in -> Child calls -> Shared Story Book page turn inside live call
      await parentPage.goto('/');
      await parentPage.getByTestId('switch-to-login').click();
      await parentPage.getByTestId('input-email').fill(email);
      await parentPage.getByTestId('input-password').fill('GuvenliSifre123!');
      await parentPage.getByTestId('submit-parent-auth').click();
      await expect(parentPage.getByTestId('parent-dashboard')).toBeVisible();

      await childPage.getByTestId('kiosk-tab-call').click();
      await childPage.getByTestId('kiosk-call-contact-btn').first().click();
      await expect(parentPage.getByTestId('incoming-call-banner')).toBeVisible();
      await parentPage.getByTestId('accept-call-btn').click();

      await childPage.getByTestId('coplay-tab-story').click();
      await expect(childPage.getByTestId('shared-story-book')).toBeVisible();
      await expect(childPage.getByTestId('story-page-indicator')).toHaveText('Sayfa 1 / 3');

      await childPage.getByTestId('story-next-btn').click();
      await expect(childPage.getByTestId('story-page-indicator')).toHaveText('Sayfa 2 / 3');

      await childPage.getByTestId('end-call-btn').click();
    } finally {
      await parentContext.close();
      await childContext.close();
    }
  });
});
