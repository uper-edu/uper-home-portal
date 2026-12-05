import React from 'react';
import {CrmRecordRow} from './CrmRecordWorkspace';
import {AdminListTable} from '../admin/AdminList';
import {AdminRecordEntry,AdminRowAction} from '../admin/AdminListControl';
import {AdminSecondaryActions} from '../admin/AdminRecordActions';
import {campaignListHref,type CampaignListSort} from '../../utils/campaignList';
import {campaignUi,campaignUiLocale} from '../../utils/campaignI18n';
import {campaignName} from '../../utils/campaignWorkspace';
import {isOrganicCampaign,isEvergreenCampaign,organicCampaignName} from '../../utils/organicCampaign';
import {campaignDateRange,campaignScheduleRange,campaignLocation,campaignDeliveryLabel,campaignEntrySummary,campaignAttendanceUrl} from '../../utils/campaignPresentation';
import {CAMPAIGN_STATUS_OPTIONS,CAMPAIGN_TYPE_OPTIONS,type CrmCampaignRecord} from '../../types/crmCampaign';
export type CampaignListTab='overview'|'info'|'collaterals'|'leads';
export type PromotionReviewCounts={available:boolean;counts:Record<string,number>};
export function CampaignSidebarRow({
  campaign,
  lang,
  reviewCount,
  selected,
  onClick,
}: {
  campaign: CrmCampaignRecord;
  lang: "en" | "id" | "zh";
  reviewCount?: number;
  selected: boolean;
  onClick: () => void;
}) {
  const u = campaignUi(lang);
  const organic = isOrganicCampaign(campaign),
    entry = campaignEntrySummary(campaign, lang),
    date = campaignDateRange(campaign, lang);
  const name=organic?organicCampaignName(lang):campaignName(campaign,lang);
  return <CrmRecordRow selected={selected} name={name} title={u("Open campaign: {name}",{name})}
    onClick={onClick} meta={<>
      {(campaign.presetKey||campaign.systemManaged)&&<span className="campaign-preset-badge">{u("System preset")}</span>}
      <code>{campaign.code}</code>
      <span>
        {organic
          ? u("Read-only · System managed")
          : u(
              CAMPAIGN_STATUS_OPTIONS.find((o) => o.value === campaign.status)
                ?.labelEn || campaign.status,
            ) +
            " · " +
            (entry.kind === "empty"
              ? u("No entry saved")
              : entry.kind === "legacy"
                ? u("Legacy link")
                : u(
                    campaign.promotionLinks?.length === 1
                      ? "1 link"
                      : "{count} links",
                    {
                      count: campaign.promotionLinks?.length || 0,
                    },
                  ))}
      </span>
      {!organic && (date || campaign.city) && (
        <span>
          {[date, campaign.locationType !== "online" ? campaign.city : "Online"]
            .filter(Boolean)
            .join(" · ")}
        </span>
      )}
      <span className="campaign-list-results">
        {u("Registered")} {campaign.stats?.leadsCount ?? "—"} · {u("Enrolled")}{" "}
        {campaign.stats?.enrolledCount ?? "—"}
      </span>
      {!!reviewCount && (
        <span className="campaign-review-attention">
          {u(
            reviewCount === 1
              ? "1 promotion attribution needs review"
              : "{count} promotion attributions need review",
            { count: reviewCount },
          )}
        </span>
      )}
    </>}/>;
}

