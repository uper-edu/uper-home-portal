/** Acquisition history, request evidence and the assisting seller are separate facts. */
export type AssistedAttributionFacts={
  promotionId?:string;promotionName?:string;campaignId?:string;campaign?:string;
  source?:string;medium?:string;landingPath?:string;
  metaAds?:Partial<Record<'meta_campaign_id'|'meta_adset_id'|'meta_ad_id'|'ad_site'|'ad_placement',string>>;
};
export type AssistedAttributionSource=AssistedAttributionFacts&{
  status:'verified'|'recorded'|'unknown'|'conflicting'|'unverified';
  evidence:{kind:'customer'|'demand'|'waitlist';id:string;recordedAt?:string;
    consultationReference?:string;source?:AssistedAttributionFacts;verified?:boolean}[];
};
export type EnrollmentAssistedAttribution={
  version:1;capturedAt:string;
  acquisition:AssistedAttributionSource;
  registration:AssistedAttributionSource;
  assistedBy:{employeeId:string;displayName:string};
};
