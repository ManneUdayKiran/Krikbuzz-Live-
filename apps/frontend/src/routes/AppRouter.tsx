import { Suspense, lazy } from 'react';
import { Navigate, Outlet, Route, Routes } from 'react-router-dom';
import { AdminLayout } from '../components/admin/AdminLayout';
import { AdminRoute } from '../components/auth/AdminRoute';
import { ProtectedRoute } from '../components/auth/ProtectedRoute';
import { TableCardSkeleton } from '../components/common/LoadingSkeleton';
import { AppLayout } from '../components/layout/AppLayout';
import { MatchShell } from '../components/match/MatchShell';
import { AccountPage } from '../pages/AccountPage';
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

const AdminOverviewPage = lazy(() =>
  import('../pages/admin/AdminOverviewPage').then((m) => ({ default: m.AdminOverviewPage })),
);
const AdminMatchesPage = lazy(() =>
  import('../pages/admin/AdminMatchesPage').then((m) => ({ default: m.AdminMatchesPage })),
);
const AdminUsersPage = lazy(() =>
  import('../pages/admin/AdminUsersPage').then((m) => ({ default: m.AdminUsersPage })),
);
const AdminChatPage = lazy(() =>
  import('../pages/admin/AdminChatPage').then((m) => ({ default: m.AdminChatPage })),
);
const AdminPredictionsPage = lazy(() =>
  import('../pages/admin/AdminPredictionsPage').then((m) => ({ default: m.AdminPredictionsPage })),
);
const AdminRealtimePage = lazy(() =>
  import('../pages/admin/AdminRealtimePage').then((m) => ({ default: m.AdminRealtimePage })),
);
const AdminAIPage = lazy(() =>
  import('../pages/admin/AdminAIPage').then((m) => ({ default: m.AdminAIPage })),
);
const AdminNotificationsPage = lazy(() =>
  import('../pages/admin/AdminNotificationsPage').then((m) => ({
    default: m.AdminNotificationsPage,
  })),
);
const AdminLogsPage = lazy(() =>
  import('../pages/admin/AdminLogsPage').then((m) => ({ default: m.AdminLogsPage })),
);

function FanLayoutWrapper() {
  return (
    <AppLayout>
      <Outlet />
    </AppLayout>
  );
}

export function AppRouter() {
  return (
    <Routes>
      <Route element={<FanLayoutWrapper />}>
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
      </Route>

      <Route
        path="/admin"
        element={
          <AdminRoute>
            <AdminLayout />
          </AdminRoute>
        }
      >
        <Route
          index
          element={
            <Suspense fallback={<TableCardSkeleton rows={6} />}>
              <AdminOverviewPage />
            </Suspense>
          }
        />
        <Route
          path="matches"
          element={
            <Suspense fallback={<TableCardSkeleton rows={6} />}>
              <AdminMatchesPage />
            </Suspense>
          }
        />
        <Route
          path="users"
          element={
            <Suspense fallback={<TableCardSkeleton rows={6} />}>
              <AdminUsersPage />
            </Suspense>
          }
        />
        <Route
          path="chat"
          element={
            <Suspense fallback={<TableCardSkeleton rows={6} />}>
              <AdminChatPage />
            </Suspense>
          }
        />
        <Route
          path="predictions"
          element={
            <Suspense fallback={<TableCardSkeleton rows={6} />}>
              <AdminPredictionsPage />
            </Suspense>
          }
        />
        <Route
          path="realtime"
          element={
            <Suspense fallback={<TableCardSkeleton rows={6} />}>
              <AdminRealtimePage />
            </Suspense>
          }
        />
        <Route
          path="ai"
          element={
            <Suspense fallback={<TableCardSkeleton rows={6} />}>
              <AdminAIPage />
            </Suspense>
          }
        />
        <Route
          path="notifications"
          element={
            <Suspense fallback={<TableCardSkeleton rows={6} />}>
              <AdminNotificationsPage />
            </Suspense>
          }
        />
        <Route
          path="logs"
          element={
            <Suspense fallback={<TableCardSkeleton rows={6} />}>
              <AdminLogsPage />
            </Suspense>
          }
        />
      </Route>

      <Route path="*" element={<Navigate to="/" replace />} />
    </Routes>
  );
}
