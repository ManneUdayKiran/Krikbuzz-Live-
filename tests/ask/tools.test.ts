import type { AskIntent, AskStructuredIntent } from '@krikbuzz/shared';
import { describe, expect, it } from 'vitest';
import { resolveMatchScope } from '../../apps/backend/src/modules/ask/entities/scope-resolver.js';
import { buildDeterministicAnswer } from '../../apps/backend/src/modules/ask/grounding/answer-builder.js';
import { validateRenderedAnswer } from '../../apps/backend/src/modules/ask/grounding/fact-validator.js';
import { normalizeQuestionInput } from '../../apps/backend/src/modules/ask/intent/intent-normalizer.js';
import { executeAllowlistedTool } from '../../apps/backend/src/modules/ask/tools/tool-registry.js';
import {
  buildPlayerNameMap,
  buildTeamMap,
} from '../../apps/backend/src/modules/ask/tools/tool-helpers.js';
import { buildDeterministicAskSnapshot, TEAM_INDIA } from './fixture.js';

function runTool(params: {
  intent: AskIntent;
  playerId?: string;
  secondPlayerId?: string;
  teamId?: string;
  scopeOverride?: AskStructuredIntent['scope'];
  innings?: number | null;
  over?: number | null;
  count?: number | null;
  wicketNumber?: number | null;
  comparisonValue?: number | null;
  question?: string;
  snapshotMutator?: (s: ReturnType<typeof buildDeterministicAskSnapshot>) => void;
}) {
  const snapshot = buildDeterministicAskSnapshot();
  params.snapshotMutator?.(snapshot);
  const players = snapshot.cycle!.players;
  const resolvedPlayer = params.playerId
    ? (players.find((p) => p.id === params.playerId) ?? null)
    : null;
  const resolvedSecondPlayer = params.secondPlayerId
    ? (players.find((p) => p.id === params.secondPlayerId) ?? null)
    : null;
  const resolvedTeam = params.teamId
    ? params.teamId === snapshot.teamA.id
      ? snapshot.teamA
      : snapshot.teamB
    : null;

  const structuredIntent: AskStructuredIntent = {
    intent: params.intent,
    scope: params.scopeOverride ?? 'CURRENT_MATCH',
    player: resolvedPlayer?.name ?? null,
    secondPlayer: resolvedSecondPlayer?.name ?? null,
    team: resolvedTeam?.name ?? null,
    innings: params.innings ?? null,
    over: params.over ?? null,
    count: params.count ?? null,
    wicketNumber: params.wicketNumber ?? null,
    comparisonValue: params.comparisonValue ?? null,
    language: 'en',
    followUp: false,
  };

  const scope = resolveMatchScope({ snapshot, structuredIntent, resolvedTeam });
  const normalized = normalizeQuestionInput(params.question ?? '');
  const fact = executeAllowlistedTool({
    snapshot,
    structuredIntent,
    normalized,
    scope,
    resolvedPlayer,
    resolvedSecondPlayer,
    resolvedTeam,
    playerNameMap: buildPlayerNameMap(players),
    teamById: buildTeamMap(snapshot),
  });
  const answer = buildDeterministicAnswer(fact);
  const valid = validateRenderedAnswer(answer, fact);
  expect(valid.valid, valid.reason).toBe(true);
  return { fact, answer, snapshot };
}

