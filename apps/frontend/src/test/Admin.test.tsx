import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { MemoryRouter } from 'react-router-dom';
import { CssBaseline, ThemeProvider } from '@mui/material';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { AppRouter } from '../routes/AppRouter';
import * as adminApi from '../services/adminApi';
import * as authApi from '../services/authApi';
import * as healthService from '../services/healthService';
import * as matchApi from '../services/matchApi';
import { useAuthStore } from '../stores/authStore';
import { useChatStore } from '../stores/chatStore';
import { krikbuzzTheme } from '../theme/theme';

function renderAtPath(initialPath: string) {
  const queryClient = new QueryClient({
    defaultOptions: { queries: { retry: false } },
  });

  return render(
    <ThemeProvider theme={krikbuzzTheme}>
      <CssBaseline />
      <QueryClientProvider client={queryClient}>
        <MemoryRouter initialEntries={[initialPath]}>
          <AppRouter />
        </MemoryRouter>
      </QueryClientProvider>
    </ThemeProvider>,
  );
}

describe('Module 13 Admin Dashboard Frontend Tests', () => {
  beforeEach(() => {
    vi.spyOn(healthService, 'fetchBackendHealth').mockResolvedValue({ status: 'ok' });
    useAuthStore.setState({
      user: {
        id: 'admin-1',
        name: 'Uday Admin',
        email: 'admin@krikbuzz.live',
        role: 'admin',
      },
      token: 'jwt-admin-token',
      status: 'authenticated',
      isLoading: false,
      error: null,
      sessionNotice: null,
      sessionVersion: 1,
    });
    localStorage.clear();
  });

  afterEach(() => {
    cleanup();
    vi.restoreAllMocks();
    localStorage.clear();
  });

  it('redirects administrator login without explicit from destination to /admin', async () => {
    useAuthStore.setState({
      user: null,
      token: null,
      status: 'anonymous',
    });

    vi.spyOn(authApi, 'loginApi').mockResolvedValue({
      token: 'admin-jwt',
      user: {
        id: 'admin-1',
        name: 'Uday Admin',
        email: 'admin@krikbuzz.live',
        role: 'admin',
      },
    });
    vi.spyOn(adminApi, 'fetchAdminOverview').mockResolvedValue({
      range: '24h',
      kpis: {
        totalUsers: 5,
        activeUsers: 4,
        suspendedUsers: 1,
        activeMatches: 1,
        totalDeliveriesLogged: 120,
        totalChatMessages: 14,
        blockedMessages: 2,
        totalPredictions: 18,
        activeWebSocketConnections: 12,
        aiCommentaryCoveragePct: 98.5,
      },
      health: {
        database: { status: 'HEALTHY', detail: 'PostgreSQL reachable' },
        redis: { status: 'HEALTHY', detail: 'Redis connected' },
        websocket: { status: 'HEALTHY', activeInstances: 2, totalConnections: 12 },
        simulator: {
          status: 'HEALTHY',
          lastBallAt: null,
          lagSeconds: 2,
          heartbeatAt: null,
          note: 'Running',
        },
        worker: {
          status: 'HEALTHY',
          heartbeatAt: null,
          pendingOutboxCount: 0,
          failedOutboxCount: 0,
          note: 'Healthy',
        },
        ai: { status: 'HEALTHY', groqConfigured: true, fallbackRatePct: 1.5 },
      },
      liveMatch: null,
      analyticsSeries: [],
      recentActivity: [],
      generatedAt: new Date().toISOString(),
    });

    renderAtPath('/login');
    fireEvent.change(screen.getByLabelText(/email address/i), {
      target: { value: 'admin@krikbuzz.live' },
    });
    fireEvent.change(screen.getByLabelText(/^password/i), {
      target: { value: 'AdminSecret12345' },
    });
    fireEvent.click(screen.getByRole('button', { name: /sign in/i }));

    expect(
      await screen.findByRole('heading', { name: /admin overview/i }, { timeout: 10000 }),
    ).toBeInTheDocument();
  });

  it('triggers Simulate Next Ball on /admin/matches without pause/reset controls for demo', async () => {
    vi.spyOn(adminApi, 'fetchAdminMatches').mockResolvedValue({
      matches: [
        {
          id: 'demo',
          title: 'India vs Australia — Live Demo',
          isDemo: true,
          status: 'live',
          currentSeq: 45,
          cycleNumber: 1,
          inningsNumber: 1,
          battingTeam: { id: 't1', name: 'India', shortName: 'IND' },
          bowlingTeam: { id: 't2', name: 'Australia', shortName: 'AUS' },
          score: { runs: 72, wickets: 1, overs: '7.3', runRate: 9.6 },
          lastBallAt: new Date().toISOString(),
          simulatorLagSeconds: 1,
          totalChatMessages: 3,
          totalPredictions: 8,
        },
      ],
      simulatorHealth: {
        status: 'HEALTHY',
        lastBallAt: new Date().toISOString(),
        lagSeconds: 1,
        heartbeatAt: null,
        note: 'Continuously generating deliveries',
      },
      generatedAt: new Date().toISOString(),
    });
    vi.spyOn(matchApi, 'fetchMatchScorecard').mockRejectedValue(new Error('No card'));
    vi.spyOn(matchApi, 'fetchMatchInfo').mockRejectedValue(new Error('No info'));
    const simSpy = vi.spyOn(adminApi, 'triggerManualBallSimulation').mockResolvedValue({
      ball: { seq: 46, commentary: 'Crisp drive for one.' },
      score: { runs: 73, wickets: 1, overs: '7.4' },
    });

    renderAtPath('/admin/matches');

    await screen.findByText(/India vs Australia/i, {}, { timeout: 4500 });
    const simBtn = await screen.findByRole('button', { name: /simulate next ball/i });
    await waitFor(() => expect(simBtn).toBeEnabled());
    expect(screen.queryByRole('button', { name: /pause|stop|reset/i })).not.toBeInTheDocument();

    fireEvent.click(simBtn);
    await waitFor(() => {
      expect(simSpy).toHaveBeenCalledWith('demo');
    });
  });

  it('suspends a FAN account via confirmation dialog with audit reason on /admin/users', async () => {
    vi.spyOn(adminApi, 'fetchAdminUsers').mockResolvedValue({
      kpis: { totalUsers: 2, activeFans: 1, suspendedAccounts: 0, adminCount: 1 },
      users: [
        {
          id: 'fan-1',
          name: 'Arjun Fan',
          email: 'arjun@example.com',
          role: 'fan',
          isActive: true,
          createdAt: new Date().toISOString(),
          lastLoginAt: null,
          predictionCount: 4,
          chatMessageCount: 7,
          totalPoints: 23,
        },
      ],
      pagination: { page: 1, limit: 15, total: 1, totalPages: 1 },
    });
    const updateSpy = vi.spyOn(adminApi, 'updateAdminUserStatus').mockResolvedValue({
      user: {
        id: 'fan-1',
        name: 'Arjun Fan',
        email: 'arjun@example.com',
        role: 'fan',
        isActive: false,
        updatedAt: new Date().toISOString(),
      },
      auditLogId: 'audit-1',
    });

    renderAtPath('/admin/users');
    const suspendBtn = await screen.findByRole('button', { name: /^suspend$/i });
    fireEvent.click(suspendBtn);

    const reasonInput = await screen.findByLabelText(/suspension reason/i);
    fireEvent.change(reasonInput, { target: { value: 'Abusive chat messages' } });
    fireEvent.click(screen.getByRole('button', { name: /suspend user/i }));

    await waitFor(() => {
      expect(updateSpy).toHaveBeenCalledWith('fan-1', {
        isActive: false,
        reason: 'Abusive chat messages',
      });
    });
  });

  it('soft-hides a chat message via confirmation dialog on /admin/chat', async () => {
    vi.spyOn(adminApi, 'fetchAdminChatModeration').mockResolvedValue({
      kpis: {
        totalVisibleMessages: 10,
        hiddenMessages: 1,
        moderationRequests: 12,
        approvedModeration: 10,
        blockedModeration: 2,
        rateLimitedAttempts: 0,
        moderationFailures: 0,
        avgLatencyMs: 95,
      },
      categoryBreakdown: [],
      processMetricsNote: 'Aggregated',
    });
    vi.spyOn(adminApi, 'fetchAdminChatMessages').mockResolvedValue({
      messages: [
        {
          id: 'msg-1',
          matchId: 'demo',
          chatSeq: 9,
          text: 'Unwanted spam link',
          moderationStatus: 'APPROVED',
          moderationCategory: 'SAFE',
          isHidden: false,
          hiddenAt: null,
          hiddenReason: null,
          hiddenByAdminName: null,
          createdAt: new Date().toISOString(),
          user: {
            id: 'fan-1',
            name: 'Ravi Fan',
            email: 'ravi@example.com',
            role: 'fan',
            isActive: true,
          },
        },
      ],
      pagination: { page: 1, limit: 20, total: 1, totalPages: 1 },
    });
    const hideSpy = vi.spyOn(adminApi, 'hideAdminChatMessage').mockResolvedValue({
      message: {
        id: 'msg-1',
        matchId: 'demo',
        isHidden: true,
        hiddenAt: new Date().toISOString(),
        hiddenReason: 'Spam policy violation',
      },
      auditLogId: 'audit-hide-1',
    });

    renderAtPath('/admin/chat');
    const hideBtn = await screen.findByRole('button', { name: /^hide$/i });
    fireEvent.click(hideBtn);

    const reasonInput = await screen.findByLabelText(/moderation reason/i);
    fireEvent.change(reasonInput, { target: { value: 'Spam policy violation' } });
    fireEvent.click(screen.getByRole('button', { name: /hide message/i }));

    await waitFor(() => {
      expect(hideSpy).toHaveBeenCalledWith('msg-1', 'Spam policy violation');
    });

    // Also verify chatStore immediately strips hidden messages when WS event arrives
    useChatStore.getState().completeInitialLoad('demo', {
      messages: [
        {
          id: 'msg-1',
          matchId: 'demo',
          chatSeq: 9,
          user: { id: 'fan-1', name: 'Ravi Fan' },
          text: 'Unwanted spam link',
          replyTo: null,
          createdAt: new Date().toISOString(),
        },
      ],
      hasMore: false,
      latestChatSeq: 9,
    });
    useChatStore.getState().hideWebSocketChat('demo', 'msg-1');
    expect(useChatStore.getState().matches['demo']?.messages).toHaveLength(0);
  });

  it('renders /admin/predictions, /admin/realtime, /admin/ai, /admin/notifications, and /admin/logs with real API responses', async () => {
    vi.spyOn(adminApi, 'fetchAdminPredictionsOverview').mockResolvedValue({
      matchId: 'demo',
      kpis: {
        totalPredictions: 12,
        submittedCount: 2,
        lockedCount: 1,
        scoredCount: 8,
        voidCount: 1,
        exactHits: 3,
        adjacentHits: 2,
        totalPointsAwarded: 36,
        activePredictors: 4,
      },
      bucketDistribution: [
        { bucket: '0-5', count: 3 },
        { bucket: '6-10', count: 6 },
        { bucket: '11+', count: 3 },
      ],
      leaderboard: [],
    });
    vi.spyOn(adminApi, 'fetchAdminPredictionsList').mockResolvedValue({
      predictions: [],
      pagination: { page: 1, limit: 15, total: 0, totalPages: 1 },
    });
    vi.spyOn(adminApi, 'fetchAdminOversList').mockResolvedValue({
      matchId: 'demo',
      cycleNumber: 1,
      overs: [],
    });

    const pView = renderAtPath('/admin/predictions');
    expect(
      await screen.findByRole(
        'heading',
        { name: /predictions & leaderboard monitoring/i },
        { timeout: 10000 },
      ),
    ).toBeInTheDocument();
    pView.unmount();

    vi.spyOn(adminApi, 'fetchAdminPushMetrics').mockResolvedValue({
      totalSubscriptions: 0,
      activeSubscriptions: 0,
      expiredSubscriptions: 0,
      sentDeliveries: 0,
      failedDeliveries: 0,
      configured: false,
      enabled: false,
    });
    const nView = renderAtPath('/admin/notifications');
    const notConfiguredMatches = await screen.findAllByText(
      /not configured/i,
      {},
      { timeout: 4500 },
    );
    expect(notConfiguredMatches.length).toBeGreaterThan(0);
    nView.unmount();

    vi.spyOn(adminApi, 'fetchAdminRealtimeMetrics').mockResolvedValue({
      instanceId: 'backend-a',
      aggregationMode: 'redis-multi-instance',
      activeInstanceCount: 2,
      instances: [],
      totalActiveConnections: 52,
      activeConnectionsByMatch: { demo: 52 },
      totalSuccessfulConnections: 60,
      totalDisconnections: 8,
      abnormalDisconnections: 0,
      replayRequests: 5,
      replayedDeliveryCount: 20,
      liveDeliveryCount: 200,
      duplicateEventCount: 0,
      gapRecoveryCount: 0,
      redisReconnectCount: 0,
      slowClientClosures: 0,
      lastBroadcastDurationMs: 4,
      maxBroadcastDurationMs: 12,
      maxBufferedBytes: 512,
      lastCommittedSeqByMatch: { demo: 100 },
      lastBroadcastSeqByMatch: { demo: 100 },
      redisConnected: true,
      reconciliationRuns: 1,
      matches: { demo: { lastCommittedSeq: 100, lastBroadcastSeq: 100 } },
    });
    const rView = renderAtPath('/admin/realtime');
    expect(
      await screen.findByRole(
        'heading',
        { name: /real-time websocket & instance monitoring/i },
        { timeout: 4500 },
      ),
    ).toBeInTheDocument();
    rView.unmount();

    vi.spyOn(adminApi, 'fetchAdminCommentaryMetrics').mockResolvedValue({
      model: 'llama-3.1-8b-instant',
      enabled: true,
      providerConfigured: true,
      coverage: {
        overall: {
          totalCommittedDeliveries: 100,
          aiCompletedCount: 98,
          fallbackCount: 2,
          pendingCount: 0,
          processingCount: 0,
          failedCount: 0,
          aiCoveragePct: 98,
          overallAvailabilityPct: 100,
          matureDeliveries: 100,
          matureAiCoveragePct: 98,
        },
        demoMatch: null,
        currentCycle: null,
      },
      operations: {
        totalRequests: 100,
        enqueuedJobs: 100,
        succeededAiLines: 98,
        fallbackLines: 2,
        failedJobs: 0,
        retryAttempts: 0,
        validationFailures: 0,
        providerTimeouts: 0,
        rateLimitResponses: 0,
        recoveryCount: 0,
        circuitState: 'CLOSED',
        queueDepth: 0,
        oldestPendingAgeMs: 0,
        averageProviderLatencyMs: 210,
        p50ProviderLatencyMs: 190,
        p95ProviderLatencyMs: 340,
        p99ProviderLatencyMs: 410,
        averageDeliveryToCommentaryMs: 450,
        totalInputTokens: 5000,
        totalOutputTokens: 2000,
      },
      note: 'Healthy',
    });
    vi.spyOn(adminApi, 'fetchAdminAskMetrics').mockResolvedValue({
      persistedTotals: {
        totalQuestions: 10,
        answeredCount: 8,
        unsupportedCount: 2,
        clarificationCount: 0,
        guardrailFailedCount: 0,
        providerFailedCount: 0,
        rateLimitedCount: 0,
        groqCount: 9,
        fallbackCount: 1,
        cacheCount: 0,
        avgLatencyMs: 180,
        totalInputTokens: 1000,
        totalOutputTokens: 400,
      },
      intentBreakdown: [],
      processMetricsNote: 'Aggregated',
      inMemoryProcessStats: {},
    });
    vi.spyOn(adminApi, 'fetchAdminChatModeration').mockResolvedValue({
      kpis: {
        totalVisibleMessages: 10,
        hiddenMessages: 0,
        moderationRequests: 10,
        approvedModeration: 10,
        blockedModeration: 0,
        rateLimitedAttempts: 0,
        moderationFailures: 0,
        avgLatencyMs: 80,
      },
      categoryBreakdown: [],
      processMetricsNote: 'Aggregated',
    });
    vi.spyOn(adminApi, 'fetchAdminSummaryMetrics').mockResolvedValue({
      totalCompletedInnings: 2,
      totalSummaryRecords: 2,
      completedAiSummaries: 2,
      fallbackSummaries: 0,
      pendingSummaries: 0,
      processingSummaries: 0,
      failedSummaries: 0,
      threeHighlightComplianceRate: 1,
      aiCoverageRatio: 1,
      runtime: {
        requestedCount: 2,
        succeededAiCount: 2,
        fallbackCount: 0,
        validationFailures: 0,
        duplicateSuppressions: 0,
        recoveryRuns: 0,
        backfillCount: 0,
        averageLatencyMs: 420,
        p95LatencyMs: 500,
        totalInputTokens: 600,
        totalOutputTokens: 250,
      },
    });
    const aiView = renderAtPath('/admin/ai');
    expect(
      await screen.findByRole('heading', { name: /ai services monitoring/i }, { timeout: 4500 }),
    ).toBeInTheDocument();
    aiView.unmount();

    vi.spyOn(adminApi, 'fetchAdminAuditLogs').mockResolvedValue({
      logs: [
        {
          id: 'log-1',
          adminId: 'admin-1',
          adminName: 'Uday Admin',
          adminEmail: 'admin@krikbuzz.live',
          action: 'ADMIN_LOGIN',
          targetType: 'AUTH_SESSION',
          targetId: 'admin-1',
          reason: null,
          status: 'SUCCESS',
          metadata: null,
          createdAt: new Date().toISOString(),
        },
      ],
      pagination: { page: 1, limit: 25, total: 1, totalPages: 1 },
    });
    const lView = renderAtPath('/admin/logs');
    expect(await screen.findByText(/ADMIN_LOGIN/, {}, { timeout: 4500 })).toBeInTheDocument();
    lView.unmount();
  });
});
