import { cleanup, render, screen } from '@testing-library/react';
import { afterEach, describe, expect, it } from 'vitest';
import { MemoryRouter } from 'react-router-dom';
import type { BallEvent } from '@krikbuzz/shared';
import { InAppPushToast } from '../components/pwa/InAppPushToast';
import { NotificationSettings } from '../components/pwa/NotificationSettings';
import { OfflineBanner, OfflineEmptyState } from '../components/pwa/OfflineBanner';
import { urlBase64ToUint8Array } from '../pwa/notificationManager';
import { useServiceWorkerStore } from '../pwa/registerServiceWorker';
import { parseIncomingPushPayload, sanitizeSameOriginNotificationUrl } from '../sw';

function makeDummyBall(seq: number): BallEvent {
  return {
    type: 'ball',
    matchId: 'demo',
    seq,
    cycle: 1,
    innings: 1,
    over: 1,
    ball: 1,
    deliveryNumber: 1,
    displayBall: '0.1',
    batsman: 'Rohit',
    nonStriker: 'Gill',
    bowler: 'Starc',
    runs: 1,
    runsOffBat: 1,
    extras: 0,
    extraType: 'NONE',
    isLegal: true,
    isWicket: false,
    wicketType: null,
    dismissedPlayer: null,
    fielder: null,
    isFreeHit: false,
    boundaryType: null,
    matchPhase: 'POWERPLAY',
    shotType: null,
    shotDirection: null,
    score: { runs: seq, wickets: 0, overs: '0.1', legalBalls: seq, runRate: 6 },
    commentary: null,
    commentaryStatus: 'PENDING',
    timestamp: new Date().toISOString(),
  };
}

describe('Module 12 PWA Offline Components, Push Helper & Service Worker Security Tests', () => {
  afterEach(() => {
    cleanup();
  });

  it('converts base64url VAPID public keys accurately to Uint8Array', () => {
    const sample = Buffer.from([4, 1, 2, 3, 255, 254]).toString('base64url');
    const arr = urlBase64ToUint8Array(sample);
    expect(Array.from(arr)).toEqual([4, 1, 2, 3, 255, 254]);
  });

  it('sanitizes notification navigation URLs against open redirects and parses push payloads safely', () => {
    const origin = 'https://krikbuzz.live';
    expect(sanitizeSameOriginNotificationUrl('/match/demo?seq=121', origin)).toBe(
      '/match/demo?seq=121',
    );
    expect(sanitizeSameOriginNotificationUrl('https://evil.example/phish', origin)).toBe('/');
    expect(sanitizeSameOriginNotificationUrl('//evil.example/phish', origin)).toBe('/');
    expect(sanitizeSameOriginNotificationUrl('javascript:alert(1)', origin)).toBe('/');

    const validPush = parseIncomingPushPayload({
      type: 'wicket',
      title: 'WICKET! IND 145/4',
      body: 'Kohli b Starc 68',
      url: '/match/demo?seq=121',
      tag: 'wicket-demo-121',
      expiresAt: new Date(Date.now() + 60_000).toISOString(),
    });
    expect(validPush?.title).toBe('WICKET! IND 145/4');

    // Expired or unknown type rejected gracefully
    expect(
      parseIncomingPushPayload({
        type: 'wicket',
        title: 'Old wicket',
        expiresAt: new Date(Date.now() - 60_000).toISOString(),
      }),
    ).toBeNull();
    expect(parseIncomingPushPayload({ type: 'ad_spam' })).toBeNull();
    expect(makeDummyBall(1).seq).toBe(1);
  });

  it('renders OfflineBanner, OfflineEmptyState, and NotificationSettings unsupported state cleanly', () => {
    render(<OfflineBanner savedAt="2026-12-23T12:00:00.000Z" cycle={3} seq={105} />);
    expect(screen.getByText('Offline • Showing the last saved scorecard')).toBeInTheDocument();
    expect(screen.getByText(/Cycle #3/)).toBeInTheDocument();
    expect(screen.getByText(/Seq #105/)).toBeInTheDocument();

    cleanup();
    render(<OfflineEmptyState />);
    expect(
      screen.getByText("You're offline and no scorecard has been saved yet."),
    ).toBeInTheDocument();

    cleanup();
    render(<NotificationSettings matchId="demo" />);
    expect(screen.getByText('Wicket Push Alerts')).toBeInTheDocument();
    expect(screen.getByText('Unsupported')).toBeInTheDocument();

    cleanup();
    useServiceWorkerStore.getState().setState({
      latestPushNotification: {
        id: 'push-1',
        title: 'WICKET! IND 145/4',
        body: 'Kohli b Starc 68',
        url: '/match/demo?seq=121',
      },
    });
    render(
      <MemoryRouter>
        <InAppPushToast />
      </MemoryRouter>,
    );
    expect(screen.getByText('WICKET! IND 145/4')).toBeInTheDocument();
    expect(screen.getByText('Kohli b Starc 68')).toBeInTheDocument();
    useServiceWorkerStore.getState().dismissPushNotification();
  });
});
