import {
  GroqAskClassifier,
  loadAiConfigFromEnv,
  type AskClassifierContextHint,
} from '@krikbuzz/ai';
import {
  findMatchSnapshotSeq,
  loadMatchAskSnapshot,
  type AskMatchSnapshot,
  type AskSnapshotPlayer,
  type AskSnapshotTeam,
} from '@krikbuzz/database';
import type { AskClarificationOption, AskStructuredIntent } from '@krikbuzz/shared';
import { getEnv } from '../../config/env.js';
import { logger } from '../../config/logger.js';
import { AppError } from '../../utils/AppError.js';
import { logAskQueryAsync } from '../../utils/admin-telemetry.js';
import { AskDisabledError } from './ask.errors.js';
import { askMetrics, type AskMetricsCollector } from './ask.metrics.js';
import type { AskContextData, AskExecutionResult, VerifiedFactPayload } from './ask.types.js';
import { AskCacheService } from './cache/ask-cache.js';
import { AskConversationContextStore } from './context/conversation-context.js';
import { checkPlayerTeamPremiseMismatch, resolvePlayerEntity } from './entities/player-resolver.js';
import { resolveFollowUpReferences } from './entities/reference-resolver.js';
import { resolveMatchScope } from './entities/scope-resolver.js';
import { resolveTeamEntity } from './entities/team-resolver.js';
import { buildDeterministicAnswer } from './grounding/answer-builder.js';
import { buildAskEvidence, buildFollowUpSuggestions } from './grounding/evidence-builder.js';
import { validateRenderedAnswer } from './grounding/fact-validator.js';
import { buildRefusalAnswer, classifyRefusalCategory } from './grounding/refusal-builder.js';
import { AskIntentClassifierService } from './intent/intent-classifier.js';
import { normalizeQuestionInput } from './intent/intent-normalizer.js';
import { executeAllowlistedTool } from './tools/tool-registry.js';
import { buildPlayerNameMap, buildTeamMap } from './tools/tool-helpers.js';

export interface AskSnapshotLoader {
  findMatchSnapshotSeq(
    matchId: string,
  ): Promise<{ id: string; currentSeq: number; currentCycleId: string | null } | null>;
  loadMatchAskSnapshot(params: {
    matchId: string;
    targetCycleScope: 'CURRENT_CYCLE' | 'PREVIOUS_CYCLE';
  }): Promise<AskMatchSnapshot | null>;
}

const defaultSnapshotLoader: AskSnapshotLoader = {
  findMatchSnapshotSeq: (matchId) => findMatchSnapshotSeq(matchId),
  loadMatchAskSnapshot: (params) => loadMatchAskSnapshot(params),
};

export interface AskMatchServiceOptions {
  classifier?: GroqAskClassifier;
  cache?: AskCacheService;
  contextStore?: AskConversationContextStore;
  snapshotLoader?: AskSnapshotLoader;
  metrics?: AskMetricsCollector;
  enabled?: boolean;
}

export class AskMatchService {
  private readonly classifierService: AskIntentClassifierService;
  private readonly cache: AskCacheService;
  private readonly contextStore: AskConversationContextStore;
  private readonly snapshotLoader: AskSnapshotLoader;
  private readonly metrics: AskMetricsCollector;
  private readonly enabledOverride: boolean | undefined;

  constructor(options: AskMatchServiceOptions = {}) {
    const env = getEnv();
    const aiCfg = loadAiConfigFromEnv();
    const groqClassifier =
      options.classifier ??
      new GroqAskClassifier({
        apiKey: aiCfg.apiKey,
        model: env.GROQ_QA_MODEL,
        timeoutMs: env.ASK_PROVIDER_TIMEOUT_MS,
        maxRetries: env.ASK_MAX_RETRIES,
        maxConcurrency: env.ASK_MAX_CONCURRENCY,
      });

    this.metrics = options.metrics ?? askMetrics;
    this.cache = options.cache ?? new AskCacheService();
    this.contextStore = options.contextStore ?? new AskConversationContextStore();
    this.snapshotLoader = options.snapshotLoader ?? defaultSnapshotLoader;
    this.enabledOverride = options.enabled;
    this.classifierService = new AskIntentClassifierService({
      classifier: groqClassifier,
      cache: this.cache,
      metrics: this.metrics,
    });
  }

