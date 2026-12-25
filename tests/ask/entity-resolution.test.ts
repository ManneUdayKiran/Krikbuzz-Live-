import { describe, expect, it } from 'vitest';
import {
  checkPlayerTeamPremiseMismatch,
  resolvePlayerEntity,
} from '../../apps/backend/src/modules/ask/entities/player-resolver.js';
import { resolveFollowUpReferences } from '../../apps/backend/src/modules/ask/entities/reference-resolver.js';
import { resolveTeamEntity } from '../../apps/backend/src/modules/ask/entities/team-resolver.js';
import { normalizeQuestionInput } from '../../apps/backend/src/modules/ask/intent/intent-normalizer.js';
import { FIXTURE_PLAYERS, TEAM_AUSTRALIA, TEAM_INDIA } from './fixture.js';

describe('Module 10 Player, Team & Conversational Reference Resolution (Sections 9-11 & 27)', () => {
  it('resolves exact names, short names, initials, surnames, and curated aliases within active XIs', () => {
    expect(resolvePlayerEntity('Virat Kohli', FIXTURE_PLAYERS)).toMatchObject({
      status: 'FOUND',
      player: { id: 'p-kohli' },
    });
    expect(resolvePlayerEntity('V Kohli', FIXTURE_PLAYERS)).toMatchObject({
      status: 'FOUND',
      player: { id: 'p-kohli' },
    });
    expect(resolvePlayerEntity('Kohli', FIXTURE_PLAYERS)).toMatchObject({
      status: 'FOUND',
      player: { id: 'p-kohli' },
    });
    expect(resolvePlayerEntity('SKY', FIXTURE_PLAYERS)).toMatchObject({
      status: 'FOUND',
      player: { id: 'p-sky' },
    });
  });

  it('detects ambiguous names and absent players cleanly without guessing or synthesizing 0', () => {
    const withDuplicateMitchell = [...FIXTURE_PLAYERS];
    // Marsh and Starc share first name "Mitchell"
    const ambiguous = resolvePlayerEntity('Mitchell', withDuplicateMitchell);
    expect(ambiguous.status).toBe('AMBIGUOUS');
    if (ambiguous.status === 'AMBIGUOUS') {
      expect(ambiguous.candidates.map((c) => c.name).sort()).toEqual([
        'Mitchell Marsh',
        'Mitchell Starc',
      ]);
    }

    // Absent player (close typo provides suggestion, otherwise not found)
    const absent = resolvePlayerEntity('Babar Azam', FIXTURE_PLAYERS);
    expect(absent.status).toBe('NOT_FOUND');

    const closeTypo = resolvePlayerEntity('Virat Kholi', FIXTURE_PLAYERS);
    expect(closeTypo.status).toBe('NOT_FOUND');
    if (closeTypo.status === 'NOT_FOUND') {
      expect(closeTypo.suggestions.some((s) => s.id === 'p-kohli')).toBe(true);
    }
  });

  it('resolves participating teams accurately and rejects unrelated teams or wrong team-player premises', () => {
    const teams: [typeof TEAM_INDIA, typeof TEAM_AUSTRALIA] = [TEAM_INDIA, TEAM_AUSTRALIA];
    expect(resolveTeamEntity('IND', teams)).toMatchObject({
      status: 'FOUND',
      team: { id: TEAM_INDIA.id },
    });
    expect(resolveTeamEntity('Aussies', teams)).toMatchObject({
      status: 'FOUND',
      team: { id: TEAM_AUSTRALIA.id },
    });
    expect(resolveTeamEntity('England', teams)).toMatchObject({
      status: 'NOT_IN_MATCH',
      requested: 'England',
    });

    const kohli = FIXTURE_PLAYERS.find((p) => p.id === 'p-kohli')!;
    const premise = checkPlayerTeamPremiseMismatch({
      player: kohli,
      team: TEAM_AUSTRALIA,
      teams,
    });
    expect(premise.mismatch).toBe(true);
    expect(premise.actualTeam.id).toBe(TEAM_INDIA.id);
  });

  it('resolves follow-up pronouns cleanly only within the same cycle and rejects joint-leader or missing pronouns', () => {
    const followNorm = normalizeQuestionInput('How many sixes has he hit?');
    const baseIntent = {
      intent: 'PLAYER_SIXES' as const,
      scope: 'CURRENT_MATCH' as const,
      player: null,
      secondPlayer: null,
      team: null,
      innings: null,
      over: null,
      count: null,
      wicketNumber: null,
      comparisonValue: null,
      language: 'en' as const,
      followUp: true,
    };

    const resolved = resolveFollowUpReferences({
      structuredIntent: baseIntent,
      normalized: followNorm,
      currentCycleNumber: 2,
      context: {
        conversationId: 'c1',
        matchId: 'demo',
        cycleNumber: 2,
        lastPlayerId: 'p-kohli',
        lastPlayerName: 'Virat Kohli',
        lastSecondPlayerId: null,
        lastSecondPlayerName: null,
        lastTeamId: null,
        lastTeamName: null,
        lastInnings: 1,
        lastOver: null,
        lastIntent: 'TOP_SCORER',
        lastQuestionHadJointLeaders: false,
        ownerKey: 'user:u1',
        updatedAt: new Date().toISOString(),
      },
    });
    expect(resolved.intent.player).toBe('Virat Kohli');
    expect(resolved.clarificationNeeded).toBeUndefined();

    // Stale cycle invalidates context
    const staleCycle = resolveFollowUpReferences({
      structuredIntent: baseIntent,
      normalized: followNorm,
      currentCycleNumber: 3,
      context: {
        conversationId: 'c1',
        matchId: 'demo',
        cycleNumber: 2,
        lastPlayerId: 'p-kohli',
        lastPlayerName: 'Virat Kohli',
        lastSecondPlayerId: null,
        lastSecondPlayerName: null,
        lastTeamId: null,
        lastTeamName: null,
        lastInnings: 1,
        lastOver: null,
        lastIntent: 'TOP_SCORER',
        lastQuestionHadJointLeaders: false,
        ownerKey: 'user:u1',
        updatedAt: new Date().toISOString(),
      },
    });
    expect(staleCycle.clarificationNeeded).toBeDefined();

    // Joint leaders require explicit player clarification
    const jointClarify = resolveFollowUpReferences({
      structuredIntent: baseIntent,
      normalized: followNorm,
      currentCycleNumber: 2,
      context: {
        conversationId: 'c1',
        matchId: 'demo',
        cycleNumber: 2,
        lastPlayerId: null,
        lastPlayerName: null,
        lastSecondPlayerId: null,
        lastSecondPlayerName: null,
        lastTeamId: null,
        lastTeamName: null,
        lastInnings: null,
        lastOver: null,
        lastIntent: 'TOP_SCORER',
        lastQuestionHadJointLeaders: true,
        ownerKey: 'user:u1',
        updatedAt: new Date().toISOString(),
      },
    });
    expect(jointClarify.clarificationNeeded).toBeDefined();
  });
});
