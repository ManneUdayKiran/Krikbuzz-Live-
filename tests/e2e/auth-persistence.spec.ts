import { expect, test } from '@playwright/test';

test.describe('Authentication Persistence Across Reload, Multi-Tab & Restart', () => {
  test('restores session via HTTP-only refresh cookie across F5 reload, hard reload, new tab, and admin route without storing tokens in browser storage', async ({
    browser,
    baseURL,
  }) => {
    const context = await browser.newContext();
    let loggedOut = false;

    await context.route('**/api/health', (route) =>
      route.fulfill({
        status: 200,
        contentType: 'application/json',
        body: JSON.stringify({ status: 'ok' }),
      }),
    );

    await context.route('**/api/notifications/**', (route) =>
      route.fulfill({
        status: 200,
        contentType: 'application/json',
        body: JSON.stringify({ configured: false, enabled: false, subscriptions: [] }),
      }),
    );

    await context.route('**/api/auth/login', async (route) => {
      loggedOut = false;
      const urlObj = new URL(baseURL ?? 'http://127.0.0.1:4173');
      await context.addCookies([
        {
          name: 'krikbuzz_rt',
          value: 'opaque_cookie_val_v1',
          domain: urlObj.hostname,
          path: '/api/auth',
          httpOnly: true,
          sameSite: 'Lax',
        },
      ]);
      await route.fulfill({
        status: 200,
        contentType: 'application/json',
        headers: {
          'cache-control': 'no-store',
        },
        body: JSON.stringify({
          token: 'short-lived-jwt-1',
          user: {
            id: 'admin-e2e-1',
            name: 'E2E Admin',
            email: 'admin@krikbuzz.live',
            role: 'admin',
          },
        }),
      });
    });

    await context.route('**/api/auth/refresh', async (route) => {
      const hasCookie = (await context.cookies(route.request().url())).some(
        (c) => c.name === 'krikbuzz_rt',
      );
      if (loggedOut || !hasCookie) {
        await route.fulfill({
          status: 401,
          contentType: 'application/json',
          body: JSON.stringify({
            error: { code: 'REFRESH_TOKEN_MISSING', message: 'Refresh session missing' },
          }),
        });
        return;
      }

      await route.fulfill({
        status: 200,
        contentType: 'application/json',
        headers: {
          'set-cookie': 'krikbuzz_rt=opaque_cookie_val_v2; Path=/api/auth; HttpOnly; SameSite=Lax',
          'cache-control': 'no-store',
        },
        body: JSON.stringify({
          token: 'short-lived-jwt-2',
          user: {
            id: 'admin-e2e-1',
            name: 'E2E Admin',
            email: 'admin@krikbuzz.live',
            role: 'admin',
          },
        }),
      });
    });

    await context.route('**/api/admin/**', async (route) => {
      const url = route.request().url();
      if (url.includes('/api/admin/users')) {
        await route.fulfill({
          status: 200,
          contentType: 'application/json',
          body: JSON.stringify({
            kpis: { totalUsers: 1, activeFans: 0, suspendedAccounts: 0, adminCount: 1 },
            users: [],
            pagination: { page: 1, limit: 15, total: 0, totalPages: 1 },
          }),
        });
        return;
      }
      await route.fulfill({
        status: 200,
        contentType: 'application/json',
        body: JSON.stringify({
          range: '24h',
          kpis: {
            totalUsers: 1,
            activeUsers: 1,
            suspendedUsers: 0,
            activeMatches: 1,
            totalDeliveriesLogged: 0,
            totalChatMessages: 0,
            blockedMessages: 0,
            totalPredictions: 0,
            activeWebSocketConnections: 0,
            aiCommentaryCoveragePct: 100,
          },
          health: {
            database: { status: 'HEALTHY', detail: 'ok' },
            redis: { status: 'HEALTHY', detail: 'ok' },
            websocket: { status: 'HEALTHY', activeInstances: 1, totalConnections: 0 },
            simulator: {
              status: 'HEALTHY',
              lastBallAt: null,
              lagSeconds: 1,
              heartbeatAt: null,
              note: 'ok',
            },
            worker: {
              status: 'HEALTHY',
              heartbeatAt: null,
              pendingOutboxCount: 0,
              failedOutboxCount: 0,
              note: 'ok',
            },
            ai: { status: 'HEALTHY', groqConfigured: true, fallbackRatePct: 0 },
          },
          liveMatch: null,
          analyticsSeries: [],
          recentActivity: [],
          generatedAt: new Date().toISOString(),
        }),
      });
    });

    await context.route('**/api/auth/logout', async (route) => {
      loggedOut = true;
      await context.clearCookies();
      await route.fulfill({
        status: 200,
        contentType: 'application/json',
        body: JSON.stringify({ message: 'Logged out successfully' }),
      });
    });

    const page1 = await context.newPage();
    await page1.goto('/login');
    await page1.getByLabel(/email address/i).fill('admin@krikbuzz.live');
    await page1.getByLabel(/^password/i).fill('AdminPassword12345!');
    await page1.getByRole('button', { name: /sign in/i }).click();

    await expect(page1).toHaveURL(/\/admin$/);
    await page1.goto('/admin/users');
    await expect(page1.getByRole('heading', { name: /user management/i })).toBeVisible();

    // Reload browser directly on /admin/users — stays logged in on /admin/users
    await page1.reload();
    await expect(page1).toHaveURL(/\/admin\/users$/);
    await expect(page1.getByRole('heading', { name: /user management/i })).toBeVisible();

    // Open second tab cleanly — inherits HTTP-only cookie & restores session
    const page2 = await context.newPage();
    await page2.goto('/admin/users');
    await expect(page2.getByRole('heading', { name: /user management/i })).toBeVisible();

    // Confirm ZERO JWTs or refresh tokens leaked into localStorage/sessionStorage/document.cookie
    const storageCheck = await page1.evaluate(() => ({
      lsLen: localStorage.length,
      ssLen: sessionStorage.length,
      docCookie: document.cookie,
    }));
    expect(storageCheck.lsLen).toBe(0);
    expect(storageCheck.ssLen).toBe(0);
    expect(storageCheck.docCookie).not.toContain('short-lived-jwt');
    expect(storageCheck.docCookie).not.toContain('opaque_cookie_val');

    // Explicit logout on page1 revokes cookie & logs out page2 via BroadcastChannel
    await page1.locator('#user-menu-button').click();
    await page1.getByRole('menuitem', { name: /logout/i }).click();
    await expect(page2).toHaveURL(/\/login/);

    await context.close();
  });
});
