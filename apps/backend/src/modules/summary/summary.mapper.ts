import { formatOvers } from '@krikbuzz/cricket-engine';
import type { SummaryQueryRow } from '@krikbuzz/database';
import type { InningsSummaryDto } from '@krikbuzz/shared';

export function toInningsSummaryDto(row: SummaryQueryRow): InningsSummaryDto {
  return {
    matchId: row.matchId,
    cycle: row.cycle,
    innings: row.inningsNumber,
    inningsId: row.inningsId,
    team: row.teamName,
    teamShortName: row.teamShortName,
    bowlingTeam: row.bowlingTeamName,
    score: {
      runs: row.runs,
      wickets: row.wickets,
      overs: formatOvers(row.legalBalls, row.ballsPerOver),
    },
    summary: row.summary,
    highlights: row.highlights,
    source: row.source === 'AI' ? 'ai' : row.source === 'TEMPLATE' ? 'template' : null,
    status: row.status,
    version: row.version,
    sourceSeq: row.sourceSeq,
    model: row.modelName,
    generatedAt: row.generatedAt ? row.generatedAt.toISOString() : null,
  };
}
