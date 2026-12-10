import { expect, test } from '@playwright/test';

test.describe('Full Parent -> Child Pairing -> Adaptive Game -> PIN Guard -> Analytics Flow', () => {
  test('completes end-to-end onboarding, 2-up 1-down level progression, PIN lock exit, and analytics verification', async ({
    page,
  }) => {
    const uniqueEmail = `ebeveyn.e2e.${Date.now()}@example.com`;

    await page.goto('/');

    // 1. Parent Registration with KVKK Consent
    await page.getByTestId('input-display-name').fill('Zeynep Anne');
    await page.getByTestId('input-email').fill(uniqueEmail);
    await page.getByTestId('input-password').fill('GuvenliSifre123!');
    await page.getByTestId('input-pin').fill('2580');
    await expect(page.getByTestId('checkbox-kvkk')).toBeChecked();
    await page.getByTestId('submit-parent-auth').click();

    await expect(page.getByTestId('parent-dashboard')).toBeVisible();

    // 2. Create Child Profile & Generate 6-Digit Pairing Code
    await page.getByTestId('input-child-nickname').fill('Atlas');
    await page.getByTestId('create-child-btn').click();

    await page.getByTestId('generate-pairing-code-btn').click();
    const codeText = await page.getByTestId('generated-pairing-code').innerText();
    expect(codeText.trim()).toMatch(/^\d{6}$/);

    // 3. Pair & Enter Child One-Tap Kiosk Mode
    await page.getByTestId('launch-kiosk-with-code-btn').click();
    await expect(page.getByTestId('child-kiosk-page')).toBeVisible();
    await expect(page.getByTestId('kiosk-call-contact-btn')).toContainText('Zeynep Anne');

    // 4. Switch to Adaptive Games & Win 2 Consecutive Tasks (Level 1 -> Level 2)
    await page.getByTestId('kiosk-tab-games').click();
    await expect(page.getByTestId('adaptive-games-view')).toBeVisible();
    await expect(page.getByTestId('adaptive-current-level')).toContainText('1 / 5');

    await page.getByTestId('adaptive-option-correct').click();
    await expect(page.getByTestId('adaptive-feedback')).toContainText('Seri: 1/2');

    await page.getByTestId('adaptive-option-correct').click();
    await expect(page.getByTestId('adaptive-current-level')).toContainText('2 / 5');

    // 5. Verify 4-Digit Parent PIN Kiosk Exit Lock (Wrong PIN blocked -> Valid PIN unlocks)
    await page.getByTestId('kiosk-exit-lock-btn').click();
    await expect(page.getByTestId('kiosk-pin-modal')).toBeVisible();

    await page.getByTestId('kiosk-pin-input').fill('0000');
    await page.getByTestId('kiosk-pin-submit').click();
    await expect(page.getByTestId('kiosk-pin-modal')).toContainText('Hatalı PIN');

    await page.getByTestId('kiosk-pin-input').fill('2580');
    await page.getByTestId('kiosk-pin-submit').click();

    // 6. Parent Dashboard Analytics reflects the 2 completed adaptive game sessions & 100% accuracy
    await expect(page.getByTestId('parent-dashboard')).toBeVisible();
    await expect(page.getByTestId('analytics-total-tasks')).toHaveText('2');
    await expect(page.getByTestId('analytics-accuracy')).toHaveText('%100');
  });
});