  private buildClarificationFact(params: {
    snapshot: AskMatchSnapshot;
    intent: AskStructuredIntent;
    message: string;
    options?: AskClarificationOption[];
  }): VerifiedFactPayload {
    return {
      status: 'AMBIGUOUS',
      answerType: 'clarification',
      intent: params.intent.intent,
      matchId: params.snapshot.matchId,
      cycle: params.snapshot.cycle?.cycleNumber ?? 1,
      snapshotSeq: params.snapshot.currentSeq,
      scope: params.intent.scope,
      scopeLabel: 'Clarification required',
      statisticLabel: 'Clarification required',
      language: params.intent.language,
      facts: {},
      allowedNumbers: [],
      allowedEntities: [],
      clarificationMessage: params.message,
      clarificationOptions: params.options,
      updatedAt: params.snapshot.updatedAt.toISOString(),
    };
  }

  private buildNoDataEntityFact(params: {
    snapshot: AskMatchSnapshot;
    intent: AskStructuredIntent;
    message: string;
  }): VerifiedFactPayload {
    return {
      status: 'NO_DATA',
      answerType: 'no_data',
      intent: params.intent.intent,
      matchId: params.snapshot.matchId,
      cycle: params.snapshot.cycle?.cycleNumber ?? 1,
      snapshotSeq: params.snapshot.currentSeq,
      scope: params.intent.scope,
      scopeLabel: 'This match',
      statisticLabel: 'Entity check',
      language: params.intent.language,
      facts: {},
      allowedNumbers: [],
      allowedEntities: [],
      noDataMessage: params.message,
      updatedAt: params.snapshot.updatedAt.toISOString(),
    };
  }

  public async clearConversation(params: {
    conversationId: string;
    ownerKey: string;
  }): Promise<boolean> {
    return this.contextStore.clearContext(params);
  }

