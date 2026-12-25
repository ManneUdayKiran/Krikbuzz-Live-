import type { InningsSummaryFacts, SummaryHighlightCandidate } from './summary.types.js';

function plural(n: number, s: string, p = `${s}s`): string {
  return n === 1 ? s : p;
}

/**
 * Generates deterministically ordered, fact-verified highlight candidates for a completed innings
 * and selects exactly three distinct highlights covering batting, bowling, overs/milestones,
 * including edge cases (0 wickets, 1-delivery chase, <1 over completed, joint ties, 0 runs).
 */
export function generateHighlightCandidates(
  facts: InningsSummaryFacts,
): SummaryHighlightCandidate[] {
  const candidates: SummaryHighlightCandidate[] = [];

  // 1. Successful chase or Match result highlight (highest relevance in 2nd innings)
  if (
    facts.inningsNumber === 2 &&
    facts.completionReason === 'TARGET_CHASED' &&
    facts.target !== null
  ) {
    candidates.push({
      candidateId: 'SUCCESSFUL_CHASE',
      category: 'MATCH_RESULT',
      priority: 100,
      defaultText: `${facts.battingTeamName} successfully chased down the target of ${facts.target} in ${facts.overs} overs.`,
      allowedNumbers: [facts.target, Number(facts.overs), facts.runs, facts.wickets],
      allowedEntities: [facts.battingTeamName],
      verifiedFacts: { target: facts.target, overs: facts.overs, runs: facts.runs },
    });
  } else if (facts.inningsNumber === 2 && facts.matchResultDescription) {
    const descNums = (facts.matchResultDescription.match(/\b\d+\b/g) ?? []).map(Number);
    candidates.push({
      candidateId: 'MATCH_RESULT',
      category: 'MATCH_RESULT',
      priority: 95,
      defaultText: `${facts.matchResultDescription} as ${facts.battingTeamName} closed on ${facts.runs}/${facts.wickets}.`,
      allowedNumbers: [facts.runs, facts.wickets, ...descNums],
      allowedEntities: [facts.battingTeamName, facts.bowlingTeamName],
      verifiedFacts: {
        result: facts.matchResultDescription,
        runs: facts.runs,
        wickets: facts.wickets,
      },
    });
  }

  // 2. Top scorer (supports joint leaders and handles 0-run innings cleanly)
  if (facts.topScorers.length > 0 && facts.runs > 0) {
    const first = facts.topScorers[0]!;
    if (facts.topScorers.length === 1) {
      candidates.push({
        candidateId: 'TOP_SCORER',
        category: 'BATTING',
        priority: 90,
        defaultText: `${first.name} top-scored for ${facts.battingTeamName} with ${first.runs} ${plural(first.runs, 'run')} off ${first.ballsFaced} ${plural(first.ballsFaced, 'ball')}.`,
        allowedNumbers: [first.runs, first.ballsFaced, first.fours, first.sixes],
        allowedEntities: [first.name, facts.battingTeamName],
        verifiedFacts: { player: first.name, runs: first.runs, ballsFaced: first.ballsFaced },
      });
    } else {
      const names = facts.topScorers.map((s) => s.name);
      candidates.push({
        candidateId: 'TOP_SCORER',
        category: 'BATTING',
        priority: 90,
        defaultText: `${names.slice(0, 2).join(' and ')} finished as joint top scorers with ${first.runs} ${plural(first.runs, 'run')} each.`,
        allowedNumbers: [first.runs],
        allowedEntities: [...names, facts.battingTeamName],
        verifiedFacts: { joint: true, players: names, runs: first.runs },
      });
    }
  }

  // 3. Leading bowler (only when at least 1 bowler-credited wicket fell; run-outs excluded!)
  if (facts.leadingBowlers.length > 0) {
    const lead = facts.leadingBowlers[0]!;
    if (facts.leadingBowlers.length === 1) {
      candidates.push({
        candidateId: 'LEADING_WICKET_TAKER',
        category: 'BOWLING',
        priority: 85,
        defaultText: `${lead.name} led ${facts.bowlingTeamName}'s attack with ${lead.wickets} ${plural(lead.wickets, 'wicket')} for ${lead.runsConceded} ${plural(lead.runsConceded, 'run')}.`,
        allowedNumbers: [lead.wickets, lead.runsConceded, Number(lead.overs), lead.economy],
        allowedEntities: [lead.name, facts.bowlingTeamName],
        verifiedFacts: {
          player: lead.name,
          wickets: lead.wickets,
          runsConceded: lead.runsConceded,
        },
      });
    } else {
      const names = facts.leadingBowlers.map((b) => b.name);
      candidates.push({
        candidateId: 'LEADING_WICKET_TAKER',
        category: 'BOWLING',
        priority: 85,
        defaultText: `${names.slice(0, 2).join(' and ')} shared the bowling honors with ${lead.wickets} ${plural(lead.wickets, 'wicket')} each.`,
        allowedNumbers: [lead.wickets],
        allowedEntities: [...names, facts.bowlingTeamName],
        verifiedFacts: { joint: true, bowlers: names, wickets: lead.wickets },
      });
    }
  }

  // 4. Highest completed over (only when >= 1 completed over exists)
  if (facts.highestCompletedOvers.length > 0) {
    const topOver = facts.highestCompletedOvers[0]!;
    if (facts.highestCompletedOvers.length === 1) {
      candidates.push({
        candidateId: 'HIGHEST_SCORING_OVER',
        category: 'OVER',
        priority: 80,
        defaultText: `Over ${topOver.overNumber} was the biggest over of the innings, yielding ${topOver.runs} ${plural(topOver.runs, 'run')}.`,
        allowedNumbers: [topOver.overNumber, topOver.runs, topOver.wickets],
        allowedEntities: [facts.battingTeamName],
        verifiedFacts: { overNumber: topOver.overNumber, runs: topOver.runs },
      });
    } else {
      const overNums = facts.highestCompletedOvers.slice(0, 2).map((o) => o.overNumber);
      candidates.push({
        candidateId: 'HIGHEST_SCORING_OVER',
        category: 'OVER',
        priority: 80,
        defaultText: `Overs ${overNums.join(' and ')} shared the highest over return with ${topOver.runs} ${plural(topOver.runs, 'run')} each.`,
        allowedNumbers: [...overNums, topOver.runs],
        allowedEntities: [facts.battingTeamName],
        verifiedFacts: { joint: true, overNumbers: overNums, runs: topOver.runs },
      });
    }
  }

  // 5. Highest verified partnership
  if (facts.highestPartnership && facts.highestPartnership.runs > 0) {
    const p = facts.highestPartnership;
    candidates.push({
      candidateId: 'HIGHEST_PARTNERSHIP',
      category: 'PARTNERSHIP',
      priority: 72,
      defaultText: `${p.batter1Name} and ${p.batter2Name} forged the innings' top partnership of ${p.runs} ${plural(p.runs, 'run')}.`,
      allowedNumbers: [p.runs, p.legalBalls],
      allowedEntities: [p.batter1Name, p.batter2Name],
      verifiedFacts: {
        batter1: p.batter1Name,
        batter2: p.batter2Name,
        runs: p.runs,
      },
    });
  }

  // 6. Powerplay summary when meaningful powerplay deliveries happened
  if (facts.powerplay && facts.legalBalls >= 6) {
    candidates.push({
      candidateId: 'POWERPLAY_PERFORMANCE',
      category: 'TEAM_MILESTONE',
      priority: 65,
      defaultText: `${facts.battingTeamName} posted ${facts.powerplay.runs}/${facts.powerplay.wickets} during the powerplay (${facts.powerplay.overs} overs).`,
      allowedNumbers: [
        facts.powerplay.runs,
        facts.powerplay.wickets,
        Number(facts.powerplay.overs),
      ],
      allowedEntities: [facts.battingTeamName],
      verifiedFacts: {
        powerplayRuns: facts.powerplay.runs,
        powerplayWickets: facts.powerplay.wickets,
      },
    });
  }

  // 7. Boundary contribution
  if (facts.fours + facts.sixes > 0) {
    const boundaryRuns = facts.fours * 4 + facts.sixes * 6;
    candidates.push({
      candidateId: 'BOUNDARY_CONTRIBUTION',
      category: 'TEAM_MILESTONE',
      priority: 60,
      defaultText: `${facts.battingTeamName} struck ${facts.fours} ${plural(facts.fours, 'four')} and ${facts.sixes} ${plural(facts.sixes, 'six', 'sixes')} (${boundaryRuns} boundary runs).`,
      allowedNumbers: [facts.fours, facts.sixes, boundaryRuns],
      allowedEntities: [facts.battingTeamName],
      verifiedFacts: { fours: facts.fours, sixes: facts.sixes, boundaryRuns },
    });
  }

  // 8. Guaranteed distinct verified basic facts for ultra-short / zero-wicket / zero-run edge cases
  candidates.push({
    candidateId: 'FINAL_SCORE',
    category: 'TEAM_MILESTONE',
    priority: 40,
    defaultText: `${facts.battingTeamName} finished their innings on ${facts.runs}/${facts.wickets} at a run rate of ${facts.runRate.toFixed(2)}.`,
    allowedNumbers: [facts.runs, facts.wickets, facts.runRate],
    allowedEntities: [facts.battingTeamName],
    verifiedFacts: { runs: facts.runs, wickets: facts.wickets, runRate: facts.runRate },
  });

  candidates.push({
    candidateId: 'INNINGS_COMPLETION',
    category: 'TEAM_MILESTONE',
    priority: 30,
    defaultText:
      facts.completionReason === 'ALL_OUT'
        ? `${facts.bowlingTeamName} bowled ${facts.battingTeamName} out in ${facts.overs} overs.`
        : facts.inningsNumber === 1 && facts.runs >= 0
          ? `${facts.battingTeamName} set ${facts.bowlingTeamName} a chase target of ${facts.runs + 1} runs.`
          : `${facts.battingTeamName} concluded the innings after ${facts.overs} overs.`,
    allowedNumbers: [Number(facts.overs), ...(facts.inningsNumber === 1 ? [facts.runs + 1] : [])],
    allowedEntities: [facts.battingTeamName, facts.bowlingTeamName],
    verifiedFacts: { reason: facts.completionReason, overs: facts.overs },
  });

  candidates.push({
    candidateId: 'LEGAL_DELIVERIES',
    category: 'TEAM_MILESTONE',
    priority: 20,
    defaultText: `A total of ${facts.legalBalls} legal ${plural(facts.legalBalls, 'delivery', 'deliveries')} were bowled, with ${facts.extras} ${plural(facts.extras, 'extra')} conceded.`,
    allowedNumbers: [facts.legalBalls, facts.extras],
    allowedEntities: [facts.battingTeamName, facts.bowlingTeamName],
    verifiedFacts: { legalBalls: facts.legalBalls, extras: facts.extras },
  });

  return candidates.sort((a, b) => b.priority - a.priority);
}