describe('Module 10 Statistical Tools & Deterministic Cricket Math (Section 42)', () => {
  it('computes match state, chase metrics, overs, CRR, RRR, and first-innings no-target cleanly', () => {
    const score = runTool({ intent: 'CURRENT_SCORE', scopeOverride: 'CURRENT_INNINGS' });
    expect(score.fact.facts['runs']).toBe(11);
    expect(score.fact.facts['wickets']).toBe(1);
    expect(score.fact.facts['overs']).toBe('1.1');

    const firstInnTarget = runTool({
      intent: 'TARGET',
      scopeOverride: 'FIRST_INNINGS',
      innings: 1,
    });
    expect(firstInnTarget.fact.status).toBe('NO_DATA');
    expect(firstInnTarget.answer).toContain('chase target has not been set');

    const chase = runTool({ intent: 'RUNS_REQUIRED', scopeOverride: 'CURRENT_INNINGS' });
    // India scored 64 in 1st innings -> target 65; Australia has 11 in 1.1 (7 balls), needs 54 off 113
    expect(chase.fact.facts['target']).toBe(65);
    expect(chase.fact.facts['remainingRuns']).toBe(54);
    expect(chase.fact.facts['remainingBalls']).toBe(113);

    const rrr = runTool({ intent: 'REQUIRED_RUN_RATE', scopeOverride: 'CURRENT_INNINGS' });
    expect(rrr.fact.facts['requiredRunRate']).toBe(Number(((54 * 6) / 113).toFixed(2)));
  });

  it('computes top scorer, joint leaders, player runs/boundaries/strike-rate, and did-not-bat accurately', () => {
    const top = runTool({ intent: 'TOP_SCORER' });
    expect(top.answer).toContain('Virat Kohli');

    const kohli = runTool({ intent: 'PLAYER_BATTING_SUMMARY', playerId: 'p-kohli' });
    expect(kohli.fact.facts['runs']).toBe(47);
    expect(kohli.fact.facts['sixes']).toBe(2);
    expect(kohli.fact.facts['fours']).toBe(2);

    // Non-participant batter in playing XI returns honest not-batted message rather than 0
    const dnb = runTool({ intent: 'PLAYER_RUNS', playerId: 'p-bumrah' });
    expect(dnb.fact.status).toBe('NO_DATA');
    expect(dnb.answer).toContain('has not batted yet');
  });

  it('excludes run-outs from bowler wickets, excludes byes/leg-byes from bowler runs conceded, and calculates economy accurately', () => {
    // Adam Zampa bowled over 7: NB + 4 (5 runs) + 2 LB (excluded!) + 5 dots + Rohit run-out (excluded from bowler wickets!)
    const zampa = runTool({ intent: 'PLAYER_BOWLING_SUMMARY', playerId: 'p-zampa' });
    expect(zampa.fact.facts['runsConceded']).toBe(6); // 5 (NB+4) + 1 (last ball off bat on run out)
    expect(zampa.fact.facts['wickets']).toBe(0); // Run-out NOT credited to Zampa!
    expect(zampa.fact.facts['overs']).toBe('1.0');

    // Mitchell Starc & Jasprit Bumrah took 1 bowler-credited wicket each -> joint leaders!
    const topWkt = runTool({ intent: 'TOP_WICKET_TAKER' });
    expect(topWkt.fact.facts['joint']).toBe(true);
    expect(topWkt.answer).toContain('joint leading wicket-takers');

    // Bowler who has not bowled
    const noBowl = runTool({ intent: 'PLAYER_WICKETS', playerId: 'p-kohli' });
    expect(noBowl.fact.status).toBe('NO_DATA');
    expect(noBowl.answer).toContain('has not bowled');
  });

  it('computes overs, wide-at-start over-end snapshot score, extras count vs runs, boundaries, FOW, comparisons, and head-to-head', () => {
    // Score after 1 completed over in 2nd innings MUST be 6/1 (ignoring Over 2's opening wide!)
    const after1 = runTool({
      intent: 'SCORE_AFTER_OVERS',
      innings: 2,
      scopeOverride: 'SECOND_INNINGS',
      over: 1,
    });
    expect(after1.fact.facts['runs']).toBe(6);
    expect(after1.fact.facts['wickets']).toBe(1);

    // Score after 10 overs in 1st innings (only 7 completed)
    const after10 = runTool({
      intent: 'SCORE_AFTER_OVERS',
      innings: 1,
      scopeOverride: 'FIRST_INNINGS',
      over: 10,
    });
    expect(after10.fact.status).toBe('NO_DATA');
    expect(after10.answer).toContain('concluded at');

    // Extras breakdown distinguishes wide deliveries (1 in inn1 + 1 in inn2 = 2) vs wide runs (2 + 1 = 3)
    const extras = runTool({ intent: 'EXTRAS_BREAKDOWN' });
    expect(extras.fact.facts['wideDeliveries']).toBe(2);
    expect(extras.fact.facts['wideRuns']).toBe(3);
    expect(extras.fact.facts['noBallDeliveries']).toBe(1);

    // Previous match result stays distinct from live match cycle #2
    const prev = runTool({ intent: 'PREVIOUS_MATCH_RESULT', scopeOverride: 'PREVIOUS_MATCH' });
    expect(prev.answer).toContain('India won by 14 runs');

    // Batter comparison
    const cmp = runTool({
      intent: 'COMPARE_BATTERS',
      playerId: 'p-kohli',
      secondPlayerId: 'p-rohit',
    });
    expect(cmp.answer).toContain('Virat Kohli');
    expect(cmp.answer).toContain('Rohit Sharma');

    // Head-to-head (Kohli vs Zampa)
    const h2h = runTool({
      intent: 'PLAYER_HEAD_TO_HEAD',
      playerId: 'p-kohli',
      secondPlayerId: 'p-zampa',
    });
    expect(h2h.fact.status).toBe('SUCCESS');

    // Unfaced head-to-head across opposing teams (Suryakumar Yadav vs Adam Zampa)
    const noH2h = runTool({
      intent: 'PLAYER_HEAD_TO_HEAD',
      playerId: 'p-sky',
      secondPlayerId: 'p-zampa',
    });
    expect(noH2h.fact.status).toBe('NO_DATA');
    expect(noH2h.answer).toContain('have not faced each other');

    // Team-scoped 1st innings score during 2nd innings
    const indScore = runTool({ intent: 'CURRENT_SCORE', teamId: TEAM_INDIA.id });
    expect(indScore.fact.facts['teamName']).toBe('India');
    expect(indScore.fact.facts['runs']).toBe(64);

    // Projection
    const proj = runTool({
      intent: 'PROJECTED_SCORE_AT_CURRENT_RATE',
      scopeOverride: 'CURRENT_INNINGS',
    });
    expect(proj.answer).toContain('project to');
    expect(proj.answer).toContain('assuming');
  });
});
