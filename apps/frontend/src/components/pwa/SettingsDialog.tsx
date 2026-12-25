import { useEffect, useState } from 'react';
import {
  Alert,
  Button,
  Dialog,
  DialogActions,
  DialogContent,
  DialogTitle,
  Divider,
  Stack,
  Typography,
} from '@mui/material';
import { Database, Trash2 } from 'lucide-react';
import {
  clearAllOfflineMatchData,
  formatSavedTimestamp,
  getOfflineStorageSummary,
} from '../../pwa/offlineDatabase';
import { VoiceSettings } from '../voice/VoiceSettings';
import { InstallAppButton } from './InstallAppButton';
import { NotificationSettings } from './NotificationSettings';

interface SettingsDialogProps {
  open: boolean;
  onClose: () => void;
  matchId: string;
  isOffline?: boolean;
}

export function SettingsDialog({ open, onClose, matchId, isOffline = false }: SettingsDialogProps) {
  const [storageInfo, setStorageInfo] = useState<{
    available: boolean;
    hasSavedSnapshot: boolean;
    hasSavedScorecard: boolean;
    lastSavedAt: string | null;
    lastSavedSeq: number | null;
    scorecardSavedAt: string | null;
    scorecardSeq: number | null;
  } | null>(null);
  const [clearNotice, setClearNotice] = useState<string | null>(null);

  const loadStorage = async () => {
    const info = await getOfflineStorageSummary(matchId);
    setStorageInfo(info);
  };

  useEffect(() => {
    if (open) {
      setClearNotice(null);
      void loadStorage();
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open, matchId]);

  const handleClearOffline = async () => {
    const ok = await clearAllOfflineMatchData();
    await loadStorage();
    setClearNotice(
      ok
        ? 'Local saved scorecards and offline match snapshots cleared from this browser.'
        : 'Offline storage could not be cleared.',
    );
  };

  const savedTs = formatSavedTimestamp(
    storageInfo?.scorecardSavedAt ?? storageInfo?.lastSavedAt ?? null,
  );

  return (
    <Dialog open={open} onClose={onClose} maxWidth="sm" fullWidth>
      <DialogTitle>Match Alerts, App Install &amp; Preferences</DialogTitle>
      <DialogContent dividers>
        <Stack spacing={2.5}>
          {/* Install App */}
          <Stack spacing={1}>
            <Typography variant="subtitle2" fontWeight={700}>
              App Installation
            </Typography>
            <InstallAppButton variant="settings" />
          </Stack>

          <Divider />

          {/* Wicket Push Notifications */}
          <NotificationSettings matchId={matchId} isOffline={isOffline} />

          <Divider />

          {/* Voice Preferences */}
          <Stack spacing={1}>
            <Typography variant="subtitle2" fontWeight={700}>
              Voice Assistant
            </Typography>
            <VoiceSettings />
          </Stack>

          <Divider />

          {/* Offline Scorecard Storage */}
          <Stack spacing={1}>
            <Stack direction="row" spacing={1} alignItems="center">
              <Database size={16} />
              <Typography variant="subtitle2" fontWeight={700}>
                Offline Scorecard Storage (This Device Only)
              </Typography>
            </Stack>

            <Typography variant="body2" color="text.secondary">
              {!storageInfo?.available
                ? 'IndexedDB offline storage is unavailable in this browser session.'
                : storageInfo.hasSavedSnapshot || storageInfo.hasSavedScorecard
                  ? `Saved scorecard ${savedTs ? `on ${savedTs.date} at ${savedTs.time}` : 'present'}${
                      storageInfo.scorecardSeq
                        ? ` (Seq #${storageInfo.scorecardSeq})`
                        : storageInfo.lastSavedSeq
                          ? ` (Seq #${storageInfo.lastSavedSeq})`
                          : ''
                    }.`
                  : 'No offline scorecard has been saved on this device yet.'}
            </Typography>

            {clearNotice && (
              <Alert severity="info" sx={{ py: 0.5 }}>
                {clearNotice}
              </Alert>
            )}

            <Button
              size="small"
              variant="outlined"
              color="warning"
              startIcon={<Trash2 size={14} />}
              disabled={
                !storageInfo?.available ||
                (!storageInfo.hasSavedSnapshot && !storageInfo.hasSavedScorecard)
              }
              onClick={() => void handleClearOffline()}
              sx={{ alignSelf: 'flex-start' }}
            >
              Clear saved offline match data
            </Button>
          </Stack>
        </Stack>
      </DialogContent>
      <DialogActions>
        <Button onClick={onClose} variant="contained" size="small">
          Done
        </Button>
      </DialogActions>
    </Dialog>
  );
}
