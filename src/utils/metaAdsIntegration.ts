/** Safe account facts only. Never put an access token or a provider error in this object. */
export type MetaAdsAccount = {
  accountId:string;
  name:string;
  currency:string;
  timezone:string;
  accountStatus:number;
  verifiedAt:string;
  expiresAt?:string;
  expirySource:'administrator'|'unknown';
};

export const metaAdsAccountId = (value:string) => value.trim().replace(/^act_/, '');
export const validMetaAdsAccountId = (value:string) => /^[1-9]\d{4,29}$/.test(value);
