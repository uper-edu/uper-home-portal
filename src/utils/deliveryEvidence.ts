export const deliveryKeys=['ad_site','ad_placement'] as const;
export function deliveryValue(key:string,value:unknown){
  if(typeof value!=='string')return;
  const v=value.toLowerCase();
  if(key==='ad_site')return /^(fb|ig|facebook|instagram|msg|messenger|an|audience_network|th|threads|wa|whatsapp)$/.test(v)?v:undefined;
  if(key==='ad_placement')return /^[a-z][a-z0-9_]{0,63}$/.test(v)?v:undefined;
}
const platform:Record<string,string>={fb:'Facebook',facebook:'Facebook',ig:'Instagram',instagram:'Instagram',msg:'Messenger',messenger:'Messenger',an:'Audience Network',audience_network:'Audience Network',th:'Threads',threads:'Threads',wa:'WhatsApp',whatsapp:'WhatsApp'};
export function deliveryEvidence(p:any){
  const site=deliveryValue('ad_site',p?.ad_site??p?.utm_source);
  const placement=deliveryValue('ad_placement',p?.ad_placement);
  const prefix=placement&&Object.keys(platform).find(v=>placement.startsWith(v+'_'));
  const reported=deliveryValue('ad_site',p?.utm_source);
  const conflict=!!(site&&prefix&&platform[site]!==platform[prefix]||site&&reported&&platform[site]!==platform[reported]
    ||p?.ad_site&&!site||p?.ad_placement&&!placement);
  return {site:site?platform[site]:undefined,placement,conflict};
}