/** Multi-action collection: only names and explicit actions navigate. Customer metrics retain their own existing scope. */
export function CampaignList({campaigns,systemSources=[],lang,onOpen,onEdit,onDelete,reviewCounts,onReview,columns=['owner','assessed'],busy=false,sort='updated'}:{
 campaigns:CrmCampaignRecord[];systemSources?:CrmCampaignRecord[];lang:'zh'|'en'|'id';onOpen:(c:CrmCampaignRecord,tab?:CampaignListTab,addPromotion?:boolean)=>void;
 onEdit?:(c:CrmCampaignRecord)=>void;onDelete?:(c:CrmCampaignRecord)=>void;reviewCounts?:PromotionReviewCounts;onReview?:(c:CrmCampaignRecord)=>void;columns?:string[];busy?:boolean;sort?:CampaignListSort;
}){
 const u=campaignUi(lang),base=typeof window==='undefined'?'/crm?tab=campaigns':window.location.href;
 const click=(e:React.MouseEvent,c:CrmCampaignRecord,tab:CampaignListTab='overview')=>{if(e.button||e.metaKey||e.ctrlKey||e.shiftKey||e.altKey)return;e.preventDefault();onOpen(c,tab);};
 const numeric=(n:unknown)=>typeof n==='number'&&Number.isFinite(n)?n.toLocaleString(campaignUiLocale(lang)):'—';
 const regular=campaigns.filter(c=>!isOrganicCampaign(c)),system=systemSources.length?systemSources:campaigns.filter(isOrganicCampaign);
 const metrics=(c:CrmCampaignRecord)=><><td className="crm-list-number">{numeric(c.stats?.leadsCount)}</td>{columns.includes('assessed')&&<td className="crm-list-number">{numeric(c.stats?.assessedCount)}</td>}<td className="crm-list-number">{numeric(c.stats?.enrolledCount)}</td></>;
 return <>
 {!!regular.length&&<AdminListTable label={u('Campaign list')} className="campaign-catalogue-table" busy={busy} headers={[
 u('Campaign / code'),u('Status'),sort==='start'?{label:u('Schedule and location'),sort:'ascending' as const}:u('Schedule and location'),...(columns.includes('owner')?[u('Organizer')]:[]),sort==='review'&&reviewCounts?.available?{label:u('Promotion entries'),sort:'descending' as const}:u('Promotion entries'),
 {label:u('Registered customers'),numeric:true},...(columns.includes('assessed')?[{label:u('Assessed customers'),numeric:true}]:[]),{label:u('Enrollment recorded'),numeric:true},u('Actions')]}>
 {regular.map(c=>{const name=campaignName(c,lang),entry=campaignEntrySummary(c,lang),issues=reviewCounts?.available?reviewCounts.counts[c.id]??0:undefined,schedule=campaignScheduleRange(c,lang),location=campaignLocation(c),attendance=campaignAttendanceUrl(c),preset=isEvergreenCampaign(c);
 return <tr key={c.id} data-campaign-row={c.id}>
  <td className="campaign-catalogue-name"><AdminRecordEntry className="campaign-catalogue-title" data-campaign-card={c.id} href={campaignListHref(base,c.id)} onClick={e=>click(e,c)} title={name} aria-label={u('Open campaign: {name}',{name})}>{name}</AdminRecordEntry>
   <small title={c.code+' · '+u(CAMPAIGN_TYPE_OPTIONS.find(o=>o.value===c.type)?.labelEn||'Type not set')}><code>{c.code}</code> · {u(CAMPAIGN_TYPE_OPTIONS.find(o=>o.value===c.type)?.labelEn||'Type not set')}{(c.presetKey||c.systemManaged)&&<span className="campaign-preset-badge">{u('System preset')}</span>}</small></td>
  <td><span className="crm-campaign-status" data-state={c.status} title={u('Manually maintained campaign status; not a link availability check')}>{u(CAMPAIGN_STATUS_OPTIONS.find(o=>o.value===c.status)?.labelEn||c.status)}</span></td>
  <td className="campaign-catalogue-schedule"><span>{schedule||'—'}</span><small>{[campaignDeliveryLabel(c,lang),location].filter(Boolean).join(' · ')}</small></td>
  {columns.includes('owner')&&<td className="campaign-catalogue-organizer"><span title={c.organizer}>{c.organizer?.trim()||'—'}</span></td>}
  <td><span title={entry.label}>{entry.label}</span><small className="campaign-catalogue-source">{[...new Set(c.promotionLinks?.map(link=>link.source).filter(Boolean))].slice(0,3).join(' · ')}</small>{!!issues&&onReview&&<AdminRowAction data-campaign-review={c.id} className="campaign-review-attention" onClick={()=>onReview(c)}>{u('Review')} {issues}</AdminRowAction>}</td>
  {metrics(c)}
  <td><div className="campaign-catalogue-actions">
   {entry.kind==='empty'&&onEdit?<AdminRowAction onClick={()=>onOpen(c,'overview',true)}>{u('Add promotion link')}</AdminRowAction>:<AdminRowAction href={campaignListHref(base,c.id)} onClick={e=>click(e,c)}>{u(entry.kind==='empty'?'View link setup':entry.kind==='legacy'?'View legacy link':'Manage links')}</AdminRowAction>}
   <AdminSecondaryActions label={u('More actions for {name}',{name})}>
    <AdminRowAction href={campaignListHref(base,c.id,'info')} onClick={e=>click(e,c,'info')}>{u('Campaign information')}</AdminRowAction>
    <AdminRowAction href={campaignListHref(base,c.id,'leads')} onClick={e=>click(e,c,'leads')}>{u('Results & customers')}</AdminRowAction>
    {!preset&&<AdminRowAction href={campaignListHref(base,c.id,'collaterals')} onClick={e=>click(e,c,'collaterals')}>{u('Materials')}</AdminRowAction>}
    {attendance&&<AdminRowAction href={attendance} target="_blank" rel="noopener noreferrer">{u('Online attendance link')}</AdminRowAction>}
    {onEdit&&!preset&&<AdminRowAction onClick={()=>onEdit(c)}>{u('Edit information')}</AdminRowAction>}
    {onDelete&&!preset&&<AdminRowAction data-action-tone="danger" onClick={()=>onDelete(c)}>{u('Delete campaign')}</AdminRowAction>}
   </AdminSecondaryActions>
  </div></td>
 </tr>;})}
 </AdminListTable>}
 {!!system.length&&<section className="campaign-system-list" aria-label={u('System sources')}><h2>{u('System sources')}</h2><p className="campaign-hint">{u('Read-only attribution buckets. Included in the current totals; not marketing campaigns.')}</p>
 <AdminListTable label={u('System sources')} headers={[u('System sources'),{label:u('Registered customers'),numeric:true},...(columns.includes('assessed')?[{label:u('Assessed customers'),numeric:true}]:[]),{label:u('Enrollment recorded'),numeric:true},u('Actions')]}>{system.map(c=><tr key={c.id}><td><AdminRecordEntry data-campaign-card={c.id} href={campaignListHref(base,c.id,'leads')} onClick={e=>click(e,c,'leads')}>{organicCampaignName(lang)}</AdminRecordEntry><small>{u('Read-only · System managed')}</small></td>{metrics(c)}<td><div className="campaign-catalogue-actions"><AdminRowAction href={campaignListHref(base,c.id,'leads')} onClick={e=>click(e,c,'leads')}>{u('View customers')}</AdminRowAction><AdminRowAction href={campaignListHref(base,c.id,'info')} onClick={e=>click(e,c,'info')}>{u('Source information')}</AdminRowAction></div></td></tr>)}</AdminListTable>
 </section>}
 </>;
}
