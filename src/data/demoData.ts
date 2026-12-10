import { ScoringWeights } from '../types/mmi';

export const DEMO_PROVENANCE_NOTICE =
  'Baseline commercial figures without a connected enterprise feed are illustrative demonstration records—never verified syndicated market research.';

export const EXECUTIVE_AVATAR_URL =
  '/src/assets/images/avatar_strategy_director_1796925245187.jpg';

export const DEFAULT_SCORING_WEIGHTS: ScoringWeights = {
  marketSize: 20,
  growthRate: 20,
  marginPotential: 20,
  channelSynergy: 15,
  competitiveWhitespace: 15,
  supplyReadiness: 10,
};
