import { sanitizeDisplayUrl, sanitizeExternalText } from '../security/guards.ts';

const ALLOWED_SIGNAL_CATEGORIES = new Set([
  'Industry News',
  'Product Launch',
  'Regulatory & Policy',
  'Technology & Supply Chain',
  'M&A & Partnerships',
  'Pricing & Channel',
]);

const ALLOWED_PRIORITIES = new Set(['High', 'Medium', 'Low']);
const ALLOWED_POLARITIES = new Set(['Positive', 'Neutral', 'Negative', 'Mixed']);
const ALLOWED_OBSERVATION_TYPES = new Set(['observed_feedback', 'inferred_conclusion']);
const ALLOWED_FINDING_CLASSIFICATIONS = new Set([
  'verified_fact',
  'estimate',
  'forecast',
  'ai_interpretation',
]);
const ALLOWED_FINDING_CATEGORIES = new Set([
  'Opportunity',
  'Risk',
  'Competitor Move',
  'Market Shift',
  'Customer Need',
]);

const PII_REGEX = /[a-zA-Z0-9._%+-]+@[a-zA-Z0-9.-]+\.[a-zA-Z]{2,}|\+?\d[\d\s\-()]{8,}\d/;

export interface ValidatedNewsSignal {
  externalDedupeKey: string;
  sourceId: string | null;
  rawRecordId: string | null;
  headline: string;
  summary: string;
  signalCategory: string;
  priorityLevel: 'High' | 'Medium' | 'Low';
  region: string;
  competitorTags: string[];
  sourceName: string;
  sourceUrl: string | null;
  publishedAt: string;
  provenanceType: 'verified_public' | 'webhook_ingested' | 'illustrative_demo';
  isAlert: boolean;
}

export function validateNewsSignal(
  input: Partial<ValidatedNewsSignal>
): { valid: true; data: ValidatedNewsSignal } | { valid: false; reason: string } {
  const headline = sanitizeExternalText(input.headline || '', 260);
  if (headline.length < 8) {
    return { valid: false, reason: 'Headline is empty or too short.' };
  }
  const summary = sanitizeExternalText(input.summary || headline, 600);
  const signalCategory = ALLOWED_SIGNAL_CATEGORIES.has(input.signalCategory || '')
    ? String(input.signalCategory)
    : 'Industry News';
  const priorityLevel = ALLOWED_PRIORITIES.has(input.priorityLevel || '')
    ? (input.priorityLevel as 'High' | 'Medium' | 'Low')
    : 'Low';
  const sourceUrl = input.sourceUrl ? sanitizeDisplayUrl(input.sourceUrl) : null;
  if (input.sourceUrl && !sourceUrl) {
    return { valid: false, reason: 'Blocked invalid or unsafe source URL scheme.' };
  }
  const publishedMs = Date.parse(input.publishedAt || '');
  const publishedAt = Number.isNaN(publishedMs)
    ? new Date().toISOString()
    : new Date(publishedMs).toISOString();

  return {
    valid: true,
    data: {
      externalDedupeKey: String(input.externalDedupeKey || headline.toLowerCase().slice(0, 64)),
      sourceId: input.sourceId ?? null,
      rawRecordId: input.rawRecordId ?? null,
      headline,
      summary,
      signalCategory,
      priorityLevel,
      region: sanitizeExternalText(input.region || 'India / Global', 80),
      competitorTags: Array.isArray(input.competitorTags)
        ? input.competitorTags.map((t) => sanitizeExternalText(t, 40)).filter(Boolean)
        : [],
      sourceName: sanitizeExternalText(input.sourceName || 'Public Source', 100),
      sourceUrl,
      publishedAt,
      provenanceType: input.provenanceType || 'verified_public',
      isAlert: Boolean(input.isAlert || priorityLevel === 'High'),
    },
  };
}

export interface ValidatedSentimentObservation {
  externalDedupeKey: string;
  sourceId: string | null;
  rawRecordId: string | null;
  observationType: 'observed_feedback' | 'inferred_conclusion';
  category: string;
  region: string;
  segment: string;
  theme: string;
  sentimentPolarity: 'Positive' | 'Neutral' | 'Negative' | 'Mixed';
  excerpt: string;
  sourceName: string;
  sourceUrl: string | null;
  publishedAt: string;
  provenanceType: 'verified_public' | 'illustrative_demo';
}

