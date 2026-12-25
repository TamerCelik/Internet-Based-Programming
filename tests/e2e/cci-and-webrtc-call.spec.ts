import { expect, test } from '@playwright/test';

test.describe('Multi-Device WebRTC Call, Smart Wait Mode & CCI (>= 64px) Accessibility', () => {
  test('verifies >=64px child touch targets, busy Smart Wait fallback, and live P2P call with Shared Canvas', async ({
    browser,
  }) => {
    const parentContext = await browser.newContext({ viewport: { width: 1280, height: 800 } });
    const childContext = await browser.newContext({ viewport: { width: 768, height: 1024 } });

    const parentPage = await parentContext.newPage();
    const childPage = await childContext.newPage();

    try {
      const parentEmail = `webrtc.anne.${Date.now()}@example.com`;

      // 1. Parent registers and creates pairing code
      await parentPage.goto('/');
      await parentPage.getByTestId('input-display-name').fill('Elif Anne');
      await parentPage.getByTestId('input-email').fill(parentEmail);
      await parentPage.getByTestId('input-password').fill('GuvenliSifre123!');
      await parentPage.getByTestId('input-pin').fill('1357');
      await parentPage.getByTestId('submit-parent-auth').click();

      await expect(parentPage.getByTestId('parent-dashboard')).toBeVisible();
      await parentPage.getByTestId('input-child-nickname').fill('Mina');
      await parentPage.getByTestId('create-child-btn').click();
      await parentPage.getByTestId('generate-pairing-code-btn').click();

      const pairingCode = (
        await parentPage.getByTestId('generated-pairing-code').innerText()
      ).trim();

      // 2. Child tablet claims the 6-digit code in its own isolated tablet browser context
      await childPage.goto('/');
      await childPage.getByTestId('tab-child-pairing').click();
      await childPage.getByTestId('input-pairing-code').fill(pairingCode);
      await childPage.getByTestId('submit-claim-code').click();

      await expect(childPage.getByTestId('child-kiosk-page')).toBeVisible();

      // 3. CCI Requirement Verification: Child touch targets must be >= 64px in width & height
      const callButton = childPage.getByTestId('kiosk-call-contact-btn').first();
      await expect(callButton).toBeVisible();
      const callBox = await callButton.boundingBox();
      expect(callBox).not.toBeNull();
      expect(callBox!.height).toBeGreaterThanOrEqual(64);
      expect(callBox!.width).toBeGreaterThanOrEqual(64);

      const gamesTabBox = await childPage.getByTestId('kiosk-tab-games').boundingBox();
      expect(gamesTabBox!.height).toBeGreaterThanOrEqual(64);

      // 4. Smart Wait Mode Test: Parent toggles Busy -> Child taps One-Tap Call -> Smart Wait opens
      await parentPage.getByTestId('toggle-parent-busy').click();
      await expect(parentPage.getByTestId('toggle-parent-busy')).toContainText('Meşgul Modu Açık');

      await callButton.click();
      await expect(childPage.getByTestId('smart-wait-mode')).toBeVisible();
      await childPage.getByTestId('smart-wait-option-star').click();
      await childPage.getByRole('button', { name: /Ana Arama Ekranına Dön/i }).click();

      // 5. Live WebRTC Video + RTCDataChannel Call Test: Parent becomes available -> accepts call
      await parentPage.getByTestId('toggle-parent-busy').click();
      await expect(parentPage.getByTestId('toggle-parent-busy')).toContainText('Aramaya Müsait');

      await childPage.getByTestId('kiosk-call-contact-btn').first().click();
      await expect(parentPage.getByTestId('incoming-call-banner')).toBeVisible();

      await parentPage.getByTestId('accept-call-btn').click();

      // Both devices enter CONNECTED state and display P2P Shared Canvas Board
      await expect(childPage.getByTestId('active-call-panel')).toBeVisible();
      await expect(childPage.getByTestId('shared-canvas-board')).toBeVisible();
      await expect(parentPage.getByTestId('shared-canvas-board')).toBeVisible();

      // Child hangs up -> Both return cleanly to idle views
      await childPage.getByTestId('end-call-btn').click();
      await expect(childPage.getByTestId('kiosk-call-contact-btn').first()).toBeVisible();
    } finally {
      await parentContext.close();
      await childContext.close();
    }
  });
});
