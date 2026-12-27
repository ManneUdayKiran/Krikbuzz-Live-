import { useEffect, useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import {
  Alert,
  Box,
  Button,
  Grid2,
  InputAdornment,
  MenuItem,
  Pagination,
  Paper,
  Skeleton,
  Stack,
  Table,
  TableBody,
  TableCell,
  TableContainer,
  TableHead,
  TableRow,
  TextField,
  Typography,
} from '@mui/material';
import type { AdminChatMessageItem } from '@krikbuzz/shared';
import { EyeOff, MessageSquare, Search, ShieldAlert, ShieldOff } from 'lucide-react';
import { AdminConfirmDialog } from '../../components/admin/AdminConfirmDialog';
import { AdminKpiCard } from '../../components/admin/AdminKpiCard';
import { AdminStatusChip } from '../../components/admin/AdminStatusChip';
import { useAdminToast } from '../../components/admin/adminToastStore';
import { useAuth } from '../../hooks/useAuth';
import { useDocumentVisible } from '../../hooks/useDocumentVisible';
import {
  fetchAdminChatMessages,
  fetchAdminChatModeration,
  hideAdminChatMessage,
  updateAdminUserStatus,
} from '../../services/adminApi';

export function AdminChatPage() {
  const { user: currentAdmin } = useAuth();
  const { showToast } = useAdminToast();
  const queryClient = useQueryClient();
  const isVisible = useDocumentVisible();

  const [page, setPage] = useState(1);
  const [visibility, setVisibility] = useState<'all' | 'visible' | 'hidden'>('all');
  const [matchIdFilter, setMatchIdFilter] = useState('');
  const [searchInput, setSearchInput] = useState('');
  const [debouncedSearch, setDebouncedSearch] = useState('');

  const [hideTarget, setHideTarget] = useState<AdminChatMessageItem | null>(null);
  const [suspendTarget, setSuspendTarget] = useState<AdminChatMessageItem['user'] | null>(null);
  const [modalError, setModalError] = useState<string | null>(null);

  useEffect(() => {
    const timer = setTimeout(() => {
      setDebouncedSearch(searchInput.trim());
      setPage(1);
    }, 300);
    return () => clearTimeout(timer);
  }, [searchInput]);

  const moderationQuery = useQuery({
    queryKey: ['admin', 'chat-moderation'],
    queryFn: fetchAdminChatModeration,
    refetchInterval: isVisible ? 8000 : false,
  });

  const messagesQuery = useQuery({
    queryKey: ['admin', 'chat-messages', { page, visibility, matchIdFilter, debouncedSearch }],
    queryFn: () =>
      fetchAdminChatMessages({
        page,
        limit: 20,
        visibility,
        ...(matchIdFilter.trim() ? { matchId: matchIdFilter.trim() } : {}),
        ...(debouncedSearch ? { search: debouncedSearch } : {}),
      }),
    refetchInterval: isVisible ? 6000 : false,
    placeholderData: (prev) => prev,
  });

  const hideMutation = useMutation({
    mutationFn: (vars: { messageId: string; reason: string }) =>
      hideAdminChatMessage(vars.messageId, vars.reason),
    onSuccess: () => {
      setModalError(null);
      setHideTarget(null);
      showToast('Chat message hidden and removed from public feeds.', 'success');
      void queryClient.invalidateQueries({ queryKey: ['admin', 'chat-messages'] });
      void queryClient.invalidateQueries({ queryKey: ['admin', 'chat-moderation'] });
      void queryClient.invalidateQueries({ queryKey: ['admin', 'overview'] });
    },
    onError: (err) => {
      const msg = err instanceof Error ? err.message : 'Unable to hide chat message';
      setModalError(msg);
      showToast(msg, 'error');
    },
  });

  const suspendMutation = useMutation({
    mutationFn: (vars: { userId: string; reason: string }) =>
      updateAdminUserStatus(vars.userId, { isActive: false, reason: vars.reason }),
    onSuccess: () => {
      setModalError(null);
      setSuspendTarget(null);
      showToast('User account suspended.', 'success');
      void queryClient.invalidateQueries({ queryKey: ['admin', 'chat-messages'] });
      void queryClient.invalidateQueries({ queryKey: ['admin', 'users'] });
    },
    onError: (err) => {
      const msg = err instanceof Error ? err.message : 'Unable to suspend user';
      setModalError(msg);
      showToast(msg, 'error');
    },
  });

  const modKpis = moderationQuery.data?.kpis;
  const messages = messagesQuery.data?.messages ?? [];
  const pagination = messagesQuery.data?.pagination;

  return (
    <Stack spacing={3}>
      <Box>
        <Typography variant="h4" component="h1" sx={{ fontWeight: 800 }}>
          Chat Moderation
        </Typography>
        <Typography variant="body2" color="text.secondary" sx={{ mt: 0.25 }}>
          Monitor live fan messages, soft-hide policy violations across connected WebSocket rooms,
          and inspect moderation telemetry.
        </Typography>
      </Box>

      {/* Moderation KPIs */}
      <Grid2 container spacing={2}>
        <Grid2 size={{ xs: 6, md: 3 }}>
          <AdminKpiCard
            label="Visible Messages"
            value={modKpis?.totalVisibleMessages ?? 0}
            subtitle={`${modKpis?.hiddenMessages ?? 0} hidden by admin`}
            icon={<MessageSquare size={16} />}
            loading={moderationQuery.isLoading}
          />
        </Grid2>
        <Grid2 size={{ xs: 6, md: 3 }}>
          <AdminKpiCard
            label="AI Approved"
            value={modKpis?.approvedModeration ?? 0}
            subtitle={`${modKpis?.moderationRequests ?? 0} logged attempts`}
            accentColor="#22C55E"
            loading={moderationQuery.isLoading}
          />
        </Grid2>
        <Grid2 size={{ xs: 6, md: 3 }}>
          <AdminKpiCard
            label="AI Blocked (422)"
            value={modKpis?.blockedModeration ?? 0}
            subtitle={`${modKpis?.rateLimitedAttempts ?? 0} rate-limited (429)`}
            icon={<ShieldAlert size={16} />}
            accentColor="#F59E0B"
            loading={moderationQuery.isLoading}
          />
        </Grid2>
        <Grid2 size={{ xs: 6, md: 3 }}>
          <AdminKpiCard
            label="Avg Moderation Latency"
            value={`${modKpis?.avgLatencyMs ?? 0} ms`}
            subtitle={`${modKpis?.moderationFailures ?? 0} provider errors`}
            accentColor="#38BDF8"
            loading={moderationQuery.isLoading}
          />
        </Grid2>
      </Grid2>

      {/* Filter Bar */}
      <Paper variant="outlined" sx={{ p: 2, borderRadius: 1.5 }}>
        <Stack direction={{ xs: 'column', md: 'row' }} spacing={1.5}>
          <TextField
            size="small"
            placeholder="Search message text or fan name..."
            value={searchInput}
            onChange={(e) => setSearchInput(e.target.value)}
            sx={{ flexGrow: 1 }}
            slotProps={{
              input: {
                startAdornment: (
                  <InputAdornment position="start">
                    <Search size={16} />
                  </InputAdornment>
                ),
              },
            }}
          />
          <TextField
            size="small"
            label="Match ID"
            placeholder="All matches"
            value={matchIdFilter}
            onChange={(e) => {
              setMatchIdFilter(e.target.value);
              setPage(1);
            }}
            sx={{ width: { xs: '100%', md: 150 } }}
          />
          <TextField
            select
            size="small"
            label="Visibility"
            value={visibility}
            onChange={(e) => {
              setVisibility(e.target.value as typeof visibility);
              setPage(1);
            }}
            sx={{ minWidth: 150 }}
          >
            <MenuItem value="all">All messages</MenuItem>
            <MenuItem value="visible">Visible only</MenuItem>
            <MenuItem value="hidden">Hidden only</MenuItem>
          </TextField>
        </Stack>
      </Paper>

      {messagesQuery.isError && (
        <Alert severity="error">
          {messagesQuery.error instanceof Error
            ? messagesQuery.error.message
            : 'Unable to load chat messages.'}
        </Alert>
      )}

      {/* Messages Table */}
      <TableContainer component={Paper} variant="outlined" sx={{ borderRadius: 1.5 }}>
        <Table size="small">
          <TableHead>
            <TableRow>
              <TableCell>Match / Seq</TableCell>
              <TableCell>Author</TableCell>
              <TableCell>Message</TableCell>
              <TableCell>Status</TableCell>
              <TableCell>Posted</TableCell>
              <TableCell align="right">Actions</TableCell>
            </TableRow>
          </TableHead>
          <TableBody>
            {messagesQuery.isLoading ? (
              Array.from({ length: 5 }).map((_, i) => (
                <TableRow key={i}>
                  <TableCell colSpan={6}>
                    <Skeleton height={34} />
                  </TableCell>
                </TableRow>
              ))
            ) : messages.length === 0 ? (
              <TableRow>
                <TableCell colSpan={6} align="center" sx={{ py: 5 }}>
                  <Typography variant="body2" color="text.secondary">
                    No chat messages match the selected filters.
                  </Typography>
                </TableCell>
              </TableRow>
            ) : (
              messages.map((m) => (
                <TableRow key={m.id} hover>
                  <TableCell>
                    <Typography variant="caption" fontWeight={700}>
                      {m.matchId}
                    </Typography>
                    <Typography variant="caption" color="text.secondary" sx={{ display: 'block' }}>
                      #{m.chatSeq}
                    </Typography>
                  </TableCell>
                  <TableCell>
                    <Stack direction="row" spacing={0.75} alignItems="center">
                      <Box>
                        <Typography variant="subtitle2" fontWeight={700}>
                          {m.user.name}
                        </Typography>
                        <Typography variant="caption" color="text.secondary">
                          {m.user.email}
                        </Typography>
                      </Box>
                      {!m.user.isActive && <AdminStatusChip status="SUSPENDED" />}
                    </Stack>
                  </TableCell>
                  <TableCell sx={{ maxWidth: 360 }}>
                    <Typography
                      variant="body2"
                      sx={{
                        textDecoration: m.isHidden ? 'line-through' : 'none',
                        color: m.isHidden ? 'text.disabled' : 'text.primary',
                      }}
                    >
                      {m.text}
                    </Typography>
                    {m.hiddenReason && (
                      <Typography variant="caption" color="error.main" sx={{ display: 'block' }}>
                        Hidden reason: {m.hiddenReason}
                      </Typography>
                    )}
                  </TableCell>
                  <TableCell>
                    <AdminStatusChip status={m.isHidden ? 'HIDDEN' : m.moderationStatus} />
                  </TableCell>
                  <TableCell>
                    <Typography variant="caption" color="text.secondary">
                      {new Date(m.createdAt).toLocaleString()}
                    </Typography>
                  </TableCell>
                  <TableCell align="right">
                    <Stack direction="row" spacing={0.75} justifyContent="flex-end">
                      {!m.isHidden && (
                        <Button
                          size="small"
                          color="warning"
                          variant="outlined"
                          startIcon={<EyeOff size={14} />}
                          onClick={() => {
                            setModalError(null);
                            setHideTarget(m);
                          }}
                        >
                          Hide
                        </Button>
                      )}
                      {m.user.isActive &&
                        m.user.role !== 'admin' &&
                        m.user.id !== currentAdmin?.id && (
                          <Button
                            size="small"
                            color="error"
                            variant="outlined"
                            startIcon={<ShieldOff size={14} />}
                            onClick={() => {
                              setModalError(null);
                              setSuspendTarget(m.user);
                            }}
                          >
                            Suspend User
                          </Button>
                        )}
                    </Stack>
                  </TableCell>
                </TableRow>
              ))
            )}
          </TableBody>
        </Table>
      </TableContainer>

      {pagination && pagination.totalPages > 1 && (
        <Stack direction="row" justifyContent="space-between" alignItems="center">
          <Typography variant="caption" color="text.secondary">
            Page {pagination.page} of {pagination.totalPages} ({pagination.total} messages)
          </Typography>
          <Pagination
            count={pagination.totalPages}
            page={page}
            onChange={(_e, next) => setPage(next)}
            color="primary"
            size="small"
          />
        </Stack>
      )}

      <AdminConfirmDialog
        open={Boolean(hideTarget)}
        title="Hide chat message?"
        description={`This soft-hides the message from ${hideTarget?.user.name} across fan chat history and active WebSocket rooms.`}
        confirmLabel="Hide Message"
        confirmColor="warning"
        requireReason
        reasonLabel="Moderation reason"
        loading={hideMutation.isPending}
        error={modalError}
        onCancel={() => {
          setModalError(null);
          setHideTarget(null);
        }}
        onConfirm={(reason) => {
          if (!hideTarget) return;
          hideMutation.mutate({ messageId: hideTarget.id, reason });
        }}
      />

      <AdminConfirmDialog
        open={Boolean(suspendTarget)}
        title="Suspend fan account?"
        description={`Suspending ${suspendTarget?.name} blocks all future chat messages, predictions, and tokens.`}
        confirmLabel="Suspend User"
        confirmColor="error"
        requireReason
        reasonLabel="Suspension reason"
        loading={suspendMutation.isPending}
        error={modalError}
        onCancel={() => {
          setModalError(null);
          setSuspendTarget(null);
        }}
        onConfirm={(reason) => {
          if (!suspendTarget) return;
          suspendMutation.mutate({ userId: suspendTarget.id, reason });
        }}
      />
    </Stack>
  );
}
