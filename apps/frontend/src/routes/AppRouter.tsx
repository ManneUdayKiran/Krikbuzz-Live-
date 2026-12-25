import { Suspense, lazy } from 'react';
import { Navigate, Route, Routes } from 'react-router-dom';
import { AdminRoute } from '../components/auth/AdminRoute';
import { ProtectedRoute } from '../components/auth/ProtectedRoute';
import { TableCardSkeleton } from '../components/common/LoadingSkeleton';
import { AppLayout } from '../components/layout/AppLayout';
import { MatchShell } from '../components/match/MatchShell';
import { AccountPage } from '../pages/AccountPage';
import { AdminBoundaryPage } from '../pages/AdminBoundaryPage';
import { LiveMatchPage } from '../pages/LiveMatchPage';
import { LoginPage } from '../pages/LoginPage';
import { SignupPage } from '../pages/SignupPage';

const ScorecardPage = lazy(() =>
  import('../pages/ScorecardPage').then((m) => ({ default: m.ScorecardPage })),
);
const CommentaryPage = lazy(() =>
  import('../pages/CommentaryPage').then((m) => ({ default: m.CommentaryPage })),
);
const AnalyticsPage = lazy(() =>
  import('../pages/AnalyticsPage').then((m) => ({ default: m.AnalyticsPage })),
);
const MatchInfoPage = lazy(() =>
  import('../pages/MatchInfoPage').then((m) => ({ default: m.MatchInfoPage })),
);
const PredictionsPage = lazy(() =>
  import('../pages/PredictionsPage').then((m) => ({ default: m.PredictionsPage })),
);
const LeaderboardPage = lazy(() =>
  import('../pages/LeaderboardPage').then((m) => ({ default: m.LeaderboardPage })),
);
const FanChatPage = lazy(() =>
  import('../pages/FanChatPage').then((m) => ({ default: m.FanChatPage })),
);
const AskMatchPage = lazy(() =>
  import('../pages/AskMatchPage').then((m) => ({ default: m.AskMatchPage })),
);

export function AppRouter() {
  return (
    <AppLayout>
      <Routes>
        <Route path="/" element={<MatchShell defaultMatchId="demo" />}>
          <Route index element={<LiveMatchPage />} />
        </Route>

        <Route path="/match/:matchId" element={<MatchShell />}>
          <Route index element={<LiveMatchPage />} />
          <Route
            path="scorecard"
            element={
              <Suspense fallback={<TableCardSkeleton rows={6} />}>
                <ScorecardPage />
              </Suspense>
            }
          />
          <Route
            path="commentary"
            element={
              <Suspense fallback={<TableCardSkeleton rows={6} />}>
                <CommentaryPage />
              </Suspense>
            }
          />
          <Route
            path="analytics"
            element={
              <Suspense fallback={<TableCardSkeleton rows={6} />}>
                <AnalyticsPage />
              </Suspense>
            }
          />
          <Route
            path="info"
            element={
              <Suspense fallback={<TableCardSkeleton rows={6} />}>
                <MatchInfoPage />
              </Suspense>
            }
          />
          <Route
            path="predictions"
            element={
              <Suspense fallback={<TableCardSkeleton rows={6} />}>
                <PredictionsPage />
              </Suspense>
            }
          />
          <Route
            path="leaderboard"
            element={
              <Suspense fallback={<TableCardSkeleton rows={6} />}>
                <LeaderboardPage />
              </Suspense>
            }
          />
          <Route
            path="chat"
            element={
              <Suspense fallback={<TableCardSkeleton rows={6} />}>
                <FanChatPage />
              </Suspense>
            }
          />
          <Route
            path="ask"
            element={
              <Suspense fallback={<TableCardSkeleton rows={6} />}>
                <AskMatchPage />
              </Suspense>
            }
          />
        </Route>

        <Route path="/login" element={<LoginPage />} />
        <Route path="/signup" element={<SignupPage />} />
        <Route
          path="/account"
          element={
            <ProtectedRoute>
              <AccountPage />
            </ProtectedRoute>
          }
        />
        <Route
          path="/admin"
          element={
            <AdminRoute>
              <AdminBoundaryPage />
            </AdminRoute>
          }
        />
        <Route path="*" element={<Navigate to="/" replace />} />
      </Routes>
    </AppLayout>
  );
}
