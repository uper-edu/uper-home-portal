import type {ConsultationDecision,ConsultationEvidence} from './consultationRecord';

export const historicalReviewLimit=5;
export const historicalQualifications=['qualified','uncertain','not_qualified'] as const;
export type HistoricalQualification=typeof historicalQualifications[number];
// A later live turn may qualify a conversation originally reviewed as uncertain
// or not qualified. Legacy reviews without an outcome keep their previous exclusion.
export function firstQualifiedByReview(review?:{qualification?:HistoricalQualification}|null){
  return !!review && (review.qualification===undefined || review.qualification==='qualified');
}

export type HistoricalDraft={
  token:string;
  qualification:HistoricalQualification;
  summary:string;
  evidence:(ConsultationEvidence&{at:string})[];
  facts:ConsultationDecision['facts'];
  firstAt:string;
};