export function validateSentimentObservation(
  input: Partial<ValidatedSentimentObservation>
): { valid: true; data: ValidatedSentimentObservation } | { valid: false; reason: string } {
  const excerpt = sanitizeExternalText(input.excerpt || '', 450);
  if (excerpt.length < 15) {
    return { valid: false, reason: 'Observation excerpt too short.' };
  }
  if (PII_REGEX.test(excerpt)) {
    return { valid: false, reason: 'Rejected record containing potential personal contact information.' };
  }
  if (!ALLOWED_OBSERVATION_TYPES.has(input.observationType || '')) {
    return { valid: false, reason: 'Observation type must distinguish observed_feedback from inferred_conclusion.' };
  }
  const polarity = ALLOWED_POLARITIES.has(input.sentimentPolarity || '')
    ? (input.sentimentPolarity as 'Positive' | 'Neutral' | 'Negative' | 'Mixed')
    : 'Neutral';
  const sourceUrl = input.sourceUrl ? sanitizeDisplayUrl(input.sourceUrl) : null;

  return {
    valid: true,
    data: {
      externalDedupeKey: String(input.externalDedupeKey || excerpt.slice(0, 64)),
      sourceId: input.sourceId ?? null,
      rawRecordId: input.rawRecordId ?? null,
      observationType: input.observationType as 'observed_feedback' | 'inferred_conclusion',
      category: sanitizeExternalText(input.category || 'Power Tools', 80),
      region: sanitizeExternalText(input.region || 'Global / Public Forum', 80),
      segment: sanitizeExternalText(input.segment || 'Trade & Technical Users', 80),
      theme: sanitizeExternalText(input.theme || 'General Product Feedback', 80),
      sentimentPolarity: polarity,
      excerpt,
      sourceName: sanitizeExternalText(input.sourceName || 'Public Community', 100),
      sourceUrl,
      publishedAt: input.publishedAt || new Date().toISOString(),
      provenanceType: input.provenanceType || 'verified_public',
    },
  };
}

export interface EvidenceRef {
  recordType: string;
  recordId: string;
  label: string;
  sourceName: string;
  sourceUrl?: string | null;
  retrievedAt: string;
  provenanceType: string;
}

export interface ValidatedIntelligenceFinding {
  title: string;
  category: 'Opportunity' | 'Risk' | 'Competitor Move' | 'Market Shift' | 'Customer Need';
  classification: 'verified_fact' | 'estimate' | 'forecast' | 'ai_interpretation';
  summary: string;
  whyItMatters: string;
  confidenceLevel: 'High' | 'Medium' | 'Low';
  dataCoveragePct: number;
  missingInformation: string;
  correlatedModules: string[];
  evidenceRefs: EvidenceRef[];
}

export function validateIntelligenceFinding(
  input: Partial<ValidatedIntelligenceFinding>
): { valid: true; data: ValidatedIntelligenceFinding } | { valid: false; reason: string } {
  const title = sanitizeExternalText(input.title || '', 180);
  const summary = sanitizeExternalText(input.summary || '', 700);
  const whyItMatters = sanitizeExternalText(input.whyItMatters || '', 500);
  const missingInformation = sanitizeExternalText(input.missingInformation || '', 400);

  if (title.length < 8 || summary.length < 20 || whyItMatters.length < 15) {
    return { valid: false, reason: 'Finding must include title, summary, and explanation of why it matters.' };
  }
  if (!ALLOWED_FINDING_CLASSIFICATIONS.has(input.classification || '')) {
    return { valid: false, reason: 'Invalid finding classification.' };
  }
  if (!ALLOWED_FINDING_CATEGORIES.has(input.category || '')) {
    return { valid: false, reason: 'Invalid finding category.' };
  }
  if (!Array.isArray(input.evidenceRefs) || input.evidenceRefs.length === 0) {
    return { valid: false, reason: 'Every published intelligence finding must link to at least one evidence reference.' };
  }

  const coverage = Math.min(100, Math.max(5, Math.round(Number(input.dataCoveragePct || 35))));
  const confidenceLevel = ALLOWED_PRIORITIES.has(input.confidenceLevel || '')
    ? (input.confidenceLevel as 'High' | 'Medium' | 'Low')
    : 'Medium';

  return {
    valid: true,
    data: {
      title,
      category: input.category as ValidatedIntelligenceFinding['category'],
      classification: input.classification as ValidatedIntelligenceFinding['classification'],
      summary,
      whyItMatters,
      confidenceLevel,
      dataCoveragePct: coverage,
      missingInformation: missingInformation || 'Live dealer pricing and verified brand sell-out feeds remain unconfigured.',
      correlatedModules: Array.isArray(input.correlatedModules) && input.correlatedModules.length > 0
        ? input.correlatedModules.map((m) => sanitizeExternalText(m, 60))
        : ['Market Overview', 'News & Signal Monitoring'],
      evidenceRefs: input.evidenceRefs.map((ref) => ({
        recordType: sanitizeExternalText(ref.recordType || 'source', 50),
        recordId: sanitizeExternalText(ref.recordId || 'ref', 80),
        label: sanitizeExternalText(ref.label || 'Evidence Reference', 180),
        sourceName: sanitizeExternalText(ref.sourceName || 'MMI Registry', 120),
        sourceUrl: sanitizeDisplayUrl(ref.sourceUrl),
        retrievedAt: ref.retrievedAt || new Date().toISOString(),
        provenanceType: sanitizeExternalText(ref.provenanceType || 'verified_public', 40),
      })),
    },
  };
}
