import type { CommentaryFacts } from './commentary.types.js';

function appendShotMetadata(base: string, facts: CommentaryFacts): string {
  const parts: string[] = [base];
  if (facts.shotType && facts.shotDirection) {
    parts.push(
      `with a ${facts.shotType.toLowerCase()} towards ${facts.shotDirection.toLowerCase()}`,
    );
  } else if (facts.shotDirection) {
    parts.push(`towards ${facts.shotDirection.toLowerCase()}`);
  } else if (facts.shotType) {
    parts.push(`with a ${facts.shotType.toLowerCase()}`);
  }
  return parts.join(' ');
}

function formatWicketFallback(facts: CommentaryFacts): string {
  const victim = facts.dismissedPlayer ?? facts.batsman;
  const runSuffix =
    facts.completedRunningRuns > 0
      ? ` after ${facts.completedRunningRuns} run${facts.completedRunningRuns === 1 ? '' : 's'}`
      : '';

  switch (facts.wicketType) {
    case 'BOWLED':
      return `OUT! ${victim} is bowled by ${facts.bowler}.`;
    case 'CAUGHT':
      return facts.fielder
        ? `OUT! ${victim} is caught by ${facts.fielder} off ${facts.bowler}.`
        : `OUT! ${victim} is caught off ${facts.bowler}.`;
    case 'LBW':
      return `OUT! ${victim} is lbw to ${facts.bowler}.`;
    case 'RUN_OUT':
      return facts.fielder
        ? `RUN OUT! ${victim} is dismissed by ${facts.fielder}${runSuffix}.`
        : `RUN OUT! ${victim} is dismissed${runSuffix}.`;
    case 'STUMPED':
      return facts.fielder
        ? `OUT! ${victim} is stumped by ${facts.fielder} off ${facts.bowler}.`
        : `OUT! ${victim} is stumped off ${facts.bowler}.`;
    case 'HIT_WICKET':
      return `OUT! ${victim} is dismissed hit wicket off ${facts.bowler}.`;
    default:
      return `OUT! ${victim} is dismissed${runSuffix}.`;
  }
}

/**
 * Produces a concise, strictly factual TEMPLATE fallback line using ONLY verified stored fields.
 * Never fabricates missing shot metadata or fielder names and must always carry source = 'template'.
 */
export function generateFallbackCommentary(facts: CommentaryFacts): string {
  if (facts.isWicket) {
    const wicketLine = formatWicketFallback(facts);
    if (facts.wideRuns > 0) {
      return `Wide ball and ${wicketLine}`;
    }
    if (facts.noBallRuns > 0) {
      return `No-ball and ${wicketLine}`;
    }
    return wicketLine;
  }

  // Extras and compound outcomes
  if (facts.noBallRuns > 0) {
    if (facts.boundaryType === 'SIX') {
      return `NO-BALL! ${facts.batsman} hits ${facts.bowler} for six, ${facts.totalRuns} runs added.`;
    }
    if (facts.boundaryType === 'FOUR') {
      return `NO-BALL! ${facts.batsman} adds four runs off the bat, ${facts.totalRuns} runs in total.`;
    }
    if (facts.runsOffBat > 0) {
      return `No-ball from ${facts.bowler}, ${facts.batsman} adds ${facts.runsOffBat} run${facts.runsOffBat === 1 ? '' : 's'} (${facts.totalRuns} total).`;
    }
    if (facts.byeRuns > 0) {
      return `No-ball from ${facts.bowler} with ${facts.byeRuns} bye${facts.byeRuns === 1 ? '' : 's'}, ${facts.totalRuns} total.`;
    }
    if (facts.legByeRuns > 0) {
      return `No-ball from ${facts.bowler} with ${facts.legByeRuns} leg-bye${facts.legByeRuns === 1 ? '' : 's'}, ${facts.totalRuns} total.`;
    }
    return `No-ball bowled by ${facts.bowler}, one extra run added.`;
  }

  if (facts.wideRuns > 0) {
    return facts.wideRuns === 1
      ? `Wide from ${facts.bowler}, one extra run added.`
      : `Wide from ${facts.bowler}, ${facts.wideRuns} extra runs added.`;
  }

  if (facts.legByeRuns > 0) {
    return `${facts.legByeRuns} leg-bye${facts.legByeRuns === 1 ? '' : 's'} taken from ${facts.bowler}'s delivery.`;
  }

  if (facts.byeRuns > 0) {
    return `${facts.byeRuns} bye${facts.byeRuns === 1 ? '' : 's'} taken past the wicket from ${facts.bowler}.`;
  }

  // Ordinary & free-hit legal bat outcomes
  const freeHitPrefix = facts.isFreeHit ? 'Free hit: ' : '';

  if (facts.boundaryType === 'SIX') {
    const core = facts.shotDirection
      ? `SIX! ${facts.batsman} clears ${facts.shotDirection.toLowerCase()} off ${facts.bowler}.`
      : `SIX! ${facts.batsman} clears the boundary off ${facts.bowler}.`;
    return facts.isFreeHit ? `${core} Free hit punished.` : core;
  }

  if (facts.boundaryType === 'FOUR') {
    const core = `${freeHitPrefix}FOUR! ${appendShotMetadata(`${facts.batsman} finds the boundary off ${facts.bowler}`, facts)}.`;
    return core;
  }

  if (facts.runsOffBat === 0) {
    return `${freeHitPrefix}${facts.bowler} to ${facts.batsman}, no run.`;
  }
  if (facts.runsOffBat === 1) {
    return `${freeHitPrefix}${facts.batsman} takes a single off ${facts.bowler}.`;
  }
  if (facts.runsOffBat === 2) {
    return `${freeHitPrefix}${facts.batsman} picks up two runs off ${facts.bowler}.`;
  }
  if (facts.runsOffBat === 3) {
    return `${freeHitPrefix}${facts.batsman} runs three off ${facts.bowler}.`;
  }

  // Non-boundary 4+ running runs
  return `${freeHitPrefix}${facts.batsman} runs ${facts.runsOffBat} off ${facts.bowler}.`;
}
