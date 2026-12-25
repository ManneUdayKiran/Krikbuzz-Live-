import type { ReactNode } from 'react';
import { Box, Card, CardContent, Chip, Grid2, Stack, Typography } from '@mui/material';
import { ShieldCheck, Sparkles, Trophy } from 'lucide-react';
import { CricketLogo } from '../common/CricketLogo';

interface AuthLayoutProps {
  children: ReactNode;
}

const HIGHLIGHTS = [
  {
    icon: Trophy,
    title: 'Over-by-Over Predictions',
    description: 'Predict runs per over and compete on the live match leaderboard.',
    color: '#22C55E',
  },
  {
    icon: Sparkles,
    title: 'Grounded Match AI',
    description: 'Real-time ball commentary and match-grounded Q&A.',
    color: '#38BDF8',
  },
  {
    icon: ShieldCheck,
    title: 'Secure Session Architecture',
    description: 'Argon2id credential protection and role-based match controls.',
    color: '#A855F7',
  },
] as const;

export function AuthLayout({ children }: AuthLayoutProps) {
  return (
    <Box
      sx={{
        py: { xs: 1, md: 3 },
        overflowX: 'hidden',
      }}
    >
      <Grid2 container spacing={{ xs: 3, md: 5 }} alignItems="center">
        <Grid2 size={{ xs: 12, md: 6 }} sx={{ display: { xs: 'none', md: 'block' } }}>
          <Stack spacing={3}>
            <Stack direction="row" spacing={1.5} alignItems="center">
              <CricketLogo size={42} />
              <Box>
                <Typography variant="h5" fontWeight={700} color="text.primary">
                  Krikbuzz Live
                </Typography>
                <Typography
                  variant="caption"
                  sx={{ color: 'primary.main', fontWeight: 600, letterSpacing: '0.06em' }}
                >
                  REAL-TIME MATCH CENTRE
                </Typography>
              </Box>
            </Stack>

            <Typography variant="h3" component="div" sx={{ fontWeight: 700, lineHeight: 1.2 }}>
              Every ball, prediction, and match insight in one place.
            </Typography>

            <Typography variant="body1" color="text.secondary" sx={{ maxWidth: 480 }}>
              Follow live ball-by-ball action as a guest, or sign in to submit over predictions,
              join moderated fan chat, and track your leaderboard standing.
            </Typography>

            <Box
              aria-hidden="true"
              sx={{
                p: 2.5,
                borderRadius: 1,
                backgroundColor: '#101E30',
                border: '1px solid rgba(148, 163, 184, 0.14)',
                maxWidth: 460,
              }}
            >
              <svg
                viewBox="0 0 360 110"
                width="100%"
                height="96"
                fill="none"
                xmlns="http://www.w3.org/2000/svg"
              >
                <rect
                  x="1"
                  y="1"
                  width="358"
                  height="108"
                  rx="14"
                  fill="#07111F"
                  stroke="rgba(56,189,248,0.22)"
                />
                <ellipse
                  cx="180"
                  cy="55"
                  rx="145"
                  ry="40"
                  stroke="#22C55E"
                  strokeOpacity="0.35"
                  strokeDasharray="4 4"
                />
                <rect
                  x="126"
                  y="41"
                  width="108"
                  height="28"
                  rx="6"
                  fill="#101E30"
                  stroke="rgba(248,250,252,0.18)"
                />
                <line x1="142" y1="45" x2="142" y2="65" stroke="#38BDF8" strokeWidth="2" />
                <line x1="218" y1="45" x2="218" y2="65" stroke="#38BDF8" strokeWidth="2" />
                <circle cx="180" cy="55" r="7" fill="#22C55E" />
              </svg>
            </Box>

            <Stack spacing={1.5}>
              {HIGHLIGHTS.map((item) => {
                const Icon = item.icon;
                return (
                  <Stack key={item.title} direction="row" spacing={1.5} alignItems="flex-start">
                    <Box
                      sx={{
                        width: 34,
                        height: 34,
                        borderRadius: 0.75,
                        flexShrink: 0,
                        display: 'flex',
                        alignItems: 'center',
                        justifyContent: 'center',
                        backgroundColor: `${item.color}1A`,
                        color: item.color,
                      }}
                    >
                      <Icon size={17} />
                    </Box>
                    <Box>
                      <Typography variant="subtitle2" color="text.primary">
                        {item.title}
                      </Typography>
                      <Typography variant="body2" color="text.secondary">
                        {item.description}
                      </Typography>
                    </Box>
                  </Stack>
                );
              })}
            </Stack>
          </Stack>
        </Grid2>

        <Grid2 size={{ xs: 12, md: 6 }}>
          <Card
            sx={{
              maxWidth: 460,
              mx: 'auto',
              width: '100%',
              backgroundColor: '#101E30',
              border: '1px solid rgba(148, 163, 184, 0.18)',
              boxShadow: '0 20px 45px rgba(2, 6, 23, 0.45)',
            }}
          >
            <CardContent sx={{ p: { xs: 2.5, sm: 4 } }}>
              <Stack
                direction="row"
                spacing={1}
                alignItems="center"
                justifyContent="space-between"
                sx={{ display: { xs: 'flex', md: 'none' }, mb: 2.5 }}
              >
                <Stack direction="row" spacing={1} alignItems="center">
                  <CricketLogo size={30} />
                  <Typography variant="subtitle1" fontWeight={700}>
                    Krikbuzz Live
                  </Typography>
                </Stack>
                <Chip
                  label="Match Centre"
                  size="small"
                  sx={{
                    backgroundColor: 'rgba(34, 197, 94, 0.14)',
                    color: 'primary.main',
                    fontWeight: 600,
                  }}
                />
              </Stack>

              {children}
            </CardContent>
          </Card>
        </Grid2>
      </Grid2>
    </Box>
  );
}
