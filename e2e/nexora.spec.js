import fs from 'node:fs';
import {test, expect} from '@playwright/test';
import {startE2eServer} from '../scripts/e2e-server.mjs';

const screenshotDir = 'docs/screenshots';
fs.mkdirSync(screenshotDir, {recursive: true});

let serverHandle;

test.describe.serial('Nexora E2E User & Admin Journeys', () => {
  test.beforeAll(async () => {
    serverHandle = await startE2eServer(4173);
  });

  test.afterAll(async () => {
    if (serverHandle) await serverHandle.stop();
  });

  test('attendee selects seats on visual seat map, pays via UPI gateway with GST breakdown, and receives seat-tagged QR passes', async ({page}) => {
    await page.goto('/');
    await expect(page.getByText('Discover experiences worth making time for')).toBeVisible();

    await page.getByRole('button', {name: 'Sign in', exact: true}).click();
    await page.getByLabel('Email address').fill('attendee@nexora.demo');
    await page.getByLabel('Password').fill('NexoraDemo2026!');
    await page.getByRole('button', {name: 'Sign in', exact: true}).last().click();

    await expect(page.getByText(/Welcome, Jamie/)).toBeVisible();

    await page.getByRole('button', {name: /Discover events/i}).click();
    await page.getByRole('article').filter({hasText: 'Sunset Sounds'}).first().click();

    await expect(page.getByLabel('Interactive venue seat map')).toBeVisible();
    await page.getByRole('button', {name: 'Seat B3 available'}).click();
    await page.getByRole('button', {name: 'Seat B4 available'}).click();
    await expect(page.getByText('Selected: B3, B4')).toBeVisible();
    await expect(page.getByText(/GST \(5%\)/)).toBeVisible();

    await page.screenshot({path: `${screenshotDir}/seat-map.png`});

    await page.getByRole('button', {name: /Reserve 2 seats/i}).click();

    await expect(page.getByText('NEXORA SECURE PAYMENT GATEWAY')).toBeVisible();
    await page.screenshot({path: `${screenshotDir}/payment-gateway.png`});

    await page.getByRole('button', {name: /Pay .* securely/i}).click();
    await expect(page.getByText('Payment successful!')).toBeVisible();

    await page.getByRole('button', {name: 'View pass'}).first().click();
    await expect(page.getByText('Seat B3')).toBeVisible();
    await expect(page.getByText('Seat B4')).toBeVisible();
    await page.screenshot({path: `${screenshotDir}/ticket-pass.png`});
    await page.getByRole('button', {name: 'Close'}).click();

    await page.getByRole('button', {name: /Discover events/i}).click();
    await page.getByRole('article').filter({hasText: 'Sunset Sounds'}).first().click();
    await expect(page.getByRole('button', {name: 'Seat B3 booked'})).toBeDisabled();
    await expect(page.getByRole('button', {name: 'Seat B4 booked'})).toBeDisabled();
  });

  test('admin inspects payment gateway settings and interactive OpenAPI Explorer UI', async ({page}) => {
    await page.goto('/');
    await page.getByRole('button', {name: 'Sign in', exact: true}).click();
    await page.getByLabel('Email address').fill('admin@nexora.demo');
    await page.getByLabel('Password').fill('NexoraDemo2026!');
    await page.getByRole('button', {name: 'Sign in', exact: true}).last().click();

    await expect(page.getByText(/Welcome, Nexora/)).toBeVisible();
    await page.getByRole('button', {name: /Admin overview/i}).click();
    await expect(page.getByText('Payment Gateway & GST Settings')).toBeVisible();
    await page.screenshot({path: `${screenshotDir}/admin-gateway.png`});

    await page.goto('/api/docs/ui');
    await expect(page.getByRole('heading', {name: 'Nexora API Explorer'})).toBeVisible();
    await page.screenshot({path: `${screenshotDir}/api-docs-ui.png`});
  });
});