/**
 * Selects strictly 3 distinct highlight candidates from sorted candidate list,
 * favoring diverse categories when more than 3 exist and always guaranteeing length === 3.
 */
export function selectThreeHighlights(
  facts: InningsSummaryFacts,
): [SummaryHighlightCandidate, SummaryHighlightCandidate, SummaryHighlightCandidate] {
  const candidates = generateHighlightCandidates(facts);
  const selected: SummaryHighlightCandidate[] = [];
  const usedIds = new Set<string>();
  const usedCategories = new Set<string>();

  // Pass 1: maximize category diversity (Batting, Bowling, Over/Partnership/Result)
  for (const cand of candidates) {
    if (selected.length >= 3) break;
    if (!usedCategories.has(cand.category) && !usedIds.has(cand.candidateId)) {
      selected.push(cand);
      usedIds.add(cand.candidateId);
      usedCategories.add(cand.category);
    }
  }

  // Pass 2: fill any remaining slots up to exact count 3 with next highest-priority distinct candidates
  for (const cand of candidates) {
    if (selected.length >= 3) break;
    if (!usedIds.has(cand.candidateId)) {
      selected.push(cand);
      usedIds.add(cand.candidateId);
    }
  }

  return [selected[0]!, selected[1]!, selected[2]!];
}
