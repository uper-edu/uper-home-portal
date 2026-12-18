export const journeySegments=['acquired','returning','qualified','registered','buyers','linkedOrders'] as const;
export type JourneySegment=typeof journeySegments[number];
export type JourneyCounts=Record<JourneySegment,number>;
export type JourneyReport={
  from:string;to:string;days:number;accountId:string;mature:boolean;asOf:string;
  ads:Array<JourneyCounts&{adId:string;net:number|null;linkedPaid:number;headlines:string[];placementKnown:number;matches:number}>;
  evidence:{unmatched:number;conflicts:number;unknown:number;matched:number;withMedia:number;withPlacement:number};
  members?:{id:string;at:string}[];total?:number;
};
export type AdBreakdown={adId:string;publisher:string;position:string;spend:number;impressions:number;clicks:number};
export type CreativeVersion={adId:string;creativeId:string;hasPreview:boolean;title?:string;body?:string;video:boolean;multiple:boolean};
