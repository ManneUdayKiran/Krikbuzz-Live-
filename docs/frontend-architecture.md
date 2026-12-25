# Frontend Architecture (Module 6)

Krikbuzz Live's frontend is a responsive, dark-themed cricket match centre built with React 18, TypeScript (strict), Material UI v6, Emotion, Zustand, TanStack React Query, React Router v7, Recharts, Framer Motion, and Lucide React.

## Folder Structure

- `apps/frontend/src/theme/` — Centralized design tokens (`tokens.ts`) and MUI dark theme (`theme.ts`).
- `apps/frontend/src/components/common/` — Reusable `SectionCard`, `EmptyState`, `ErrorState`, `LoadingState`, `LoadingSkeleton` (`ScoreboardSkeleton`, `TableCardSkeleton`, `CommentarySkeleton`), `TeamBadge`, `PlayerAvatar`, `CricketLogo`, and `BackendStatusBadge`.
- `apps/frontend/src/components/layout/` — `AppLayout` (skip link + bottom safe-area inset padding), `AppHeader` (sticky desktop navigation + WS/health/auth controls), `MobileBottomNav`, and `MatchLayout` (`23% / 52% / 25%` 3-column desktop, 2-column tablet, single-column mobile).
- `apps/frontend/src/components/scoreboard/` — `LiveScoreboard` (hero scoreboard, chase equation, live highlight banner, polite `aria-live` announcer), `LastSixBalls`, and `DeliveryBadge`.
- `apps/frontend/src/components/batting/` & `bowling/` — `CurrentBatters`, `CurrentBowler`, `BattingScorecard`, and `BowlingScorecard`.
- `apps/frontend/src/components/commentary/` — `CommentaryFeed`, `CommentaryItem`, and server/local filters.
- `apps/frontend/src/components/analytics/` — Lazy-loaded `ManhattanChart`, `WormChart`, `ScoringDistribution`, `PartnershipCard`, `FallOfWickets`, and `ExtrasBreakdown`.
- `apps/frontend/src/components/match/` — `MatchShell` (shared persistent WebSocket lifecycle across sub-routes), `MatchTabs`, `RecentOvers`, and `PlayingXI`.
- `apps/frontend/src/components/chat/` — `FanChatPanel`, `ChatHeader`, `OnlinePresence`, `ChatMessageList`, `ChatMessageItem`, `ChatComposer`, `ChatReplyPreview`, `ChatEmojiPicker`, `ChatRateLimitNotice`, and `ChatGuidelines`.
- `apps/frontend/src/components/ask/` — `AskMatchPanel`, `AskMatchHeader`, `QuestionInput`, `SuggestedQuestions`, `AssistantMessage`, `UserQuestion`, `AnswerEvidence`, `AskLoadingState`, and `AskEmptyState`.
- `apps/frontend/src/pages/` — `LiveMatchPage`, `ScorecardPage`, `CommentaryPage`, `AnalyticsPage`, `PredictionsPage`, `LeaderboardPage`, `FanChatPage`, `AskMatchPage`, `MatchInfoPage`, plus Auth/Account/Admin pages.
- `apps/frontend/src/services/`, `stores/`, `hooks/`, `utils/` — `matchApi.ts`, `chatApi.ts`, `askApi.ts`, `matchWebSocket.ts`, `matchStore.ts`, `chatStore.ts`, `useMatchSocket.ts`, `useChatController.ts`, `useAskMatch.ts`, `useMatchQueries.ts`, `deliveryPresentation.ts`, `cricketFormatters.ts`, `chartTransformers.ts`, `chatMerge.ts`, and `chatFormatters.ts`.

## State Synchronization & Performance

- **Single Shared Socket (`MatchShell`)**: `MatchShell` mounts `useMatchSocket(matchId)` at the layout route level so navigating across Live, Scorecard, Commentary, Analytics, and Info never tears down or duplicates WebSocket connections.
- **Zustand (`useMatchStore`)**: Owns real-time scoreboard state, incremental batter/bowler/partnership updates, current over deliveries, recent deliveries, and replay protection (`lastProcessedSeq`, `latestLiveSeq`).
- **TanStack Query (`useMatchQueries`)**: Fetches full authoritative scorecards, overs, backwards keyset commentary history (`/api/matches/:id/history`), Recharts analytics (`/api/matches/:id/analytics`), and Playing XI (`/api/matches/:id/info`). Cache keys include `[matchId, cycle, innings]` and invalidate automatically when cycles or innings transition.
- **Route-Based Code Splitting**: `ScorecardPage`, `CommentaryPage`, `AnalyticsPage`, `AskMatchPage`, and `MatchInfoPage` are loaded via `React.lazy` so secondary routes remain outside the initial Live Match bundle.

## Accessibility & Error Resilience

- Keyboard skip-to-content link, landmark regions (`main`, `nav`), accessible table captions, tooltipped non-color delivery badges, Recharts `"Data Table"` toggles, `prefers-reduced-motion` global CSS & Motion hooks, and a polite `aria-live="polite"` score announcer for live balls only (never firing on historical replay).
- Error states preserve working sections and allow retrying failed scorecard/analytics/socket fetches without blanking valid cached scores.
