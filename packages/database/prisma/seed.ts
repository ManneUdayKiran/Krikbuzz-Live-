import fs from 'node:fs';
import path from 'node:path';
import { pathToFileURL } from 'node:url';
import dotenv from 'dotenv';
import { BattingStyle, BowlingStyle, PlayerRole, type PrismaClient } from '@prisma/client';
import {
  DEFAULT_OVERS_PER_INNINGS,
  DEFAULT_SIMULATION_INTERVAL_MS,
  DEMO_MATCH_ID,
  LEGAL_BALLS_PER_OVER,
} from '@krikbuzz/shared';
import { createPrismaClient } from '../src/client.js';
import { runInTransaction } from '../src/utils/transaction.js';

interface SeedPlayerInput {
  name: string;
  shortName: string;
  role: PlayerRole;
  battingStyle: BattingStyle;
  bowlingStyle: BowlingStyle;
  jerseyNumber: number;
  defaultBattingPosition: number;
  isCaptain?: boolean;
  isWicketKeeper?: boolean;
}

const INDIA_PLAYERS: SeedPlayerInput[] = [
  {
    name: 'Rohit Sharma',
    shortName: 'R Sharma',
    role: PlayerRole.BATTER,
    battingStyle: BattingStyle.RIGHT_HAND,
    bowlingStyle: BowlingStyle.OFF_SPIN,
    jerseyNumber: 45,
    defaultBattingPosition: 1,
    isCaptain: true,
  },
  {
    name: 'Shubman Gill',
    shortName: 'S Gill',
    role: PlayerRole.BATTER,
    battingStyle: BattingStyle.RIGHT_HAND,
    bowlingStyle: BowlingStyle.OFF_SPIN,
    jerseyNumber: 77,
    defaultBattingPosition: 2,
  },
  {
    name: 'Virat Kohli',
    shortName: 'V Kohli',
    role: PlayerRole.BATTER,
    battingStyle: BattingStyle.RIGHT_HAND,
    bowlingStyle: BowlingStyle.RIGHT_ARM_MEDIUM,
    jerseyNumber: 18,
    defaultBattingPosition: 3,
  },
  {
    name: 'Suryakumar Yadav',
    shortName: 'S Yadav',
    role: PlayerRole.BATTER,
    battingStyle: BattingStyle.RIGHT_HAND,
    bowlingStyle: BowlingStyle.OFF_SPIN,
    jerseyNumber: 63,
    defaultBattingPosition: 4,
  },
  {
    name: 'Rishabh Pant',
    shortName: 'R Pant',
    role: PlayerRole.WICKET_KEEPER,
    battingStyle: BattingStyle.LEFT_HAND,
    bowlingStyle: BowlingStyle.NONE,
    jerseyNumber: 17,
    defaultBattingPosition: 5,
    isWicketKeeper: true,
  },
  {
    name: 'Hardik Pandya',
    shortName: 'H Pandya',
    role: PlayerRole.ALL_ROUNDER,
    battingStyle: BattingStyle.RIGHT_HAND,
    bowlingStyle: BowlingStyle.RIGHT_ARM_MEDIUM,
    jerseyNumber: 33,
    defaultBattingPosition: 6,
  },
  {
    name: 'Ravindra Jadeja',
    shortName: 'R Jadeja',
    role: PlayerRole.ALL_ROUNDER,
    battingStyle: BattingStyle.LEFT_HAND,
    bowlingStyle: BowlingStyle.LEFT_ARM_ORTHODOX,
    jerseyNumber: 8,
    defaultBattingPosition: 7,
  },
  {
    name: 'Axar Patel',
    shortName: 'A Patel',
    role: PlayerRole.ALL_ROUNDER,
    battingStyle: BattingStyle.LEFT_HAND,
    bowlingStyle: BowlingStyle.LEFT_ARM_ORTHODOX,
    jerseyNumber: 20,
    defaultBattingPosition: 8,
  },
  {
    name: 'Jasprit Bumrah',
    shortName: 'J Bumrah',
    role: PlayerRole.BOWLER,
    battingStyle: BattingStyle.RIGHT_HAND,
    bowlingStyle: BowlingStyle.RIGHT_ARM_FAST,
    jerseyNumber: 93,
    defaultBattingPosition: 9,
  },
  {
    name: 'Mohammed Siraj',
    shortName: 'M Siraj',
    role: PlayerRole.BOWLER,
    battingStyle: BattingStyle.RIGHT_HAND,
    bowlingStyle: BowlingStyle.RIGHT_ARM_FAST,
    jerseyNumber: 73,
    defaultBattingPosition: 10,
  },
  {
    name: 'Arshdeep Singh',
    shortName: 'A Singh',
    role: PlayerRole.BOWLER,
    battingStyle: BattingStyle.LEFT_HAND,
    bowlingStyle: BowlingStyle.LEFT_ARM_FAST,
    jerseyNumber: 2,
    defaultBattingPosition: 11,
  },
];