  public async askQuestion(params: {
    matchId: string;
    question: string;
    ownerKey: string;
    conversationId?: string;
    includeEvidence: boolean;
  }): Promise<AskExecutionResult> {
    const startedAt = Date.now();
    this.metrics.recordQuestionStart();

    const env = getEnv();
    const isEnabled = this.enabledOverride ?? env.ASK_ENABLED;
    if (!isEnabled) {
      throw new AskDisabledError();
    }

    // 1. Validate match exists quickly before running LLM classification
    const matchHead = await this.snapshotLoader.findMatchSnapshotSeq(params.matchId);
    if (!matchHead) {
      throw new AppError(404, 'MATCH_NOT_FOUND', `Match "${params.matchId}" not found`);
    }

    // 2. Load validated conversational context if client supplied conversationId (otherwise stateless)
    const activeConversationId =
      params.conversationId ??
      (params.includeEvidence ? this.contextStore.createConversationId() : undefined);

    let existingContext: AskContextData | null = null;
    if (params.conversationId) {
      existingContext = await this.contextStore.getContext({
        conversationId: params.conversationId,
        ownerKey: params.ownerKey,
        matchId: params.matchId,
      });
    }

    const normalized = normalizeQuestionInput(params.question);

    const contextHint: AskClassifierContextHint | null = existingContext
      ? {
          lastPlayerName: existingContext.lastPlayerName,
          lastSecondPlayerName: existingContext.lastSecondPlayerName,
          lastTeamName: existingContext.lastTeamName,
          lastInnings: existingContext.lastInnings,
          lastOver: existingContext.lastOver,
          lastIntent: existingContext.lastIntent,
        }
      : null;

    // 3. Classify intent using Groq (or security guard / deterministic fallback) OUTSIDE any DB transaction
    const classification = await this.classifierService.classify({
      normalized,
      context: contextHint,
    });

    // 4. Short-circuit guaranteed prompt-injection / domain-unsupported questions cleanly
    if (classification.structuredIntent.intent === 'UNSUPPORTED') {
      const refusalCat = classifyRefusalCategory(normalized.lowerText);
      const refusalAnswer = buildRefusalAnswer(refusalCat);
      const unsupportedLatency = Date.now() - startedAt;
      this.metrics.recordOutcome({
        kind: 'unsupported',
        verified: true,
        latencyMs: unsupportedLatency,
      });
      logAskQueryAsync({
        matchId: params.matchId,
        intent: 'UNSUPPORTED',
        status: 'UNSUPPORTED',
        source: classification.source === 'groq' ? 'GROQ' : 'FALLBACK',
        latencyMs: unsupportedLatency,
      });

      if (!params.includeEvidence) {
        return { answer: refusalAnswer };
      }
      const fallbackFact: VerifiedFactPayload = {
        status: 'UNSUPPORTED',
        answerType: 'refusal',
        intent: 'UNSUPPORTED',
        matchId: params.matchId,
        cycle: 0,
        snapshotSeq: matchHead.currentSeq,
        scope: 'CURRENT_MATCH',
        scopeLabel: 'Match data boundary',
        statisticLabel: 'Unsupported request',
        language: classification.structuredIntent.language,
        facts: {},
        allowedNumbers: [],
        allowedEntities: [],
        refusalCategory: refusalCat,
        updatedAt: new Date().toISOString(),
      };
      return {
        answer: refusalAnswer,
        conversationId: activeConversationId,
        evidence: buildAskEvidence(fallbackFact, classification.source),
        followUpSuggestions: buildFollowUpSuggestions(fallbackFact),
      };
    }

    // 5. Capture fresh post-LLM consistent snapshot (REPEATABLE READ)
    const targetCycleScope =
      classification.structuredIntent.scope === 'PREVIOUS_MATCH' ||
      classification.structuredIntent.intent === 'PREVIOUS_MATCH_RESULT'
        ? 'PREVIOUS_CYCLE'
        : 'CURRENT_CYCLE';

    const snapshot = await this.snapshotLoader.loadMatchAskSnapshot({
      matchId: params.matchId,
      targetCycleScope,
    });
    if (!snapshot) {
      throw new AppError(404, 'MATCH_NOT_FOUND', `Match "${params.matchId}" not found`);
    }

    // 6. Resolve conversational follow-up pronouns strictly against active cycle number
    const refOutcome = resolveFollowUpReferences({
      structuredIntent: classification.structuredIntent,
      normalized,
      context: existingContext,
      currentCycleNumber: snapshot.cycle?.cycleNumber ?? null,
    });

    const structuredIntent = refOutcome.intent;

    // 7. Check snapshot-keyed Redis Answer Cache (seq-exact, cycle-exact, language-exact)
    const entityCacheSignature = `${structuredIntent.player ?? ''}|${structuredIntent.secondPlayer ?? ''}|${structuredIntent.team ?? ''}|${structuredIntent.innings ?? ''}|${structuredIntent.over ?? ''}|${structuredIntent.count ?? ''}|${structuredIntent.wicketNumber ?? ''}|${structuredIntent.comparisonValue ?? ''}`;
    const answerCacheKey = this.cache.buildAnswerCacheKey({
      matchId: snapshot.matchId,
      cycle: snapshot.cycle?.cycleNumber ?? 0,
      snapshotSeq: snapshot.currentSeq,
      intent: structuredIntent.intent,
      entityKey: entityCacheSignature.toLowerCase(),
      scope: structuredIntent.scope,
      language: structuredIntent.language,
    });

    if (!refOutcome.clarificationNeeded && params.includeEvidence === false) {
      const cachedAnswer = await this.cache.getCachedAnswer(answerCacheKey);
      if (cachedAnswer) {
        this.metrics.recordAnswerCacheHit();
        return { answer: cachedAnswer.answer };
      }
    }

    // 8. Execute Entity & Scope Resolution and Allowlisted Statistical Tools
    let verifiedFact: VerifiedFactPayload;
    if (refOutcome.clarificationNeeded) {
      verifiedFact = this.buildClarificationFact({
        snapshot,
        intent: structuredIntent,
        message: refOutcome.clarificationNeeded.message,
      });
    } else {
      const teams: [AskSnapshotTeam, AskSnapshotTeam] = [snapshot.teamA, snapshot.teamB];
      const teamRes = resolveTeamEntity(structuredIntent.team, teams);

      if (teamRes.status === 'NOT_IN_MATCH') {
        this.metrics.recordEntityResolutionFailure();
        verifiedFact = this.buildNoDataEntityFact({
          snapshot,
          intent: structuredIntent,
          message: `I couldn't find ${teamRes.requested} in this match (${snapshot.teamA.name} vs ${snapshot.teamB.name}).`,
        });
      } else {
        const resolvedTeam = teamRes.status === 'FOUND' ? teamRes.team : null;
        const players = snapshot.cycle?.players ?? [];
        const p1Res = resolvePlayerEntity(structuredIntent.player, players);
        const p2Res = resolvePlayerEntity(structuredIntent.secondPlayer, players);

        let entityFailureFact: VerifiedFactPayload | null = null;
        if (p1Res.status === 'AMBIGUOUS') {
          this.metrics.recordEntityResolutionFailure();
          entityFailureFact = this.buildClarificationFact({
            snapshot,
            intent: structuredIntent,
            message: `Multiple players matched "${p1Res.requested}": ${p1Res.candidates.map((c) => c.name).join(' or ')}. Which player do you mean?`,
            options: p1Res.candidates.map((c) => ({
              kind: 'player',
              label: c.name,
              suggestedQuestion: normalized.trimmed.replace(p1Res.requested, c.name),
            })),
          });
        } else if (p1Res.status === 'NOT_FOUND') {
          this.metrics.recordEntityResolutionFailure();
          const suggestionSuffix =
            p1Res.suggestions.length > 0
              ? ` Did you mean ${p1Res.suggestions.map((s) => s.name).join(' or ')}?`
              : '';
          entityFailureFact = this.buildNoDataEntityFact({
            snapshot,
            intent: structuredIntent,
            message: `I couldn't find "${p1Res.requested}" in this match's playing XIs.${suggestionSuffix}`,
          });
        } else if (p2Res.status === 'AMBIGUOUS') {
          this.metrics.recordEntityResolutionFailure();
          entityFailureFact = this.buildClarificationFact({
            snapshot,
            intent: structuredIntent,
            message: `Multiple players matched "${p2Res.requested}": ${p2Res.candidates.map((c) => c.name).join(' or ')}. Which player do you mean?`,
            options: p2Res.candidates.map((c) => ({
              kind: 'player',
              label: c.name,
              suggestedQuestion: normalized.trimmed.replace(p2Res.requested, c.name),
            })),
          });
        } else if (p2Res.status === 'NOT_FOUND') {
          this.metrics.recordEntityResolutionFailure();
          entityFailureFact = this.buildNoDataEntityFact({
            snapshot,
            intent: structuredIntent,
            message: `I couldn't find "${p2Res.requested}" in this match's playing XIs.`,
          });
        }

        let resolvedPlayer: AskSnapshotPlayer | null =
          p1Res.status === 'FOUND' ? p1Res.player : null;
        const resolvedSecondPlayer: AskSnapshotPlayer | null =
          p2Res.status === 'FOUND' ? p2Res.player : null;

        if (!entityFailureFact && resolvedPlayer && resolvedTeam) {
          const premise = checkPlayerTeamPremiseMismatch({
            player: resolvedPlayer,
            team: resolvedTeam,
            teams,
          });
          if (premise.mismatch) {
            entityFailureFact = this.buildClarificationFact({
              snapshot,
              intent: structuredIntent,
              message: `${resolvedPlayer.name} plays for ${premise.actualTeam.name}, not ${resolvedTeam.name}, in this match.`,
              options: [
                {
                  kind: 'player',
                  label: `${resolvedPlayer.name}'s stats`,
                  suggestedQuestion: `How many runs has ${resolvedPlayer.name} scored?`,
                },
              ],
            });
            resolvedPlayer = null;
          }
        }

        if (entityFailureFact) {
          verifiedFact = entityFailureFact;
        } else {
          const scope = resolveMatchScope({
            snapshot,
            structuredIntent,
            resolvedTeam,
          });
          try {
            verifiedFact = executeAllowlistedTool({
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
          } catch (err) {
            this.metrics.recordDatabaseToolFailure();
            logger.error({ err, intent: structuredIntent.intent }, 'Ask statistical tool failed');
            throw new AppError(
              503,
              'ASK_SERVICE_UNAVAILABLE',
              'Unable to compute verified match statistics at this moment.',
            );
          }
        }
      }
    }

    // 9. Deterministic Answer Construction + Numerical Guardrails
    const candidateAnswer = buildDeterministicAnswer(verifiedFact);
    const guardrail = validateRenderedAnswer(candidateAnswer, verifiedFact);
    let finalAnswer = candidateAnswer;

    if (!guardrail.valid) {
      this.metrics.recordNumericalValidationFailure();
      logger.warn(
        { reason: guardrail.reason, intent: verifiedFact.intent, seq: verifiedFact.snapshotSeq },
        'Ask numerical validation rejected generated answer',
      );
      finalAnswer =
        'I encountered a data verification issue answering that question right now. Please try again.';
    }

    // 10. Persist minimal structured context (names/cycle/intent ONLY, zero stats)
    if (activeConversationId && snapshot.cycle && guardrail.valid) {
      await this.contextStore.saveContext({
        conversationId: activeConversationId,
        matchId: snapshot.matchId,
        cycleNumber: snapshot.cycle.cycleNumber,
        lastPlayerId: verifiedFact.contextUpdate?.playerId ?? existingContext?.lastPlayerId ?? null,
        lastPlayerName:
          verifiedFact.contextUpdate?.playerName ?? existingContext?.lastPlayerName ?? null,
        lastSecondPlayerId: verifiedFact.contextUpdate?.secondPlayerId ?? null,
        lastSecondPlayerName: verifiedFact.contextUpdate?.secondPlayerName ?? null,
        lastTeamId: verifiedFact.contextUpdate?.teamId ?? existingContext?.lastTeamId ?? null,
        lastTeamName: verifiedFact.contextUpdate?.teamName ?? existingContext?.lastTeamName ?? null,
        lastInnings: verifiedFact.contextUpdate?.innings ?? existingContext?.lastInnings ?? null,
        lastOver: verifiedFact.contextUpdate?.over ?? existingContext?.lastOver ?? null,
        lastIntent: verifiedFact.intent,
        lastQuestionHadJointLeaders: Boolean(verifiedFact.contextUpdate?.jointLeaders),
        ownerKey: params.ownerKey,
        updatedAt: new Date().toISOString(),
      });
    }

    const latencyMs = Date.now() - startedAt;
    this.metrics.recordOutcome({
      kind:
        verifiedFact.status === 'UNSUPPORTED'
          ? 'unsupported'
          : verifiedFact.status === 'AMBIGUOUS'
            ? 'clarification'
            : 'supported',
      verified: guardrail.valid && verifiedFact.status === 'SUCCESS',
      latencyMs,
    });
    logAskQueryAsync({
      matchId: params.matchId,
      intent: verifiedFact.intent,
      status: !guardrail.valid
        ? 'GUARDRAIL_FAILED'
        : verifiedFact.status === 'UNSUPPORTED'
          ? 'UNSUPPORTED'
          : verifiedFact.status === 'AMBIGUOUS'
            ? 'CLARIFICATION'
            : 'ANSWERED',
      source: classification.source === 'groq' ? 'GROQ' : 'FALLBACK',
      latencyMs,
    });

    if (guardrail.valid && verifiedFact.status === 'SUCCESS') {
      await this.cache.setCachedAnswer(answerCacheKey, { answer: finalAnswer });
    }

    if (!params.includeEvidence) {
      return { answer: finalAnswer };
    }

    return {
      answer: finalAnswer,
      conversationId: activeConversationId,
      evidence: buildAskEvidence(verifiedFact, classification.source),
      followUpSuggestions:
        verifiedFact.followUpSuggestions ?? buildFollowUpSuggestions(verifiedFact),
      clarificationOptions: verifiedFact.clarificationOptions,
    };
  }
}

export const askMatchService = new AskMatchService();
