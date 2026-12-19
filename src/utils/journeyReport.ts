export const journeySegments=['acquired','returning','qualified','registered','buyers','linkedOrders'] as const;
export const journeyDrillSegments=[...journeySegments,'consultedOnly','orderedOnly'] as const;
export type JourneySegment=typeof journeyDrillSegments[number];
export type JourneyOverlap={qualifiedRegistered:number;registeredBuyers:number};
export type JourneyCounts=Record<JourneySegment,number>&JourneyOverlap;
export const reviewDimensions=['channel','level','format','owner'] as const;
export type ReviewDimension=typeof reviewDimensions[number];
export type JourneyDimension=ReviewDimension|'path'|'campaign'|'adset'|'ad';
// Each bin contains distinct customers with the same complete combination. No customer identifiers.
export const journeyFacets=['origin','advert','level','format'] as const;
export type JourneyFacet=typeof journeyFacets[number];
export type JourneySlice=Partial<Record<JourneyFacet,string>>;
export type JourneyPath={
  group:string;origin:string;advert?:string;level:string;format:string;
  registered:boolean;paid:boolean;count:number;qualified:number;consultedOnly:number;orderedOnly:number;
};
export type JourneyReport={
  paths?:JourneyPath[];
  from:string;to:string;days:number;accountId:string;mature:boolean;asOf:string;
  ads:Array<JourneyCounts&{adId:string;net:number|null;linkedPaid:number;headlines:string[];placementKnown:number;matches:number}>;
  evidence:{unmatched:number;conflicts:number;unknown:number;matched:number;withMedia:number;withPlacement:number};
  members?:{id:string;businessNumber?:string;ownerName?:string|null;targetLevel?:string;at:string;segments:JourneySegment[]}[];total?:number;
};
export type AdBreakdown={adId:string;publisher:string;position:string;spend:number;impressions:number;clicks:number};
export type CreativeVersion={adId:string;creativeId:string;hasPreview:boolean;title?:string;body?:string;video:boolean;multiple:boolean};

export const reviewStages=['acquired','qualified','consultedOnly','registered','orderedOnly','buyers'] as const;
export const reviewChannels=['whatsapp','web','manual','unknown'] as const;
export type ReviewChannel=typeof reviewChannels[number];
export type ReviewStage=typeof reviewStages[number];
export type ReviewReport=Pick<JourneyReport,'from'|'to'|'days'|'asOf'|'total'|'members'|'paths'>&{
  channels:Array<Record<ReviewStage,number>&JourneyOverlap&{channel:string;label?:string}>;
};
