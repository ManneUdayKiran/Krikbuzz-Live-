import { useEffect, useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import {
  Alert,
  Box,
  Button,
  Card,
  CardContent,
  Drawer,
  Grid2,
  IconButton,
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
  Tooltip,
  Typography,
} from '@mui/material';
import type { AdminUserSummary } from '@krikbuzz/shared';
import { Eye, Search, Shield, ShieldCheck, ShieldOff, UserCheck, Users, X } from 'lucide-react';
import { AdminConfirmDialog } from '../../components/admin/AdminConfirmDialog';
import { AdminKpiCard } from '../../components/admin/AdminKpiCard';
import { AdminStatusChip } from '../../components/admin/AdminStatusChip';
import { useAdminToast } from '../../components/admin/adminToastStore';
import { useAuth } from '../../hooks/useAuth';
import {
  fetchAdminUserDetail,
  fetchAdminUsers,
  updateAdminUserStatus,
} from '../../services/adminApi';

export function AdminUsersPage() {
  const { user: currentAdmin } = useAuth();
  const { showToast } = useAdminToast();
  const queryClient = useQueryClient();

  const [page, setPage] = useState(1);
  const [searchInput, setSearchInput] = useState('');
  const [debouncedSearch, setDebouncedSearch] = useState('');
  const [roleFilter, setRoleFilter] = useState<'all' | 'fan' | 'admin'>('all');
  const [statusFilter, setStatusFilter] = useState<'all' | 'active' | 'suspended'>('all');
  const [sortBy, setSortBy] = useState<
    'createdAt' | 'lastLoginAt' | 'name' | 'predictions' | 'chats'
  >('createdAt');
  const [sortDir, setSortDir] = useState<'asc' | 'desc'>('desc');

  const [selectedUserId, setSelectedUserId] = useState<string | null>(null);
  const [confirmTarget, setConfirmTarget] = useState<AdminUserSummary | null>(null);
  const [actionError, setActionError] = useState<string | null>(null);

  useEffect(() => {
    const timer = setTimeout(() => {
      setDebouncedSearch(searchInput.trim());
      setPage(1);
    }, 300);
    return () => clearTimeout(timer);
  }, [searchInput]);

  const usersQuery = useQuery({
    queryKey: [
      'admin',
      'users',
      { page, debouncedSearch, roleFilter, statusFilter, sortBy, sortDir },
    ],
    queryFn: () =>
      fetchAdminUsers({
        page,
        limit: 15,
        ...(debouncedSearch ? { search: debouncedSearch } : {}),
        role: roleFilter,
        status: statusFilter,
        sortBy,
        sortDir,
      }),
    placeholderData: (prev) => prev,
  });

  const detailQuery = useQuery({
    queryKey: ['admin', 'user-detail', selectedUserId],
    queryFn: () => fetchAdminUserDetail(selectedUserId!),
    enabled: Boolean(selectedUserId),
  });

  const statusMutation = useMutation({
    mutationFn: (vars: { userId: string; isActive: boolean; reason?: string }) =>
      updateAdminUserStatus(vars.userId, { isActive: vars.isActive, reason: vars.reason }),
    onSuccess: (res) => {
      setActionError(null);
      setConfirmTarget(null);
      showToast(
        res.user.isActive
          ? `${res.user.name} has been reactivated.`
          : `${res.user.name} has been suspended.`,
        'success',
      );
      void queryClient.invalidateQueries({ queryKey: ['admin', 'users'] });
      void queryClient.invalidateQueries({ queryKey: ['admin', 'user-detail', res.user.id] });
      void queryClient.invalidateQueries({ queryKey: ['admin', 'overview'] });
    },
    onError: (err) => {
      const msg = err instanceof Error ? err.message : 'Unable to update account status';
      setActionError(msg);
      showToast(msg, 'error');
    },
  });

  const kpis = usersQuery.data?.kpis;
  const users = usersQuery.data?.users ?? [];
  const pagination = usersQuery.data?.pagination;

  const canSuspendTarget = (target: AdminUserSummary) =>
    target.role !== 'admin' && target.id !== currentAdmin?.id;

  return (
    <Stack spacing={3}>
      <Box>
        <Typography variant="h4" component="h1" sx={{ fontWeight: 800 }}>
          User Management
        </Typography>
        <Typography variant="body2" color="text.secondary" sx={{ mt: 0.25 }}>
          Inspect registered fans and administrators, view participation history, and enforce
          account access.
        </Typography>
      </Box>

      {/* KPIs */}
      <Grid2 container spacing={2}>
        <Grid2 size={{ xs: 6, md: 3 }}>
          <AdminKpiCard
            label="Total Accounts"
            value={kpis?.totalUsers ?? 0}
            icon={<Users size={16} />}
            loading={usersQuery.isLoading}
          />
        </Grid2>
        <Grid2 size={{ xs: 6, md: 3 }}>
          <AdminKpiCard
            label="Active Fans"
            value={kpis?.activeFans ?? 0}
            icon={<UserCheck size={16} />}
            accentColor="#22C55E"
            loading={usersQuery.isLoading}
          />
        </Grid2>
        <Grid2 size={{ xs: 6, md: 3 }}>
          <AdminKpiCard
            label="Suspended"
            value={kpis?.suspendedAccounts ?? 0}
            icon={<ShieldOff size={16} />}
            accentColor="#EF4444"
            loading={usersQuery.isLoading}
          />
        </Grid2>
        <Grid2 size={{ xs: 6, md: 3 }}>
          <AdminKpiCard
            label="Administrators"
            value={kpis?.adminCount ?? 0}
            icon={<Shield size={16} />}
            accentColor="#F59E0B"
            loading={usersQuery.isLoading}
          />
        </Grid2>
      </Grid2>

      {/* Filters */}
      <Paper variant="outlined" sx={{ p: 2, borderRadius: 1.5 }}>
        <Stack direction={{ xs: 'column', md: 'row' }} spacing={1.5}>
          <TextField
            size="small"
            placeholder="Search by name or email..."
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
            select
            size="small"
            label="Role"
            value={roleFilter}
            onChange={(e) => {
              setRoleFilter(e.target.value as 'all' | 'fan' | 'admin');
              setPage(1);
            }}
            sx={{ minWidth: 130 }}
          >
            <MenuItem value="all">All roles</MenuItem>
            <MenuItem value="fan">Fan</MenuItem>
            <MenuItem value="admin">Admin</MenuItem>
          </TextField>
          <TextField
            select
            size="small"
            label="Status"
            value={statusFilter}
            onChange={(e) => {
              setStatusFilter(e.target.value as 'all' | 'active' | 'suspended');
              setPage(1);
            }}
            sx={{ minWidth: 145 }}
          >
            <MenuItem value="all">All statuses</MenuItem>
            <MenuItem value="active">Active</MenuItem>
            <MenuItem value="suspended">Suspended</MenuItem>
          </TextField>
          <TextField
            select
            size="small"
            label="Sort"
            value={`${sortBy}:${sortDir}`}
            onChange={(e) => {
              const [field, dir] = e.target.value.split(':');
              setSortBy(field as typeof sortBy);
              setSortDir(dir as 'asc' | 'desc');
              setPage(1);
            }}
            sx={{ minWidth: 185 }}
          >
            <MenuItem value="createdAt:desc">Newest joined</MenuItem>
            <MenuItem value="lastLoginAt:desc">Recent login</MenuItem>
            <MenuItem value="predictions:desc">Most predictions</MenuItem>
            <MenuItem value="chats:desc">Most chat messages</MenuItem>
            <MenuItem value="name:asc">Name (A-Z)</MenuItem>
          </TextField>
        </Stack>
      </Paper>

      {usersQuery.isError && (
        <Alert severity="error">
          {usersQuery.error instanceof Error ? usersQuery.error.message : 'Failed to load users.'}
        </Alert>
      )}

      {/* Users Table */}
      <TableContainer component={Paper} variant="outlined" sx={{ borderRadius: 1.5 }}>
        <Table size="small">
          <TableHead>
            <TableRow>
              <TableCell>User</TableCell>
              <TableCell>Role</TableCell>
              <TableCell>Status</TableCell>
              <TableCell align="right">Predictions</TableCell>
              <TableCell align="right">Points</TableCell>
              <TableCell align="right">Chats</TableCell>
              <TableCell>Joined</TableCell>
              <TableCell align="right">Actions</TableCell>
            </TableRow>
          </TableHead>
          <TableBody>
            {usersQuery.isLoading ? (
              Array.from({ length: 5 }).map((_, i) => (
                <TableRow key={i}>
                  <TableCell colSpan={8}>
                    <Skeleton height={34} />
                  </TableCell>
                </TableRow>
              ))
            ) : users.length === 0 ? (
              <TableRow>
                <TableCell colSpan={8} align="center" sx={{ py: 5 }}>
                  <Typography variant="body2" color="text.secondary">
                    No user accounts matched your current search and filters.
                  </Typography>
                </TableCell>
              </TableRow>
            ) : (
              users.map((u) => (
                <TableRow key={u.id} hover>
                  <TableCell>
                    <Typography variant="subtitle2" fontWeight={700}>
                      {u.name}
                    </Typography>
                    <Typography variant="caption" color="text.secondary">
                      {u.email}
                    </Typography>
                  </TableCell>
                  <TableCell>
                    <AdminStatusChip status={u.role.toUpperCase()} />
                  </TableCell>
                  <TableCell>
                    <AdminStatusChip status={u.isActive ? 'ACTIVE' : 'SUSPENDED'} />
                  </TableCell>
                  <TableCell align="right">{u.predictionCount}</TableCell>
                  <TableCell align="right" sx={{ fontWeight: 700 }}>
                    {u.totalPoints}
                  </TableCell>
                  <TableCell align="right">{u.chatMessageCount}</TableCell>
                  <TableCell>
                    <Typography variant="caption" color="text.secondary">
                      {new Date(u.createdAt).toLocaleDateString()}
                    </Typography>
                  </TableCell>
                  <TableCell align="right">
                    <Stack direction="row" spacing={0.5} justifyContent="flex-end">
                      <Tooltip title="Inspect details">
                        <IconButton
                          size="small"
                          onClick={() => setSelectedUserId(u.id)}
                          aria-label={`Inspect ${u.name}`}
                        >
                          <Eye size={16} />
                        </IconButton>
                      </Tooltip>
                      {u.isActive ? (
                        <Button
                          size="small"
                          color="error"
                          variant="outlined"
                          disabled={!canSuspendTarget(u)}
                          onClick={() => {
                            setActionError(null);
                            setConfirmTarget(u);
                          }}
                          startIcon={<ShieldOff size={14} />}
                        >
                          Suspend
                        </Button>
                      ) : (
                        <Button
                          size="small"
                          color="success"
                          variant="outlined"
                          onClick={() => {
                            setActionError(null);
                            setConfirmTarget(u);
                          }}
                          startIcon={<ShieldCheck size={14} />}
                        >
                          Reactivate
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
            Showing page {pagination.page} of {pagination.totalPages} ({pagination.total} users)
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

      {/* User Details Drawer */}
      <Drawer
        anchor="right"
        open={Boolean(selectedUserId)}
        onClose={() => setSelectedUserId(null)}
        PaperProps={{ sx: { width: { xs: '100%', sm: 440 }, bgcolor: '#0B1629', p: 2.5 } }}
      >
        <Stack direction="row" justifyContent="space-between" alignItems="center" mb={2}>
          <Typography variant="h6" fontWeight={700}>
            User Details
          </Typography>
          <IconButton
            onClick={() => setSelectedUserId(null)}
            size="small"
            aria-label="Close drawer"
          >
            <X size={18} />
          </IconButton>
        </Stack>

        {detailQuery.isLoading ? (
          <Stack spacing={1.5}>
            <Skeleton height={80} />
            <Skeleton height={160} />
          </Stack>
        ) : detailQuery.isError ? (
          <Alert severity="error">
            {detailQuery.error instanceof Error ? detailQuery.error.message : 'Unable to load user'}
          </Alert>
        ) : detailQuery.data ? (
          <Stack spacing={2.5}>
            <Card variant="outlined" sx={{ borderRadius: 1 }}>
              <CardContent>
                <Stack direction="row" justifyContent="space-between" alignItems="flex-start">
                  <Box>
                    <Typography variant="subtitle1" fontWeight={800}>
                      {detailQuery.data.user.name}
                    </Typography>
                    <Typography variant="caption" color="text.secondary">
                      {detailQuery.data.user.email}
                    </Typography>
                  </Box>
                  <Stack direction="row" spacing={0.75}>
                    <AdminStatusChip status={detailQuery.data.user.role.toUpperCase()} />
                    <AdminStatusChip
                      status={detailQuery.data.user.isActive ? 'ACTIVE' : 'SUSPENDED'}
                    />
                  </Stack>
                </Stack>
                <Grid2 container spacing={1.5} sx={{ mt: 1.5 }}>
                  <Grid2 size={{ xs: 4 }}>
                    <Typography variant="caption" color="text.secondary">
                      Points
                    </Typography>
                    <Typography variant="subtitle2" fontWeight={800}>
                      {detailQuery.data.user.totalPoints}
                    </Typography>
                  </Grid2>
                  <Grid2 size={{ xs: 4 }}>
                    <Typography variant="caption" color="text.secondary">
                      Accuracy
                    </Typography>
                    <Typography variant="subtitle2" fontWeight={800}>
                      {detailQuery.data.user.accuracyPct}%
                    </Typography>
                  </Grid2>
                  <Grid2 size={{ xs: 4 }}>
                    <Typography variant="caption" color="text.secondary">
                      Chats
                    </Typography>
                    <Typography variant="subtitle2" fontWeight={800}>
                      {detailQuery.data.user.chatMessageCount}
                    </Typography>
                  </Grid2>
                </Grid2>
              </CardContent>
            </Card>

            <Box>
              <Typography variant="subtitle2" fontWeight={700} mb={1}>
                Recent Predictions
              </Typography>
              {detailQuery.data.user.recentPredictions.length === 0 ? (
                <Typography variant="caption" color="text.secondary">
                  No predictions submitted yet.
                </Typography>
              ) : (
                <Stack spacing={1}>
                  {detailQuery.data.user.recentPredictions.slice(0, 6).map((p) => (
                    <Paper key={p.id} variant="outlined" sx={{ p: 1.25 }}>
                      <Stack direction="row" justifyContent="space-between" alignItems="center">
                        <Typography variant="caption" fontWeight={700}>
                          {p.matchId} • C{p.cycleNumber} Inn {p.inningsNumber} Ov {p.overNumber} (
                          {p.bucket})
                        </Typography>
                        <AdminStatusChip status={p.status} />
                      </Stack>
                    </Paper>
                  ))}
                </Stack>
              )}
            </Box>

            <Box>
              <Typography variant="subtitle2" fontWeight={700} mb={1}>
                Recent Chat Messages
              </Typography>
              {detailQuery.data.user.recentChats.length === 0 ? (
                <Typography variant="caption" color="text.secondary">
                  No chat messages posted.
                </Typography>
              ) : (
                <Stack spacing={1}>
                  {detailQuery.data.user.recentChats.slice(0, 6).map((c) => (
                    <Paper key={c.id} variant="outlined" sx={{ p: 1.25 }}>
                      <Stack direction="row" justifyContent="space-between" mb={0.5}>
                        <Typography variant="caption" color="text.secondary">
                          {c.matchId} • #{c.chatSeq}
                        </Typography>
                        <AdminStatusChip status={c.deletedAt ? 'HIDDEN' : c.moderationStatus} />
                      </Stack>
                      <Typography variant="body2">{c.text}</Typography>
                      {c.hiddenReason && (
                        <Typography variant="caption" color="error.main">
                          Hidden: {c.hiddenReason}
                        </Typography>
                      )}
                    </Paper>
                  ))}
                </Stack>
              )}
            </Box>

            {detailQuery.data.user.recentAuditActions.length > 0 && (
              <Box>
                <Typography variant="subtitle2" fontWeight={700} mb={1}>
                  Audit History
                </Typography>
                <Stack spacing={1}>
                  {detailQuery.data.user.recentAuditActions.map((a) => (
                    <Paper key={a.id} variant="outlined" sx={{ p: 1.25 }}>
                      <Typography variant="caption" fontWeight={700}>
                        {a.action} by {a.adminName}
                      </Typography>
                      {a.reason && (
                        <Typography
                          variant="caption"
                          color="text.secondary"
                          sx={{ display: 'block' }}
                        >
                          {a.reason}
                        </Typography>
                      )}
                    </Paper>
                  ))}
                </Stack>
              </Box>
            )}
          </Stack>
        ) : null}
      </Drawer>

      {/* Suspend / Reactivate Confirmation Modal */}
      <AdminConfirmDialog
        open={Boolean(confirmTarget)}
        title={confirmTarget?.isActive ? 'Suspend user account?' : 'Reactivate user account?'}
        description={
          confirmTarget?.isActive
            ? `Suspending ${confirmTarget?.name} immediately blocks API and token access.`
            : `Reactivating ${confirmTarget?.name} restores fan login, predictions, and chat access.`
        }
        confirmLabel={confirmTarget?.isActive ? 'Suspend User' : 'Reactivate User'}
        confirmColor={confirmTarget?.isActive ? 'error' : 'primary'}
        requireReason={Boolean(confirmTarget?.isActive)}
        reasonLabel="Suspension reason"
        loading={statusMutation.isPending}
        error={actionError}
        onCancel={() => {
          setActionError(null);
          setConfirmTarget(null);
        }}
        onConfirm={(reason) => {
          if (!confirmTarget) return;
          statusMutation.mutate({
            userId: confirmTarget.id,
            isActive: !confirmTarget.isActive,
            ...(reason ? { reason } : {}),
          });
        }}
      />
    </Stack>
  );
}
