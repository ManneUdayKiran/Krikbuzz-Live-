import type { AskLanguage } from '@krikbuzz/shared';
import type { VerifiedFactPayload } from '../ask.types.js';
import { buildRefusalAnswer } from './refusal-builder.js';

function plural(count: number, singular: string, pluralForm = `${singular}s`): string {
  return count === 1 ? singular : pluralForm;
}

function fmt2(value: number): string {
  return Number.isInteger(value) ? `${value}.00` : value.toFixed(2);
}

function formatNameList(names: string[]): string {
  if (names.length === 0) return '';
  if (names.length === 1) return names[0]!;
  if (names.length === 2) return `${names[0]} and ${names[1]}`;
  return `${names.slice(0, -1).join(', ')}, and ${names[names.length - 1]}`;
}

function renderTopScorerLocalized(
  language: AskLanguage,
  leaderNames: string[],
  runs: number,
  joint: boolean,
): string | null {
  if (joint) {
    return null;
  }
  const name = leaderNames[0]!;
  switch (language) {
    case 'hi':
      return `${name} ने इस मैच में सबसे ज़्यादा ${runs} रन बनाए हैं।`;
    case 'hinglish':
      return `${name} top scorer hain jinhone ${runs} ${plural(runs, 'run')} banaye hain.`;
    case 'te':
      return `ఈ మ్యాచ్‌లో ${name} అత్యధికంగా ${runs} పరుగులు చేశారు.`;
    case 'tenglish':
      return `Ee match lo ${name} top scorer ga ${runs} runs chesaru.`;
    default:
      return null;
  }
}

function renderRunsRequiredLocalized(
  language: AskLanguage,
  teamName: string,
  remainingRuns: number,
  remainingBalls: number,
): string | null {
  switch (language) {
    case 'hi':
      return `${teamName} को जीतने के लिए ${remainingBalls} गेंदों में ${remainingRuns} रन चाहिए।`;
    case 'hinglish':
      return `${teamName} ko jeetne ke liye ${remainingBalls} ${plural(remainingBalls, 'ball')} mein ${remainingRuns} ${plural(remainingRuns, 'run')} chahiye.`;
    case 'te':
      return `${teamName} గెలవడానికి ${remainingBalls} బంతుల్లో ${remainingRuns} పరుగులు కావాలి.`;
    case 'tenglish':
      return `${teamName} gelavadaniki ${remainingBalls} balls lo ${remainingRuns} runs kavali.`;
    default:
      return null;
  }
}

