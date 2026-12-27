import { useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import {
  Alert,
  Box,
  Button,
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
import { RefreshCw, ScrollText } from 'lucide-react';
import { AdminStatusChip } from '../../components/admin/AdminStatusChip';
import { fetchAdminAuditLogs } from '../../services/adminApi';

export function AdminLogsPage() {
  const [page, setPage] = useState(1);
  const [actionFilter, setActionFilter] = useState('');
  const [targetTypeFilter, setTargetTypeFilter] = useState('');

  const { data, isLoading, isError, error, refetch, isFetching } = useQuery({
    queryKey: ['admin', 'audit-logs', { page, actionFilter, targetTypeFilter }],
    queryFn: () =>
      fetchAdminAuditLogs({
        page,
        limit: 25,
        ...(actionFilter ? { action: actionFilter } : {}),
        ...(targetTypeFilter ? { targetType: targetTypeFilter } : {}),
      }),
    placeholderData: (prev) => prev,
  });

  const logs = data?.logs ?? [];
  const pagination = data?.pagination;

  return (
    <Stack spacing={3}>
      <Stack
        direction={{ xs: 'column', sm: 'row' }}
        justifyContent="space-between"
        alignItems={{ xs: 'flex-start', sm: 'center' }}
        spacing={2}
      >
        <Box>
          <Typography variant="h4" component="h1" sx={{ fontWeight: 800 }}>
            Audit Logs
          </Typography>
          <Typography variant="body2" color="text.secondary" sx={{ mt: 0.25 }}>
            Immutable chronological record of administrative logins, user suspensions, chat
            moderations, and manual simulations.
          </Typography>
        </Box>
        <Button
          variant="outlined"
          size="small"
          startIcon={<RefreshCw size={15} />}
          onClick={() => void refetch()}
          disabled={isFetching}
        >
          Refresh
        </Button>
      </Stack>

      <Paper variant="outlined" sx={{ p: 2, borderRadius: 1.5 }}>
        <Stack direction={{ xs: 'column', sm: 'row' }} spacing={1.5}>
          <TextField
            select
            size="small"
            label="Action"
            value={actionFilter}
            onChange={(e) => {
              setActionFilter(e.target.value);
              setPage(1);
            }}
            sx={{ minWidth: 210 }}
          >
            <MenuItem value="">All actions</MenuItem>
            <MenuItem value="ADMIN_LOGIN">ADMIN_LOGIN</MenuItem>
            <MenuItem value="USER_SUSPENDED">USER_SUSPENDED</MenuItem>
            <MenuItem value="USER_REACTIVATED">USER_REACTIVATED</MenuItem>
            <MenuItem value="CHAT_MESSAGE_HIDDEN">CHAT_MESSAGE_HIDDEN</MenuItem>
            <MenuItem value="MANUAL_SIMULATE">MANUAL_SIMULATE</MenuItem>
          </TextField>

          <TextField
            select
            size="small"
            label="Target Type"
            value={targetTypeFilter}
            onChange={(e) => {
              setTargetTypeFilter(e.target.value);
              setPage(1);
            }}
            sx={{ minWidth: 180 }}
          >
            <MenuItem value="">All targets</MenuItem>
            <MenuItem value="USER">USER</MenuItem>
            <MenuItem value="CHAT_MESSAGE">CHAT_MESSAGE</MenuItem>
            <MenuItem value="MATCH">MATCH</MenuItem>
            <MenuItem value="AUTH_SESSION">AUTH_SESSION</MenuItem>
          </TextField>
        </Stack>
      </Paper>

      {isError && (
        <Alert severity="error">
          {error instanceof Error ? error.message : 'Unable to load audit logs.'}
        </Alert>
      )}

      <TableContainer component={Paper} variant="outlined" sx={{ borderRadius: 1.5 }}>
        <Table size="small">
          <TableHead>
            <TableRow>
              <TableCell>Timestamp</TableCell>
              <TableCell>Administrator</TableCell>
              <TableCell>Action</TableCell>
              <TableCell>Target</TableCell>
              <TableCell>Reason / Details</TableCell>
              <TableCell>Status</TableCell>
            </TableRow>
          </TableHead>
          <TableBody>
            {isLoading ? (
              Array.from({ length: 5 }).map((_, i) => (
                <TableRow key={i}>
                  <TableCell colSpan={6}>
                    <Skeleton height={34} />
                  </TableCell>
                </TableRow>
              ))
            ) : logs.length === 0 ? (
              <TableRow>
                <TableCell colSpan={6} align="center" sx={{ py: 5 }}>
                  <Stack spacing={1} alignItems="center">
                    <ScrollText size={20} color="#64748B" />
                    <Typography variant="body2" color="text.secondary">
                      No audit log entries recorded matching your filter criteria.
                    </Typography>
                  </Stack>
                </TableCell>
              </TableRow>
            ) : (
              logs.map((log) => (
                <TableRow key={log.id} hover>
                  <TableCell>
                    <Typography variant="caption" color="text.secondary">
                      {new Date(log.createdAt).toLocaleString()}
                    </Typography>
                  </TableCell>
                  <TableCell>
                    <Typography variant="subtitle2" fontWeight={700}>
                      {log.adminName}
                    </Typography>
                    <Typography variant="caption" color="text.secondary">
                      {log.adminEmail}
                    </Typography>
                  </TableCell>
                  <TableCell>
                    <Typography variant="caption" fontWeight={700}>
                      {log.action}
                    </Typography>
                  </TableCell>
                  <TableCell>
                    <Typography variant="caption">
                      {log.targetType}
                      {log.targetId ? ` (${log.targetId})` : ''}
                    </Typography>
                  </TableCell>
                  <TableCell sx={{ maxWidth: 320 }}>
                    <Typography variant="caption" color="text.secondary">
                      {log.reason || '—'}
                    </Typography>
                  </TableCell>
                  <TableCell>
                    <AdminStatusChip status={log.status} />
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
            Page {pagination.page} of {pagination.totalPages} ({pagination.total} entries)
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
    </Stack>
  );
}