const AUSTRALIA_PLAYERS: SeedPlayerInput[] = [
  {
    name: 'Travis Head',
    shortName: 'T Head',
    role: PlayerRole.BATTER,
    battingStyle: BattingStyle.LEFT_HAND,
    bowlingStyle: BowlingStyle.OFF_SPIN,
    jerseyNumber: 62,
    defaultBattingPosition: 1,
  },
  {
    name: 'David Warner',
    shortName: 'D Warner',
    role: PlayerRole.BATTER,
    battingStyle: BattingStyle.LEFT_HAND,
    bowlingStyle: BowlingStyle.LEG_SPIN,
    jerseyNumber: 31,
    defaultBattingPosition: 2,
  },
  {
    name: 'Mitchell Marsh',
    shortName: 'M Marsh',
    role: PlayerRole.ALL_ROUNDER,
    battingStyle: BattingStyle.RIGHT_HAND,
    bowlingStyle: BowlingStyle.RIGHT_ARM_MEDIUM,
    jerseyNumber: 8,
    defaultBattingPosition: 3,
  },
  {
    name: 'Steve Smith',
    shortName: 'S Smith',
    role: PlayerRole.BATTER,
    battingStyle: BattingStyle.RIGHT_HAND,
    bowlingStyle: BowlingStyle.LEG_SPIN,
    jerseyNumber: 49,
    defaultBattingPosition: 4,
  },
  {
    name: 'Glenn Maxwell',
    shortName: 'G Maxwell',
    role: PlayerRole.ALL_ROUNDER,
    battingStyle: BattingStyle.RIGHT_HAND,
    bowlingStyle: BowlingStyle.OFF_SPIN,
    jerseyNumber: 32,
    defaultBattingPosition: 5,
  },
  {
    name: 'Marcus Stoinis',
    shortName: 'M Stoinis',
    role: PlayerRole.ALL_ROUNDER,
    battingStyle: BattingStyle.RIGHT_HAND,
    bowlingStyle: BowlingStyle.RIGHT_ARM_MEDIUM,
    jerseyNumber: 17,
    defaultBattingPosition: 6,
  },
  {
    name: 'Matthew Wade',
    shortName: 'M Wade',
    role: PlayerRole.WICKET_KEEPER,
    battingStyle: BattingStyle.LEFT_HAND,
    bowlingStyle: BowlingStyle.NONE,
    jerseyNumber: 13,
    defaultBattingPosition: 7,
    isWicketKeeper: true,
  },
  {
    name: 'Pat Cummins',
    shortName: 'P Cummins',
    role: PlayerRole.BOWLER,
    battingStyle: BattingStyle.RIGHT_HAND,
    bowlingStyle: BowlingStyle.RIGHT_ARM_FAST,
    jerseyNumber: 30,
    defaultBattingPosition: 8,
    isCaptain: true,
  },
  {
    name: 'Mitchell Starc',
    shortName: 'M Starc',
    role: PlayerRole.BOWLER,
    battingStyle: BattingStyle.LEFT_HAND,
    bowlingStyle: BowlingStyle.LEFT_ARM_FAST,
    jerseyNumber: 56,
    defaultBattingPosition: 9,
  },
  {
    name: 'Adam Zampa',
    shortName: 'A Zampa',
    role: PlayerRole.BOWLER,
    battingStyle: BattingStyle.RIGHT_HAND,
    bowlingStyle: BowlingStyle.LEG_SPIN,
    jerseyNumber: 88,
    defaultBattingPosition: 10,
  },
  {
    name: 'Josh Hazlewood',
    shortName: 'J Hazlewood',
    role: PlayerRole.BOWLER,
    battingStyle: BattingStyle.LEFT_HAND,
    bowlingStyle: BowlingStyle.RIGHT_ARM_FAST,
    jerseyNumber: 38,
    defaultBattingPosition: 11,
  },
];