export function buildDeterministicAnswer(fact: VerifiedFactPayload): string {
  if (fact.status === 'UNSUPPORTED' || fact.answerType === 'refusal') {
    return buildRefusalAnswer(fact.refusalCategory);
  }
  if (fact.status === 'AMBIGUOUS' || fact.answerType === 'clarification') {
    return (
      fact.clarificationMessage ??
      'Could you clarify which player, team, or innings you are asking about?'
    );
  }
  if (fact.status === 'NO_DATA' || fact.answerType === 'no_data') {
    return fact.noDataMessage ?? 'No recorded match data is available yet for that statistic.';
  }

  const f = fact.facts;

  switch (fact.intent) {
    case 'CURRENT_SCORE': {
      const teamName = String(f['teamName']);
      const runs = Number(f['runs']);
      const wickets = Number(f['wickets']);
      const overs = String(f['overs']);
      const crr = Number(f['runRate']);
      return `${teamName} are ${runs}/${wickets} after ${overs} overs, with a current run rate of ${fmt2(crr)}.`;
    }

    case 'CURRENT_BATTERS': {
      const striker = f['striker'] as { name: string; runs: number; ballsFaced: number } | null;
      const nonStriker = f['nonStriker'] as {
        name: string;
        runs: number;
        ballsFaced: number;
      } | null;
      const parts: string[] = [];
      if (striker) {
        parts.push(
          `${striker.name}* is on ${striker.runs} off ${striker.ballsFaced} ${plural(striker.ballsFaced, 'ball')}`,
        );
      }
      if (nonStriker) {
        parts.push(
          `${nonStriker.name} is on ${nonStriker.runs} off ${nonStriker.ballsFaced} ${plural(nonStriker.ballsFaced, 'ball')}`,
        );
      }
      return `At the crease: ${parts.join(' and ')}.`;
    }

    case 'CURRENT_BOWLER': {
      const name = String(f['name']);
      const overs = String(f['overs']);
      const runsConceded = Number(f['runsConceded']);
      const wickets = Number(f['wickets']);
      const economy = Number(f['economy']);
      return `${name} is currently bowling with figures of ${wickets}/${runsConceded} in ${overs} overs (economy ${fmt2(economy)}).`;
    }

    case 'CURRENT_RUN_RATE': {
      const teamName = String(f['teamName']);
      const rr = Number(f['runRate']);
      const runs = Number(f['runs']);
      const overs = String(f['overs']);
      return `${teamName}'s current run rate is ${fmt2(rr)} (${runs} runs in ${overs} overs).`;
    }

    case 'OVERS_COMPLETED': {
      const teamName = String(f['teamName']);
      const overs = String(f['overs']);
      const remainingBalls = Number(f['remainingBalls']);
      return `${teamName} have completed ${overs} overs, with ${remainingBalls} legal ${plural(remainingBalls, 'ball')} remaining.`;
    }

    case 'BALLS_REMAINING': {
      const teamName = String(f['teamName']);
      const remainingBalls = Number(f['remainingBalls']);
      return `${teamName} have ${remainingBalls} legal ${plural(remainingBalls, 'ball')} remaining in this innings.`;
    }

    case 'TARGET': {
      const teamName = String(f['teamName']);
      const target = Number(f['target']);
      const remainingRuns = Number(f['remainingRuns']);
      return `${teamName} are chasing a target of ${target} runs and need ${remainingRuns} more ${plural(remainingRuns, 'run')}.`;
    }

    case 'RUNS_REQUIRED': {
      const teamName = String(f['teamName']);
      const remainingRuns = Number(f['remainingRuns']);
      const remainingBalls = Number(f['remainingBalls']);
      if (remainingRuns === 0) {
        return `${teamName} have reached the target of ${Number(f['target'])} runs.`;
      }
      const localized = renderRunsRequiredLocalized(
        fact.language,
        teamName,
        remainingRuns,
        remainingBalls,
      );
      if (localized) return localized;
      return `${teamName} need ${remainingRuns} ${plural(remainingRuns, 'run')} from ${remainingBalls} ${plural(remainingBalls, 'ball')}.`;
    }

    case 'REQUIRED_RUN_RATE': {
      const teamName = String(f['teamName']);
      const remainingRuns = Number(f['remainingRuns']);
      const remainingBalls = Number(f['remainingBalls']);
      const rrr = f['requiredRunRate'] as number | null;
      if (rrr === null) {
        return `${teamName} need ${remainingRuns} ${plural(remainingRuns, 'run')} with 0 legal deliveries left.`;
      }
      return `${teamName} need ${remainingRuns} ${plural(remainingRuns, 'run')} from ${remainingBalls} ${plural(remainingBalls, 'ball')} at a required run rate of ${fmt2(rrr)}.`;
    }

    case 'BATTING_TEAM':
      return `${String(f['battingTeam'])} are currently batting against ${String(f['bowlingTeam'])} (${Number(f['runs'])}/${Number(f['wickets'])} in ${String(f['overs'])} overs).`;

    case 'BOWLING_TEAM':
      return `${String(f['bowlingTeam'])} are currently bowling to ${String(f['battingTeam'])}.`;

    case 'CURRENT_INNINGS':
      return `Innings ${Number(f['inningsNumber'])} is currently underway with ${String(f['battingTeam'])} batting at ${Number(f['runs'])}/${Number(f['wickets'])} (${String(f['overs'])} overs).`;

    case 'MATCH_STATUS':
      return `${String(f['battingTeam'])} vs ${String(f['bowlingTeam'])} (Cycle #${Number(f['cycleNumber'])}) is ${String(f['matchStatus']).toLowerCase()}: ${Number(f['runs'])}/${Number(f['wickets'])} in ${String(f['overs'])} overs.`;

    case 'CURRENT_PHASE':
      return `The innings is in the ${String(f['phase']).toLowerCase()} phase (${String(f['overs'])} overs bowled).`;

    case 'MATCH_RESULT':
    case 'PREVIOUS_MATCH_RESULT':
      return `${String(f['resultDescription'])} (Match cycle #${Number(f['cycleNumber'])}).`;

    case 'TOP_SCORER': {
      const leaders = f['leaders'] as Array<{
        name: string;
        runs: number;
        ballsFaced: number;
      }>;
      const joint = Boolean(f['joint']);
      const names = leaders.map((l) => l.name);
      const runs = leaders[0]!.runs;
      const localized = renderTopScorerLocalized(fact.language, names, runs, joint);
      if (localized) return localized;
      if (joint) {
        return `${formatNameList(names)} are joint top scorers with ${runs} ${plural(runs, 'run')} each in ${fact.scopeLabel}.`;
      }
      const top = leaders[0]!;
      return `${top.name} is the top scorer with ${top.runs} ${plural(top.runs, 'run')} from ${top.ballsFaced} ${plural(top.ballsFaced, 'ball')}.`;
    }

    case 'MOST_SIXES': {
      const leaders = f['leaders'] as Array<{ name: string; sixes: number }>;
      const sixes = Number(f['maxValue']);
      if (f['joint']) {
        return `${formatNameList(leaders.map((l) => l.name))} share the lead with ${sixes} ${plural(sixes, 'six', 'sixes')} each.`;
      }
      return `${leaders[0]!.name} has hit the most sixes (${sixes}).`;
    }

    case 'MOST_FOURS': {
      const leaders = f['leaders'] as Array<{ name: string; fours: number }>;
      const fours = Number(f['maxValue']);
      if (f['joint']) {
        return `${formatNameList(leaders.map((l) => l.name))} share the lead with ${fours} ${plural(fours, 'four')} each.`;
      }
      return `${leaders[0]!.name} has hit the most fours (${fours}).`;
    }

    case 'HIGHEST_STRIKE_RATE': {
      const leaders = f['leaders'] as Array<{
        name: string;
        strikeRate: number;
        runs: number;
        ballsFaced: number;
      }>;
      const sr = Number(f['maxValue']);
      if (f['joint']) {
        return `${formatNameList(leaders.map((l) => l.name))} share the highest strike rate at ${fmt2(sr)}.`;
      }
      const top = leaders[0]!;
      return `${top.name} has the highest strike rate at ${fmt2(top.strikeRate)} (${top.runs} runs off ${top.ballsFaced} ${plural(top.ballsFaced, 'ball')}).`;
    }

    case 'PLAYER_RUNS':
      return `${String(f['name'])} has scored ${Number(f['runs'])} ${plural(Number(f['runs']), 'run')} from ${Number(f['ballsFaced'])} ${plural(Number(f['ballsFaced']), 'ball')}.`;

    case 'PLAYER_BALLS_FACED':
      return `${String(f['name'])} has faced ${Number(f['ballsFaced'])} legal ${plural(Number(f['ballsFaced']), 'ball')} and scored ${Number(f['runs'])} ${plural(Number(f['runs']), 'run')}.`;

    case 'PLAYER_FOURS':
      return `${String(f['name'])} has hit ${Number(f['fours'])} ${plural(Number(f['fours']), 'four')}.`;

    case 'PLAYER_SIXES':
      return `${String(f['name'])} has hit ${Number(f['sixes'])} ${plural(Number(f['sixes']), 'six', 'sixes')}.`;

    case 'PLAYER_STRIKE_RATE':
      return `${String(f['name'])}'s strike rate is ${fmt2(Number(f['strikeRate']))} (${Number(f['runs'])} runs off ${Number(f['ballsFaced'])} ${plural(Number(f['ballsFaced']), 'ball')}).`;

    case 'PLAYER_BATTING_SUMMARY': {
      const statusText = f['isDismissed']
        ? `dismissed (${String(f['dismissalDescription'] ?? 'out')})`
        : 'not out';
      return `${String(f['name'])} scored ${Number(f['runs'])} ${plural(Number(f['runs']), 'run')} off ${Number(f['ballsFaced'])} ${plural(Number(f['ballsFaced']), 'ball')} (${Number(f['fours'])} fours, ${Number(f['sixes'])} sixes, SR ${fmt2(Number(f['strikeRate']))}) and is ${statusText}.`;
    }

    case 'PLAYER_DISMISSAL_STATUS':
      return f['isDismissed']
        ? `${String(f['name'])} is out (${String(f['dismissalDescription'] ?? 'dismissed')}) after scoring ${Number(f['runs'])} runs.`
        : `${String(f['name'])} is currently not out on ${Number(f['runs'])} runs off ${Number(f['ballsFaced'])} ${plural(Number(f['ballsFaced']), 'ball')}.`;

    case 'TOP_WICKET_TAKER': {
      const leaders = f['leaders'] as Array<{
        name: string;
        wickets: number;
        runsConceded: number;
      }>;
      const wkts = Number(f['targetValue']);
      if (f['joint']) {
        return `${formatNameList(leaders.map((l) => l.name))} are joint leading wicket-takers with ${wkts} ${plural(wkts, 'wicket')} each.`;
      }
      const lead = leaders[0]!;
      return `${lead.name} is the leading wicket-taker with ${lead.wickets} ${plural(lead.wickets, 'wicket')} for ${lead.runsConceded} runs.`;
    }

    case 'BEST_ECONOMY': {
      const leaders = f['leaders'] as Array<{ name: string; economy: number; overs: string }>;
      const econ = Number(f['targetValue']);
      if (f['joint']) {
        return `${formatNameList(leaders.map((l) => l.name))} share the best bowling economy at ${fmt2(econ)}.`;
      }
      return `${leaders[0]!.name} has the best economy rate at ${fmt2(econ)} across ${leaders[0]!.overs} overs.`;
    }

    case 'MOST_DOT_BALLS': {
      const leaders = f['leaders'] as Array<{ name: string; dotBalls: number }>;
      const dots = Number(f['targetValue']);
      if (f['joint']) {
        return `${formatNameList(leaders.map((l) => l.name))} share the lead with ${dots} dot ${plural(dots, 'ball')} each.`;
      }
      return `${leaders[0]!.name} has bowled the most dot balls (${dots}).`;
    }

    case 'MOST_RUNS_CONCEDED': {
      const leaders = f['leaders'] as Array<{ name: string; runsConceded: number; overs: string }>;
      const conceded = Number(f['targetValue']);
      if (f['joint']) {
        return `${formatNameList(leaders.map((l) => l.name))} have each conceded ${conceded} runs.`;
      }
      return `${leaders[0]!.name} has conceded the most runs (${conceded} in ${leaders[0]!.overs} overs).`;
    }

    case 'PLAYER_WICKETS':
      return `${String(f['name'])} has taken ${Number(f['wickets'])} ${plural(Number(f['wickets']), 'wicket')} in ${String(f['overs'])} overs.`;

    case 'PLAYER_ECONOMY':
      return `${String(f['name'])}'s bowling economy rate is ${fmt2(Number(f['economy']))} (${Number(f['runsConceded'])} runs in ${String(f['overs'])} overs).`;

    case 'PLAYER_OVERS_BOWLED':
      return `${String(f['name'])} has bowled ${String(f['overs'])} overs (${Number(f['legalBalls'])} legal ${plural(Number(f['legalBalls']), 'ball')}).`;

    case 'PLAYER_RUNS_CONCEDED':
      return `${String(f['name'])} has conceded ${Number(f['runsConceded'])} ${plural(Number(f['runsConceded']), 'run')} in ${String(f['overs'])} overs.`;

    case 'PLAYER_DOT_BALLS':
      return `${String(f['name'])} has bowled ${Number(f['dotBalls'])} dot ${plural(Number(f['dotBalls']), 'ball')}.`;

    case 'PLAYER_BOWLING_SUMMARY':
      return `${String(f['name'])} has bowling figures of ${String(f['overs'])} overs, ${Number(f['maidens'])} ${plural(Number(f['maidens']), 'maiden')}, ${Number(f['runsConceded'])} runs, and ${Number(f['wickets'])} ${plural(Number(f['wickets']), 'wicket')} (economy ${fmt2(Number(f['economy']))}).`;

    case 'WICKET_DETAILS': {
      const dismissals = f['dismissals'] as Array<{
        dismissedPlayer: string;
        wicketType: string | null;
      }>;
      const list = dismissals
        .map((d) => `${d.dismissedPlayer} (${d.wicketType ?? 'OUT'})`)
        .join(', ');
      return `${String(f['name'])} has dismissed ${list}.`;
    }

    case 'LAST_BALL':
      return `Last ball (Over ${Number(f['overNumber'])}): ${String(f['summary'])}. Score is ${Number(f['inningsScoreAfter'])}/${Number(f['inningsWicketsAfter'])} (${String(f['oversAfter'])} overs).`;

    case 'LAST_OVER':
      return `In over ${Number(f['overNumber'])} (bowled by ${String(f['bowlerName'])}), ${String(f['teamName'])} scored ${Number(f['runs'])} ${plural(Number(f['runs']), 'run')} and lost ${Number(f['wickets'])} ${plural(Number(f['wickets']), 'wicket')}.`;

    case 'SPECIFIC_OVER':
      return `In over ${Number(f['overNumber'])} (bowled by ${String(f['bowlerName'])}), ${Number(f['runs'])} ${plural(Number(f['runs']), 'run')} came off ${Number(f['legalBalls'])} legal ${plural(Number(f['legalBalls']), 'ball')} with ${Number(f['wickets'])} ${plural(Number(f['wickets']), 'wicket')}.`;

    case 'LAST_N_BALLS':
      return `Across the last ${Number(f['actualCount'])} deliveries, ${Number(f['runs'])} ${plural(Number(f['runs']), 'run')} were scored and ${Number(f['wickets'])} ${plural(Number(f['wickets']), 'wicket')} fell.`;

    case 'LAST_N_OVERS': {
      const actualCount = Number(f['actualCount']);
      const requested = Number(f['requestedCount']);
      const prefix = f['fewerThanRequested']
        ? `Only ${actualCount} completed ${plural(actualCount, 'over')} (${Number(f['startOver'])}-${Number(f['endOver'])}) ${actualCount === 1 ? 'has' : 'have'} been bowled instead of ${requested}: `
        : `Across overs ${Number(f['startOver'])}-${Number(f['endOver'])} (last ${actualCount} completed overs): `;
      return `${prefix}${Number(f['runs'])} ${plural(Number(f['runs']), 'run')} scored and ${Number(f['wickets'])} ${plural(Number(f['wickets']), 'wicket')} lost.`;
    }

    case 'HIGHEST_SCORING_OVER':
    case 'LOWEST_SCORING_OVER': {
      const overs = f['overs'] as Array<{ overNumber: number; runs: number; wickets: number }>;
      const runs = Number(f['runs']);
      const label = fact.intent === 'HIGHEST_SCORING_OVER' ? 'highest' : 'lowest';
      if (f['joint']) {
        const nums = overs.map((o) => `over ${o.overNumber}`);
        return `Overs ${nums.join(' and ')} share the ${label} completed over total with ${runs} ${plural(runs, 'run')} each.`;
      }
      return `Over ${overs[0]!.overNumber} is the ${label} completed over with ${runs} ${plural(runs, 'run')} (${overs[0]!.wickets} ${plural(overs[0]!.wickets, 'wicket')}).`;
    }

    case 'CURRENT_PARTNERSHIP':
      return `${String(f['batter1Name'])} (${Number(f['batter1Runs'])}) and ${String(f['batter2Name'])} (${Number(f['batter2Runs'])}) have added ${Number(f['runs'])} ${plural(Number(f['runs']), 'run')} from ${Number(f['legalBalls'])} legal ${plural(Number(f['legalBalls']), 'ball')}.`;

    case 'TOTAL_BOUNDARIES':
      return `${Number(f['totalBoundaries'])} boundaries have been hit (${Number(f['fours'])} fours and ${Number(f['sixes'])} sixes), yielding ${Number(f['boundaryRuns'])} runs.`;

    case 'TOTAL_FOURS':
      return `${Number(f['fours'])} ${plural(Number(f['fours']), 'four')} have been hit in ${fact.scopeLabel}.`;

    case 'TOTAL_SIXES':
      return `${Number(f['sixes'])} ${plural(Number(f['sixes']), 'six', 'sixes')} have been hit in ${fact.scopeLabel}.`;

    case 'RUNS_FROM_BOUNDARIES':
      return `${Number(f['boundaryRuns'])} runs have come from boundaries (${Number(f['fours'])} fours and ${Number(f['sixes'])} sixes).`;

    case 'BOUNDARY_RUN_PERCENTAGE':
      return `${fmt2(Number(f['percentage']))}% of runs (${Number(f['boundaryRuns'])} of ${Number(f['totalRuns'])}) have come from boundaries.`;

    case 'TOTAL_DOT_BALLS':
      return `${Number(f['dotBalls'])} legal dot ${plural(Number(f['dotBalls']), 'ball')} have been bowled in ${fact.scopeLabel}.`;

    case 'TOTAL_WIDES':
      return `${Number(f['wideDeliveries'])} wide ${plural(Number(f['wideDeliveries']), 'delivery', 'deliveries')} yielded ${Number(f['wideRuns'])} wide ${plural(Number(f['wideRuns']), 'run')}.`;

    case 'TOTAL_NO_BALLS':
      return `${Number(f['noBallDeliveries'])} ${plural(Number(f['noBallDeliveries']), 'no-ball')} occurred, accounting for ${Number(f['noBallPenaltyRuns'])} no-ball extra ${plural(Number(f['noBallPenaltyRuns']), 'run')}.`;

    case 'TOTAL_EXTRAS':
    case 'EXTRAS_BREAKDOWN':
      return `Total extras: ${Number(f['totalExtras'])} runs (${Number(f['wideRuns'])} wides from ${Number(f['wideDeliveries'])} wide ${plural(Number(f['wideDeliveries']), 'delivery', 'deliveries')}, ${Number(f['noBallPenaltyRuns'])} no-balls from ${Number(f['noBallDeliveries'])} no-ball ${plural(Number(f['noBallDeliveries']), 'delivery', 'deliveries')}, ${Number(f['byeRuns'])} byes, ${Number(f['legByeRuns'])} leg-byes).`;

    case 'POWERPLAY_SCORE': {
      const prefix = f['isComplete']
        ? `${String(f['teamName'])}'s 6-over powerplay score is `
        : `${String(f['teamName'])} are currently in the powerplay at `;
      return `${prefix}${Number(f['runs'])}/${Number(f['wickets'])} (${String(f['overs'])} overs).`;
    }

    case 'SCORE_AFTER_OVERS':
      return `After ${Number(f['targetOver'])} completed overs, ${String(f['teamName'])} were ${Number(f['runs'])}/${Number(f['wickets'])}.`;

    case 'FALL_OF_WICKETS': {
      const entries = f['entries'] as Array<{
        wicketNumber: number;
        score: number;
        overs: string;
        dismissedPlayer: string;
      }>;
      const formatted = entries
        .map((e) => `${e.score}/${e.wicketNumber} (${e.dismissedPlayer}, ${e.overs} ov)`)
        .join('; ');
      return `${String(f['teamName'])} fall of wickets: ${formatted}.`;
    }

    case 'SPECIFIC_WICKET': {
      const entry = f['entry'] as {
        wicketNumber: number;
        score: number;
        overs: string;
        dismissedPlayer: string;
      };
      return `Wicket #${entry.wicketNumber} fell at ${entry.score}/${entry.wicketNumber} when ${entry.dismissedPlayer} was dismissed (${entry.overs} overs).`;
    }

    case 'WICKETS_LAST_N_BALLS':
      return `${Number(f['wickets'])} ${plural(Number(f['wickets']), 'wicket')} fell in the last ${Number(f['actualCount'])} deliveries.`;

    case 'COMPARE_BATTERS': {
      const p1 = f['player1'] as {
        name: string;
        runs: number;
        ballsFaced: number;
        strikeRate: number;
        batted: boolean;
      };
      const p2 = f['player2'] as {
        name: string;
        runs: number;
        ballsFaced: number;
        strikeRate: number;
        batted: boolean;
      };
      const diff = Number(f['runsDifference']);
      const p1Text = p1.batted
        ? `${p1.name} has ${p1.runs} runs off ${p1.ballsFaced} balls (SR ${fmt2(p1.strikeRate)})`
        : `${p1.name} has not batted yet`;
      const p2Text = p2.batted
        ? `${p2.name} has ${p2.runs} runs off ${p2.ballsFaced} balls (SR ${fmt2(p2.strikeRate)})`
        : `${p2.name} has not batted yet`;
      const leadText =
        diff === 0
          ? 'They are level on runs.'
          : p1.runs > p2.runs
            ? `${p1.name} has scored ${diff} more ${plural(diff, 'run')}.`
            : `${p2.name} has scored ${diff} more ${plural(diff, 'run')}.`;
      return `${p1Text}, while ${p2Text}. ${leadText}`;
    }

    case 'COMPARE_BOWLERS': {
      const b1 = f['bowler1'] as {
        name: string;
        overs: string;
        wickets: number;
        runsConceded: number;
        economy: number;
        bowled: boolean;
      };
      const b2 = f['bowler2'] as {
        name: string;
        overs: string;
        wickets: number;
        runsConceded: number;
        economy: number;
        bowled: boolean;
      };
      const b1Text = b1.bowled
        ? `${b1.name}: ${b1.wickets}/${b1.runsConceded} in ${b1.overs} overs (econ ${fmt2(b1.economy)})`
        : `${b1.name} has not bowled yet`;
      const b2Text = b2.bowled
        ? `${b2.name}: ${b2.wickets}/${b2.runsConceded} in ${b2.overs} overs (econ ${fmt2(b2.economy)})`
        : `${b2.name} has not bowled yet`;
      return `${b1Text}; ${b2Text}.`;
    }

    case 'COMPARE_TEAM_SCORES': {
      const i1 = f['innings1'] as {
        teamName: string;
        runs: number;
        wickets: number;
        overs: string;
      };
      const i2 = f['innings2'] as {
        teamName: string;
        runs: number;
        wickets: number;
        overs: string;
      };
      const diff = Number(f['runsDifference']);
      return `1st innings: ${i1.teamName} scored ${i1.runs}/${i1.wickets} (${i1.overs} overs). 2nd innings: ${i2.teamName} are ${i2.runs}/${i2.wickets} (${i2.overs} overs), a difference of ${diff} ${plural(diff, 'run')}.`;
    }

    case 'COMPARE_INNINGS_AT_OVER': {
      const overNum = Number(f['targetOver']);
      const t1 = f['team1'] as { name: string; runs: number; wickets: number };
      const t2 = f['team2'] as { name: string; runs: number; wickets: number };
      const diff = Number(f['runsDifference']);
      return `After ${overNum} overs: ${t1.name} were ${t1.runs}/${t1.wickets} and ${t2.name} were ${t2.runs}/${t2.wickets} (difference of ${diff} ${plural(diff, 'run')}).`;
    }

    case 'PLAYER_HEAD_TO_HEAD':
      return `Head-to-head: ${String(f['batterName'])} has scored ${Number(f['runsOffBat'])} ${plural(Number(f['runsOffBat']), 'run')} off ${Number(f['ballsFaced'])} legal ${plural(Number(f['ballsFaced']), 'ball')} against ${String(f['bowlerName'])} (${Number(f['fours'])} fours, ${Number(f['sixes'])} sixes, ${Number(f['dismissals'])} ${plural(Number(f['dismissals']), 'dismissal')}).`;

    case 'VERIFY_PLAYER_RUNS':
    case 'VERIFY_PLAYER_MILESTONE': {
      const name = String(f['name']);
      const actual = Number(f['actualRuns']);
      const balls = Number(f['ballsFaced']);
      const claimed = Number(f['claimedValue']);
      const ok = Boolean(f['verified']);
      return ok
        ? `Yes. ${name} has scored ${actual} ${plural(actual, 'run')} off ${balls} ${plural(balls, 'ball')}, satisfying the ${claimed}-run mark.`
        : `No. ${name} has scored ${actual} ${plural(actual, 'run')} off ${balls} ${plural(balls, 'ball')} (not ${claimed}).`;
    }

    case 'VERIFY_TEAM_SCORE': {
      const teamName = String(f['teamName']);
      const actual = Number(f['actualRuns']);
      const wkts = Number(f['actualWickets']);
      const overs = String(f['overs']);
      const claimed = Number(f['claimedValue']);
      const ok = Boolean(f['verified']);
      return ok
        ? `Yes. ${teamName} are ${actual}/${wkts} in ${overs} overs, meeting ${claimed}.`
        : `No. ${teamName} are currently ${actual}/${wkts} in ${overs} overs, not ${claimed}.`;
    }

    case 'PROJECTED_SCORE_AT_CURRENT_RATE':
      return `At the current run rate of ${fmt2(Number(f['runRate']))}, ${String(f['teamName'])} project to ${Number(f['projectedScore'])} runs after ${Number(f['oversPerInnings'])} overs (assuming the same scoring rate continues from ${Number(f['currentRuns'])} runs).`;

    default:
      return buildRefusalAnswer('UNAVAILABLE_DATA');
  }
}
