import type { CommentaryFacts, CommentaryStyle } from './commentary.types.js';

function hashIdentifier(value: string): number {
  let hash = 0;
  for (let i = 0; i < value.length; i += 1) {
    hash = (hash * 31 + value.charCodeAt(i)) >>> 0;
  }
  return hash;
}

export function selectCommentaryStyle(facts: CommentaryFacts): CommentaryStyle {
  if (facts.isWicket) {
    return 'wicket_emphasis';
  }
  if (facts.boundaryType === 'FOUR' || facts.boundaryType === 'SIX') {
    return hashIdentifier(facts.ballId) % 2 === 0 ? 'boundary_emphasis' : 'energetic';
  }

  const ordinaryStyles: readonly CommentaryStyle[] = ['concise', 'traditional', 'calm'];
  return ordinaryStyles[hashIdentifier(facts.ballId) % ordinaryStyles.length] ?? 'concise';
}
