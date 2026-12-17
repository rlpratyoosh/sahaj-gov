import type { CivicIntentEntry, ExtractedField } from './types';
import { CIVIC_INTENT_REGISTRY } from './registry';

const STOP_WORDS: ReadonlySet<string> = new Set([
  'enter',
  'select',
  'choose',
  'please',
  'your',
  'the',
  'of',
  'in',
  'for',
  'and',
  'or',
  'no',
  'num',
  'number',
  'code',
  'id',
  'card',
  'details',
  'detail',
  'info',
  'information',
  'field',
  'input',
  'type',
]);

const CONFIDENCE_THRESHOLD = 0.6;

interface ScoreOutcome {
  score: number;
  matchedWords: number;
}

function isProtectedSlash(fullText: string, slashIndex: number): boolean {
  const before = fullText.slice(0, slashIndex);
  const after = fullText.slice(slashIndex + 1);
  if (/\b[sdwc]$/.test(before) && /^o\b/.test(after)) {
    return true;
  }
  return /\b7$/.test(before) && /^12\b/.test(after);
}

// Preserves protected civic idioms (s/o, d/o, w/o, c/o, 7/12) while splitting general slashes into words.
function normalizeText(raw: string): string {
  const lower = raw.toLowerCase();
  const withoutPossessives = lower.replace(/['’]s\b/g, '');
  const withProtectedSlashes = withoutPossessives.replace(
    /\//g,
    (_match, offset: number, full: string) => (isProtectedSlash(full, offset) ? '/' : ' '),
  );
  return withProtectedSlashes.replace(/[^a-z0-9/]+/g, ' ').trim();
}

function escapeRegex(value: string): string {
  return value.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

function getMeaningfulTokens(normalizedText: string): string[] {
  if (!normalizedText) {
    return [];
  }
  const seen = new Set<string>();
  const tokens: string[] = [];
  for (const part of normalizedText.split(' ')) {
    if (part && !STOP_WORDS.has(part) && !seen.has(part)) {
      seen.add(part);
      tokens.push(part);
    }
  }
  return tokens;
}

function scoreWholePhrases(normalizedText: string, keywords: readonly string[]): ScoreOutcome {
  let bestScore = 0;
  let bestWords = 0;

  for (const rawKeyword of keywords) {
    const normKeyword = normalizeText(rawKeyword);
    if (!normKeyword) {
      continue;
    }
    const boundaryPattern = new RegExp(`(?:^|\\s)${escapeRegex(normKeyword)}(?:$|\\s)`);
    if (!boundaryPattern.test(normalizedText)) {
      continue;
    }
    const wordCount = normKeyword.split(' ').length;
    const score = 0.8 + Math.min(0.15, wordCount * 0.05);
    if (score > bestScore || (score === bestScore && wordCount > bestWords)) {
      bestScore = score;
      bestWords = wordCount;
    }
  }

  return { score: bestScore, matchedWords: bestWords };
}

function scoreTokenOverlap(queryMeaningful: readonly string[], keywords: readonly string[]): ScoreOutcome {
  if (queryMeaningful.length === 0) {
    return { score: 0, matchedWords: 0 };
  }

  const querySet = new Set(queryMeaningful);
  let bestScore = 0;
  let bestWords = 0;

  for (const rawKeyword of keywords) {
    const kwMeaningful = getMeaningfulTokens(normalizeText(rawKeyword));
    if (kwMeaningful.length === 0) {
      continue;
    }
    let matchedCount = 0;
    for (const token of kwMeaningful) {
      if (querySet.has(token)) {
        matchedCount += 1;
      }
    }
    if (matchedCount === 0) {
      continue;
    }
    const score = (matchedCount / Math.max(queryMeaningful.length, kwMeaningful.length)) * 0.75;
    if (score > bestScore || (score === bestScore && matchedCount > bestWords)) {
      bestScore = score;
      bestWords = matchedCount;
    }
  }

  return { score: bestScore, matchedWords: bestWords };
}

function scoreText(normalizedText: string, intent: CivicIntentEntry): ScoreOutcome {
  if (!normalizedText) {
    return { score: 0, matchedWords: 0 };
  }

  const queryMeaningful = getMeaningfulTokens(normalizedText);
  if (
    intent.intentId === 'applicant_name' &&
    queryMeaningful.length === 1 &&
    queryMeaningful[0] === 'name'
  ) {
    return { score: 0.8, matchedWords: 1 };
  }

  const phraseOutcome = scoreWholePhrases(normalizedText, intent.keywords);
  if (phraseOutcome.score > 0) {
    return phraseOutcome;
  }

  return scoreTokenOverlap(queryMeaningful, intent.keywords);
}

function roundConfidence(value: number): number {
  return Math.round(value * 1_000_000) / 1_000_000;
}

export function matchCivicIntent(
  field: ExtractedField,
): { intent: CivicIntentEntry | null; confidence: number } {
  const normalizedLabel = normalizeText(field.rawLabel);
  const normalizedAttrs = normalizeText(field.attributeTokens.join(' '));

  let bestIntent: CivicIntentEntry | null = null;
  let bestConfidence = 0;
  let bestMatchedWords = 0;

  for (const entry of CIVIC_INTENT_REGISTRY) {
    const labelResult = scoreText(normalizedLabel, entry);
    const attrResult = scoreText(normalizedAttrs, entry);
    const weightedAttrScore = attrResult.score * 0.9;

    const useLabelChannel = labelResult.score >= weightedAttrScore;
    const baseScore = useLabelChannel ? labelResult.score : weightedAttrScore;
    const matchedWords = useLabelChannel ? labelResult.matchedWords : attrResult.matchedWords;

    if (baseScore <= 0) {
      continue;
    }

    let confidence = baseScore;
    if (entry.expectedControl?.includes(field.tagType)) {
      confidence += 0.05;
    }
    if (
      entry.maxLengthHint !== undefined &&
      field.constraints.maxLength !== undefined &&
      entry.maxLengthHint === field.constraints.maxLength
    ) {
      confidence += 0.05;
    }
    confidence = roundConfidence(Math.min(1.0, confidence));

    if (
      confidence > bestConfidence ||
      (confidence === bestConfidence && matchedWords > bestMatchedWords)
    ) {
      bestIntent = entry;
      bestConfidence = confidence;
      bestMatchedWords = matchedWords;
    }
  }

  if (!bestIntent || bestConfidence < CONFIDENCE_THRESHOLD) {
    return { intent: null, confidence: bestConfidence };
  }

  return { intent: bestIntent, confidence: bestConfidence };
}
