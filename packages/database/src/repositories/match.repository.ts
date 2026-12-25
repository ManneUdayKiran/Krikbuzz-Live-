import type { Innings, MatchCycle, Over } from '@prisma/client';
import { prisma } from '../client.js';
import type { CurrentMatchState, MatchWithTeams, TeamSummary } from '../types/index.js';
import type { DbClient } from '../utils/transaction.js';

const teamSummarySelect = {
  id: true,
  name: true,
  shortName: true,
  countryCode: true,
  primaryColor: true,
  secondaryColor: true,
} as const;

export async function findMatchById(
  matchId: string,
  client: DbClient = prisma,
): Promise<MatchWithTeams | null> {
  return client.match.findUnique({
    where: { id: matchId },
    include: {
      teamA: { select: teamSummarySelect },
      teamB: { select: teamSummarySelect },
    },
  });
}

export async function findCurrentCycle(
  matchId: string,
  client: DbClient = prisma,
): Promise<MatchCycle | null> {
  const match = await client.match.findUnique({
    where: { id: matchId },
    select: {
      currentCycle: true,
    },
  });

  if (match?.currentCycle) {
    return match.currentCycle;
  }

  return client.matchCycle.findFirst({
    where: { matchId },
    orderBy: [{ cycleNumber: 'desc' }],
  });
}

export async function findCurrentInnings(
  cycleId: string,
  client: DbClient = prisma,
): Promise<Innings | null> {
  const liveInnings = await client.innings.findFirst({
    where: { cycleId, status: 'LIVE' },
  });

  if (liveInnings) {
    return liveInnings;
  }

  return client.innings.findFirst({
    where: { cycleId },
    orderBy: [{ inningsNumber: 'desc' }],
  });
}

export async function findOverByNumber(
  inningsId: string,
  overNumber: number,
  client: DbClient = prisma,
): Promise<Over | null> {
  return client.over.findUnique({
    where: {
      inningsId_overNumber: {
        inningsId,
        overNumber,
      },
    },
  });
}

export async function findCurrentMatchState(
  matchId: string,
  client: DbClient = prisma,
): Promise<CurrentMatchState | null> {
  const match = await findMatchById(matchId, client);
  if (!match) {
    return null;
  }

  const currentCycle = await findCurrentCycle(matchId, client);
  if (!currentCycle) {
    return {
      match,
      currentCycle: null,
      currentInnings: null,
      currentOver: null,
    };
  }

  const currentInnings = await findCurrentInnings(currentCycle.id, client);
  if (!currentInnings) {
    return {
      match,
      currentCycle,
      currentInnings: null,
      currentOver: null,
    };
  }

  const currentOver =
    (await client.over.findFirst({
      where: { inningsId: currentInnings.id, status: 'IN_PROGRESS' },
    })) ??
    (await client.over.findFirst({
      where: { inningsId: currentInnings.id, status: 'UPCOMING' },
      orderBy: [{ overNumber: 'asc' }],
    }));

  return {
    match,
    currentCycle,
    currentInnings,
    currentOver,
  };
}

export type { TeamSummary };
