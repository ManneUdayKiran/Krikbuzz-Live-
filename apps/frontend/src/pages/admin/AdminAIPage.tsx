import { useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import {
  Alert,
  Box,
  Card,
  CardContent,
  Grid2,
  Paper,
  Skeleton,
  Stack,
  Tab,
  Tabs,
  Table,
  TableBody,
  TableCell,
  TableContainer,
  TableHead,
  TableRow,
  Typography,
} from '@mui/material';
import { Bot, FileText, MessageSquare, Sparkles } from 'lucide-react';
import { AdminKpiCard } from '../../components/admin/AdminKpiCard';
import { useDocumentVisible } from '../../hooks/useDocumentVisible';
import {
  fetchAdminAskMetrics,
  fetchAdminChatModeration,
  fetchAdminCommentaryMetrics,
  fetchAdminSummaryMetrics,
} from '../../services/adminApi';

export function AdminAIPage() {
  const isVisible = useDocumentVisible();
  const [tab, setTab] = useState(0);

  const commentaryQuery = useQuery({
    queryKey: ['admin', 'ai-commentary'],
    queryFn: fetchAdminCommentaryMetrics,
    refetchInterval: isVisible ? 8000 : false,
  });

  const askQuery = useQuery({
    queryKey: ['admin', 'ai-ask'],
    queryFn: fetchAdminAskMetrics,
    refetchInterval: isVisible ? 8000 : false,
  });

  const moderationQuery = useQuery({
    queryKey: ['admin', 'ai-moderation'],
    queryFn: fetchAdminChatModeration,
    refetchInterval: isVisible ? 8000 : false,
  });

  const summaryQuery = useQuery({
    queryKey: ['admin', 'ai-summary'],
    queryFn: fetchAdminSummaryMetrics,
    refetchInterval: isVisible ? 8000 : false,
  });

  return (
    <Stack spacing={3}>
      <Box>
        <Typography variant="h4" component="h1" sx={{ fontWeight: 800 }}>
          AI Services Monitoring
        </Typography>
        <Typography variant="body2" color="text.secondary" sx={{ mt: 0.25 }}>
          Read-only Groq LLM coverage, latency, grounding validation, and fallback telemetry across
          Commentary, Ask the Match, Moderation, and Summaries.
        </Typography>
      </Box>

      <Paper variant="outlined" sx={{ borderRadius: 1.5 }}>
        <Tabs
          value={tab}
          onChange={(_e, next: number) => setTab(next)}
          variant="scrollable"
          scrollButtons="auto"
        >
          <Tab icon={<Sparkles size={15} />} iconPosition="start" label="AI Commentary" />
          <Tab icon={<Bot size={15} />} iconPosition="start" label="Ask the Match" />
          <Tab icon={<MessageSquare size={15} />} iconPosition="start" label="Chat Moderation" />
          <Tab icon={<FileText size={15} />} iconPosition="start" label="Innings Summaries" />
        </Tabs>
      </Paper>

      {/* Tab 0: Commentary */}
      {tab === 0 && (
        <Stack spacing={2.5}>
          {commentaryQuery.isError && (
            <Alert severity="error">
              {commentaryQuery.error instanceof Error
                ? commentaryQuery.error.message
                : 'Failed to load commentary metrics'}
            </Alert>
          )}
          <Alert severity="info">
            Database-backed commentary metrics across all committed deliveries. Background BullMQ
            queue generation runs asynchronously inside the worker container.
          </Alert>
          <Grid2 container spacing={2}>
            <Grid2 size={{ xs: 6, md: 3 }}>
              <AdminKpiCard
                label="Total Deliveries"
                value={commentaryQuery.data?.coverage.overall.totalCommittedDeliveries ?? 0}
                subtitle={`Coverage: ${commentaryQuery.data?.coverage.overall.aiCoveragePct ?? 0}%`}
                loading={commentaryQuery.isLoading}
              />
            </Grid2>
            <Grid2 size={{ xs: 6, md: 3 }}>
              <AdminKpiCard
                label="AI Completed"
                value={commentaryQuery.data?.coverage.overall.aiCompletedCount ?? 0}
                subtitle={`Mature coverage: ${commentaryQuery.data?.coverage.overall.matureAiCoveragePct ?? 0}%`}
                accentColor="#22C55E"
                loading={commentaryQuery.isLoading}
              />
            </Grid2>
            <Grid2 size={{ xs: 6, md: 3 }}>
              <AdminKpiCard
                label="Fallback / Pending"
                value={`${commentaryQuery.data?.coverage.overall.fallbackCount ?? 0} / ${commentaryQuery.data?.coverage.overall.pendingCount ?? 0}`}
                subtitle={`${commentaryQuery.data?.coverage.overall.failedCount ?? 0} failed • Circuit: ${commentaryQuery.data?.operations.circuitState ?? 'CLOSED'}`}
                accentColor="#F59E0B"
                loading={commentaryQuery.isLoading}
              />
            </Grid2>
            <Grid2 size={{ xs: 6, md: 3 }}>
              <AdminKpiCard
                label="Token Usage (In / Out)"
                value={`${commentaryQuery.data?.operations.totalInputTokens ?? 0} / ${commentaryQuery.data?.operations.totalOutputTokens ?? 0}`}
                subtitle={`Model: ${commentaryQuery.data?.model ?? 'N/A'}`}
                accentColor="#38BDF8"
                loading={commentaryQuery.isLoading}
              />
            </Grid2>
          </Grid2>
        </Stack>
      )}

      {/* Tab 1: Ask the Match */}
      {tab === 1 && (
        <Stack spacing={2.5}>
          {askQuery.isError && (
            <Alert severity="error">
              {askQuery.error instanceof Error
                ? askQuery.error.message
                : 'Failed to load Ask metrics'}
            </Alert>
          )}
          <Alert severity="info">
            {askQuery.data?.processMetricsNote ??
              'Telemetry excludes raw user question text and tracks intent, grounding checks, and latency only.'}
          </Alert>
          <Grid2 container spacing={2}>
            <Grid2 size={{ xs: 6, md: 3 }}>
              <AdminKpiCard
                label="Questions Handled"
                value={askQuery.data?.persistedTotals.totalQuestions ?? 0}
                subtitle={`${askQuery.data?.persistedTotals.answeredCount ?? 0} answered`}
                loading={askQuery.isLoading}
              />
            </Grid2>
            <Grid2 size={{ xs: 6, md: 3 }}>
              <AdminKpiCard
                label="Refused (Unsupported)"
                value={askQuery.data?.persistedTotals.unsupportedCount ?? 0}
                subtitle={`${askQuery.data?.persistedTotals.clarificationCount ?? 0} clarifications`}
                accentColor="#F59E0B"
                loading={askQuery.isLoading}
              />
            </Grid2>
            <Grid2 size={{ xs: 6, md: 3 }}>
              <AdminKpiCard
                label="Groq vs Fallback"
                value={`${askQuery.data?.persistedTotals.groqCount ?? 0} / ${askQuery.data?.persistedTotals.fallbackCount ?? 0}`}
                subtitle={`${askQuery.data?.persistedTotals.guardrailFailedCount ?? 0} guardrail rejects`}
                accentColor="#38BDF8"
                loading={askQuery.isLoading}
              />
            </Grid2>
            <Grid2 size={{ xs: 6, md: 3 }}>
              <AdminKpiCard
                label="Avg Response Latency"
                value={`${askQuery.data?.persistedTotals.avgLatencyMs ?? 0} ms`}
                subtitle="Includes grounding check"
                accentColor="#22C55E"
                loading={askQuery.isLoading}
              />
            </Grid2>
          </Grid2>

          {(askQuery.data?.intentBreakdown.length ?? 0) > 0 && (
            <Card variant="outlined" sx={{ borderRadius: 1.5 }}>
              <CardContent>
                <Typography variant="h6" mb={1.5}>
                  Top Classified Intents
                </Typography>
                <TableContainer>
                  <Table size="small">
                    <TableHead>
                      <TableRow>
                        <TableCell>Intent</TableCell>
                        <TableCell align="right">Count</TableCell>
                      </TableRow>
                    </TableHead>
                    <TableBody>
                      {askQuery.data?.intentBreakdown.map((item) => (
                        <TableRow key={item.intent}>
                          <TableCell sx={{ fontWeight: 600 }}>{item.intent}</TableCell>
                          <TableCell align="right">{item.count}</TableCell>
                        </TableRow>
                      ))}
                    </TableBody>
                  </Table>
                </TableContainer>
              </CardContent>
            </Card>
          )}
        </Stack>
      )}

      {/* Tab 2: Chat Moderation */}
      {tab === 2 && (
        <Stack spacing={2.5}>
          {moderationQuery.isError && (
            <Alert severity="error">
              {moderationQuery.error instanceof Error
                ? moderationQuery.error.message
                : 'Failed to load moderation metrics'}
            </Alert>
          )}
          <Alert severity="info">
            {moderationQuery.data?.processMetricsNote ??
              'Aggregated chat moderation safety checks across backend instances.'}
          </Alert>
          <Grid2 container spacing={2}>
            <Grid2 size={{ xs: 6, md: 3 }}>
              <AdminKpiCard
                label="Moderation Requests"
                value={moderationQuery.data?.kpis.moderationRequests ?? 0}
                loading={moderationQuery.isLoading}
              />
            </Grid2>
            <Grid2 size={{ xs: 6, md: 3 }}>
              <AdminKpiCard
                label="Approved"
                value={moderationQuery.data?.kpis.approvedModeration ?? 0}
                accentColor="#22C55E"
                loading={moderationQuery.isLoading}
              />
            </Grid2>
            <Grid2 size={{ xs: 6, md: 3 }}>
              <AdminKpiCard
                label="Blocked (422)"
                value={moderationQuery.data?.kpis.blockedModeration ?? 0}
                accentColor="#EF4444"
                loading={moderationQuery.isLoading}
              />
            </Grid2>
            <Grid2 size={{ xs: 6, md: 3 }}>
              <AdminKpiCard
                label="Avg Latency"
                value={`${moderationQuery.data?.kpis.avgLatencyMs ?? 0} ms`}
                subtitle={`${moderationQuery.data?.kpis.moderationFailures ?? 0} provider failures`}
                accentColor="#38BDF8"
                loading={moderationQuery.isLoading}
              />
            </Grid2>
          </Grid2>

          {(moderationQuery.data?.categoryBreakdown.length ?? 0) > 0 && (
            <Card variant="outlined" sx={{ borderRadius: 1.5 }}>
              <CardContent>
                <Typography variant="h6" mb={1.5}>
                  Moderation Category Breakdown
                </Typography>
                <TableContainer>
                  <Table size="small">
                    <TableHead>
                      <TableRow>
                        <TableCell>Category</TableCell>
                        <TableCell align="right">Occurrences</TableCell>
                      </TableRow>
                    </TableHead>
                    <TableBody>
                      {moderationQuery.data?.categoryBreakdown.map((c) => (
                        <TableRow key={c.category}>
                          <TableCell sx={{ fontWeight: 600 }}>{c.category}</TableCell>
                          <TableCell align="right">{c.count}</TableCell>
                        </TableRow>
                      ))}
                    </TableBody>
                  </Table>
                </TableContainer>
              </CardContent>
            </Card>
          )}
        </Stack>
      )}

      {/* Tab 3: Innings Summaries */}
      {tab === 3 && (
        <Stack spacing={2.5}>
          {summaryQuery.isError && (
            <Alert severity="error">
              {summaryQuery.error instanceof Error
                ? summaryQuery.error.message
                : 'Failed to load innings summary metrics'}
            </Alert>
          )}
          {summaryQuery.isLoading ? (
            <Skeleton variant="rounded" height={120} />
          ) : (
            <Grid2 container spacing={2}>
              <Grid2 size={{ xs: 6, md: 3 }}>
                <AdminKpiCard
                  label="Completed Innings"
                  value={summaryQuery.data?.totalCompletedInnings ?? 0}
                />
              </Grid2>
              <Grid2 size={{ xs: 6, md: 3 }}>
                <AdminKpiCard
                  label="AI Summaries Ready"
                  value={summaryQuery.data?.completedAiSummaries ?? 0}
                  subtitle={`3-Highlight Compliance: ${Math.round((summaryQuery.data?.threeHighlightComplianceRate ?? 0) * 100)}%`}
                  accentColor="#22C55E"
                />
              </Grid2>
              <Grid2 size={{ xs: 6, md: 3 }}>
                <AdminKpiCard
                  label="Template Fallback"
                  value={summaryQuery.data?.fallbackSummaries ?? 0}
                  subtitle={`${(summaryQuery.data?.pendingSummaries ?? 0) + (summaryQuery.data?.processingSummaries ?? 0)} queued/processing`}
                  accentColor="#F59E0B"
                />
              </Grid2>
              <Grid2 size={{ xs: 6, md: 3 }}>
                <AdminKpiCard
                  label="Avg Generation Latency"
                  value={`${summaryQuery.data?.runtime.averageLatencyMs ?? 0} ms`}
                  subtitle={`AI ratio: ${Math.round((summaryQuery.data?.aiCoverageRatio ?? 0) * 100)}%`}
                  accentColor="#38BDF8"
                />
              </Grid2>
            </Grid2>
          )}
        </Stack>
      )}
    </Stack>
  );
}
