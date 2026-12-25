import { expect, test } from '@playwright/test';

const SAMPLE_SNAPSHOT = {
  id: 'demo',
  title: 'India vs Australia',
  format: 'T20',
  status: 'live',
  cycle: 2,
  innings: 1,
  currentSeq: 48,
  battingTeam: { id: 'ind', name: 'India', shortName: 'IND', primaryColor: '#1D4ED8' },
  bowlingTeam: { id: 'aus', name: 'Australia', shortName: 'AUS', primaryColor: '#FACC15' },
  score: {
    runs: 72,
    wickets: 1,
    overs: '8.0',
    legalBalls: 48,
    runRate: 9.0,
    target: null,
    requiredRuns: null,
    ballsRemaining: null,
    requiredRunRate: null,
    battingTeam: 'India',
    bowlingTeam: 'Australia',
    freeHitPending: false,
    currentOverNumber: 9,
    matchPhase: 'MIDDLE',
  },
  striker: { id: 'p1', name: 'Virat Kohli', shortName: 'V Kohli' },
  nonStriker: { id: 'p2', name: 'Shubman Gill', shortName: 'S Gill' },
  bowler: { id: 'b1', name: 'Adam Zampa', shortName: 'A Zampa' },
  strikerStats: null,
  nonStrikerStats: null,
  bowlerStats: null,
  partnership: null,
  recentBalls: [],
  latestCompletedCycle: null,
};

const SAMPLE_SCORECARD = {
  matchId: 'demo',
  cycle: 2,
  currentSeq: 48,
  result: null,
  innings: [
    {
      inningsNumber: 1,
      status: 'LIVE',
      target: null,
      team: 'India',
      teamShortName: 'IND',
      runs: 72,
      wickets: 1,
      overs: '8.0',
      runRate: 9.0,
      batting: [
        {
          playerId: 'p1',
          name: 'Virat Kohli',
          shortName: 'V Kohli',
          battingPosition: 2,
          runs: 44,
          ballsFaced: 24,
          fours: 5,
          sixes: 2,
          strikeRate: 183.33,
          isDismissed: false,
          isStriker: true,
          isNonStriker: false,
          dismissalType: null,
          dismissalDescription: null,
        },
      ],
      didNotBat: [],
      bowling: [
        {
          playerId: 'b1',
          name: 'Adam Zampa',
          shortName: 'A Zampa',
          overs: '2.0',
          legalBalls: 12,
          maidens: 0,
          runsConceded: 19,
          wickets: 1,
          economy: 9.5,
          wides: 0,
          noBalls: 0,
          dotBalls: 4,
        },
      ],
      extras: { wides: 2, noBalls: 0, byes: 0, legByes: 1, total: 3 },
      partnership: null,
      fallOfWickets: [],
    },
  ],
};

test.describe('Module 12 Production PWA Manifest, Service Worker & Offline Scorecard E2E (Section 35)', () => {
  test('serves valid manifest & dimensioned PNG icons, activates sw.js, persists IndexedDB scorecard, works cold offline, and recovers cleanly online', async ({
    page,
    context,
  }) => {
    let simulateOfflineNetwork = false;
    await page.route('**/api/**', async (route) => {
      if (simulateOfflineNetwork) {
        return route.abort('internetdisconnected');
      }
      const url = route.request().url();
      if (url.endsWith('/api/health')) {
        return route.fulfill({ json: { status: 'ok' } });
      }
      if (url.includes('/api/matches/demo/scorecard')) {
        return route.fulfill({ json: SAMPLE_SCORECARD });
      }
      if (url.includes('/api/matches/demo/balls')) {
        return route.fulfill({ json: { balls: [] } });
      }
      if (url.includes('/api/matches/demo/info')) {
        return route.fulfill({
          json: {
            id: 'demo',
            title: 'India vs Australia',
            cycleNumber: 2,
            recentCycles: [{ cycleNumber: 2, status: 'LIVE', resultDescription: null }],
            teamA: { id: 'ind', name: 'India', shortName: 'IND', players: [] },
            teamB: { id: 'aus', name: 'Australia', shortName: 'AUS', players: [] },
          },
        });
      }
      if (url.includes('/api/matches/demo/summary')) {
        return route.fulfill({
          json: { matchId: 'demo', status: 'NONE_COMPLETED', message: 'None' },
        });
      }
      if (url.includes('/api/matches/demo')) {
        return route.fulfill({ json: SAMPLE_SNAPSHOT });
      }
      if (url.includes('/api/notifications/public-key')) {
        return route.fulfill({ json: { publicKey: null, enabled: false, configured: false } });
      }
      return route.fulfill({ json: {} });
    });

    // 1. Verify manifest & icon assets cleanly
    const manifestRes = await page.request.get('/manifest.webmanifest');
    expect(manifestRes.status()).toBe(200);
    const manifest = await manifestRes.json();
    expect(manifest.name).toBe('Krikbuzz Live');
    expect(manifest.short_name).toBe('Krikbuzz');
    expect(manifest.display).toBe('standalone');

    const icon192Res = await page.request.get('/icons/icon-192.png');
    expect(icon192Res.status()).toBe(200);
    const icon512Res = await page.request.get('/icons/icon-512.png');
    expect(icon512Res.status()).toBe(200);
    const swRes = await page.request.get('/sw.js');
    expect(swRes.status()).toBe(200);

    // 2. Load scorecard while online and verify service worker registration + IndexedDB persistence
    await page.goto('/match/demo/scorecard');
    await expect(page.getByText('Virat Kohli')).toBeVisible();
    await expect(page.getByText('Adam Zampa')).toBeVisible();

    const iconDims = await page.evaluate(async () => {
      const measure = (src: string) =>
        new Promise<{ w: number; h: number }>((resolve) => {
          const img = new Image();
          img.onload = () => resolve({ w: img.naturalWidth, h: img.naturalHeight });
          img.src = src;
        });
      return {
        i192: await measure('/icons/icon-192.png'),
        i512: await measure('/icons/icon-512.png'),
      };
    });
    expect(iconDims.i192).toEqual({ w: 192, h: 192 });
    expect(iconDims.i512).toEqual({ w: 512, h: 512 });

    await page.evaluate(async () => {
      if ('serviceWorker' in navigator) {
        await navigator.serviceWorker.ready;
      }
    });

    // Wait briefly for debounced IndexedDB scorecard/snapshot writes
    await page.waitForTimeout(800);

    // 3. Go offline (true network disconnect + SW serving precached shell) and reload scorecard
    simulateOfflineNetwork = true;
    await context.setOffline(true);
    await page.reload({ waitUntil: 'domcontentloaded' });

    await expect(
      page.getByText('Offline • Showing the last saved scorecard').first(),
    ).toBeVisible();
    await expect(page.getByText('Virat Kohli')).toBeVisible();
    await expect(page.getByText('Adam Zampa')).toBeVisible();

    // Ensure no JWT or secrets stored in offline storage
    const idbCheck = await page.evaluate(async () => {
      const dbs = await indexedDB.databases();
      return {
        names: dbs.map((d) => d.name),
        hasJwtLocalStorage: Boolean(window.localStorage.getItem('token')),
      };
    });
    expect(idbCheck.names).toContain('krikbuzz-live');
    expect(idbCheck.hasJwtLocalStorage).toBe(false);

    // 4. Restore online connectivity and verify automatic reload/sync
    simulateOfflineNetwork = false;
    await context.setOffline(false);
    await page.reload({ waitUntil: 'domcontentloaded' });
    await expect(page.getByText('Virat Kohli')).toBeVisible();
  });
});