function loadRootEnv(startDir: string = process.cwd()): void {
  let current = path.resolve(startDir);
  while (true) {
    const pkgPath = path.join(current, 'package.json');
    if (fs.existsSync(pkgPath)) {
      try {
        const parsed = JSON.parse(fs.readFileSync(pkgPath, 'utf-8')) as { workspaces?: unknown };
        if (Array.isArray(parsed.workspaces)) {
          const envPath = path.join(current, '.env');
          if (fs.existsSync(envPath)) {
            dotenv.config({ path: envPath, override: false });
          }
          return;
        }
      } catch {
        // Ignore malformed package.json while walking up
      }
    }
    const parent = path.dirname(current);
    if (parent === current) {
      return;
    }
    current = parent;
  }
}

export async function seedDatabase(client: PrismaClient): Promise<void> {
  await runInTransaction(
    async (tx) => {
      const india = await tx.team.upsert({
        where: { shortName: 'IND' },
        update: {},
        create: {
          name: 'India',
          shortName: 'IND',
          countryCode: 'IN',
          primaryColor: '#2563EB',
          secondaryColor: '#F97316',
        },
      });

      const australia = await tx.team.upsert({
        where: { shortName: 'AUS' },
        update: {},
        create: {
          name: 'Australia',
          shortName: 'AUS',
          countryCode: 'AU',
          primaryColor: '#FACC15',
          secondaryColor: '#15803D',
        },
      });

      const indiaPlayerRecords = [];
      for (const player of INDIA_PLAYERS) {
        const record = await tx.player.upsert({
          where: {
            teamId_name: {
              teamId: india.id,
              name: player.name,
            },
          },
          update: {},
          create: {
            teamId: india.id,
            name: player.name,
            shortName: player.shortName,
            role: player.role,
            battingStyle: player.battingStyle,
            bowlingStyle: player.bowlingStyle,
            jerseyNumber: player.jerseyNumber,
            defaultBattingPosition: player.defaultBattingPosition,
          },
        });
        indiaPlayerRecords.push({ seed: player, record });
      }

      const australiaPlayerRecords = [];
      for (const player of AUSTRALIA_PLAYERS) {
        const record = await tx.player.upsert({
          where: {
            teamId_name: {
              teamId: australia.id,
              name: player.name,
            },
          },
          update: {},
          create: {
            teamId: australia.id,
            name: player.name,
            shortName: player.shortName,
            role: player.role,
            battingStyle: player.battingStyle,
            bowlingStyle: player.bowlingStyle,
            jerseyNumber: player.jerseyNumber,
            defaultBattingPosition: player.defaultBattingPosition,
          },
        });
        australiaPlayerRecords.push({ seed: player, record });
      }

      let demoMatch = await tx.match.findUnique({
        where: { id: DEMO_MATCH_ID },
      });

      if (!demoMatch) {
        demoMatch = await tx.match.create({
          data: {
            id: DEMO_MATCH_ID,
            title: 'India vs Australia',
            teamAId: india.id,
            teamBId: australia.id,
            status: 'LIVE',
            format: 'T20',
            oversPerInnings: DEFAULT_OVERS_PER_INNINGS,
            ballsPerOver: LEGAL_BALLS_PER_OVER,
            currentSeq: 0n,
            isDemo: true,
            simulationEnabled: true,
            simulationIntervalMs: DEFAULT_SIMULATION_INTERVAL_MS,
          },
        });
      }

      let cycle1 = await tx.matchCycle.findUnique({
        where: {
          matchId_cycleNumber: {
            matchId: demoMatch.id,
            cycleNumber: 1,
          },
        },
      });

      const existingCycleCount = await tx.matchCycle.count({
        where: { matchId: demoMatch.id },
      });

      if (!cycle1 && existingCycleCount === 0) {
        cycle1 = await tx.matchCycle.create({
          data: {
            matchId: demoMatch.id,
            cycleNumber: 1,
            status: 'LIVE',
            currentInningsNumber: 1,
            tossWinnerTeamId: india.id,
            firstBattingTeamId: india.id,
            startedAt: new Date(),
          },
        });

        await tx.match.update({
          where: { id: demoMatch.id },
          data: { currentCycleId: cycle1.id },
        });
      } else if (cycle1 && !demoMatch.currentCycleId && existingCycleCount === 1) {
        await tx.match.update({
          where: { id: demoMatch.id },
          data: { currentCycleId: cycle1.id },
        });
      }

      if (!cycle1) {
        // Demo match has already moved beyond cycle 1; preserve historical state without overwriting.
        return;
      }

      await tx.matchPlayer.createMany({
        data: [
          ...indiaPlayerRecords.map(({ seed, record }) => ({
            cycleId: cycle1.id,
            playerId: record.id,
            teamId: india.id,
            battingPosition: seed.defaultBattingPosition,
            isCaptain: Boolean(seed.isCaptain),
            isWicketKeeper: Boolean(seed.isWicketKeeper),
          })),
          ...australiaPlayerRecords.map(({ seed, record }) => ({
            cycleId: cycle1.id,
            playerId: record.id,
            teamId: australia.id,
            battingPosition: seed.defaultBattingPosition,
            isCaptain: Boolean(seed.isCaptain),
            isWicketKeeper: Boolean(seed.isWicketKeeper),
          })),
        ],
        skipDuplicates: true,
      });

      const rohit = indiaPlayerRecords.find((p) => p.seed.name === 'Rohit Sharma')?.record;
      const gill = indiaPlayerRecords.find((p) => p.seed.name === 'Shubman Gill')?.record;
      const starc = australiaPlayerRecords.find((p) => p.seed.name === 'Mitchell Starc')?.record;

      if (!rohit || !gill || !starc) {
        throw new Error('Required opening players could not be resolved during database seed');
      }

      let innings1 = await tx.innings.findUnique({
        where: {
          cycleId_inningsNumber: {
            cycleId: cycle1.id,
            inningsNumber: 1,
          },
        },
      });

      if (!innings1) {
        innings1 = await tx.innings.create({
          data: {
            matchId: demoMatch.id,
            cycleId: cycle1.id,
            inningsNumber: 1,
            battingTeamId: india.id,
            bowlingTeamId: australia.id,
            status: 'LIVE',
            totalRuns: 0,
            wickets: 0,
            legalBalls: 0,
            totalDeliveries: 0,
            nextBatterPosition: 3,
            strikerId: rohit.id,
            nonStrikerId: gill.id,
            currentBowlerId: starc.id,
            startedAt: new Date(),
          },
        });
      }

      let innings2 = await tx.innings.findUnique({
        where: {
          cycleId_inningsNumber: {
            cycleId: cycle1.id,
            inningsNumber: 2,
          },
        },
      });

      if (!innings2) {
        innings2 = await tx.innings.create({
          data: {
            matchId: demoMatch.id,
            cycleId: cycle1.id,
            inningsNumber: 2,
            battingTeamId: australia.id,
            bowlingTeamId: india.id,
            status: 'NOT_STARTED',
            target: null,
            nextBatterPosition: 1,
          },
        });
      }

      const overNumbers = Array.from(
        { length: demoMatch.oversPerInnings },
        (_, index) => index + 1,
      );

      await tx.over.createMany({
        data: [
          ...overNumbers.map((overNumber) => ({
            matchId: demoMatch.id,
            inningsId: innings1.id,
            overNumber,
            status: 'UPCOMING' as const,
          })),
          ...overNumbers.map((overNumber) => ({
            matchId: demoMatch.id,
            inningsId: innings2.id,
            overNumber,
            status: 'UPCOMING' as const,
          })),
        ],
        skipDuplicates: true,
      });
    },
    client,
    { timeout: 30_000 },
  );
}

async function main(): Promise<void> {
  loadRootEnv();
  const databaseUrl = process.env['DATABASE_URL'];
  if (!databaseUrl) {
    throw new Error('DATABASE_URL must be configured before running the database seed');
  }

  const parsedUrl = new URL(databaseUrl);
  const client = createPrismaClient(databaseUrl);

  try {
    console.info(
      `Seeding PostgreSQL database "${parsedUrl.pathname.replace('/', '')}" on ${parsedUrl.hostname}...`,
    );
    await seedDatabase(client);
    console.info('Database seed completed successfully.');
  } finally {
    await client.$disconnect();
  }
}

const isDirectExecution =
  typeof process.argv[1] === 'string' &&
  import.meta.url === pathToFileURL(path.resolve(process.argv[1])).href;

if (isDirectExecution) {
  main().catch((error: unknown) => {
    console.error('Database seed failed:', error);
    process.exit(1);
  });
}
