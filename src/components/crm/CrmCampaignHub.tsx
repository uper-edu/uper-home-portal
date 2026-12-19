import {JourneyButton} from './CustomerJourney';
import {AdminListToolbar} from '../admin/AdminListToolbar';
import {AdminListPagination,AdminListState} from '../admin/AdminList';
import {AdminSingleSelect} from '../admin/AdminSingleSelect';
import {campaignListSort,sortCampaignList,campaignListPage,type CampaignListSort} from '../../utils/campaignList';
import {AdminSavedReadError} from '../AdminFormLayout';
import {AdminSearchField} from '../admin/AdminSearchField';
import {AdminRecordBack,AdminRecordHeader} from '../admin/AdminRecordHeader';
import {useAdminRecordSidebarLayout} from '../admin/AdminRecordWorkspace';
import {CrmDetailActions,CrmRecordFilters,CrmRecordSearch,CrmRecordSidebar,CrmRecordTitle} from './CrmRecordWorkspace';
import {AdminPageAction} from '../admin/AdminPageAction';
import {formatCurrency} from '../../utils/currency';
import {promotionResultKey, promotionResultOrigins} from '../../utils/crmCampaignMetrics';
import {CrmSalesStage} from "./CrmSalesStage";
import {containPaneKeys,recordSplitMinWidth} from '../adminScroll';
import {loadCampaignWorkspace} from "../../utils/campaignWorkspaceRefresh";
import { campaignUi, campaignUiError, campaignUiMessages } from "../../utils/campaignI18n";
import { CampaignWorkspaceHeading } from "./CampaignWorkspaceHeading";
import {
  campaignReviewUrl,
  campaignReviewReturnUrl,
  sourceReviewState,
} from "../../utils/campaignSourceNavigation";
import { campaignCollectionLabel } from "../../utils/campaignPresentation";
import { useCrmShellHeight, useRecordScrollMode } from "./CrmDetailWorkspace";
import { AdminDetailTabs } from "../admin/AdminDetailTabs";
import { AdminDiscardDialog } from "../admin/AdminDiscardDialog";
import { CampaignOverview } from "./CampaignOverview";
import {
  CampaignList,
  CampaignSidebarRow,
  type PromotionReviewCounts,
} from "./CampaignList";
import { CampaignInformation } from "./CampaignInformation";
import { CampaignPromotionLinks } from "./CampaignPromotionLinks";
import { CampaignEditor } from "./CampaignEditor";
import { CampaignMaterials } from "./CampaignMaterials";
import { campaignText, campaignName } from "../../utils/campaignWorkspace";
import { CrmPromotionReviews } from "./CrmPromotionReviews";
import {
  isOrganicCampaign,
  organicCampaignName,
  isEvergreenCampaign,
} from "../../utils/organicCampaign";
import { CrmCampaignMeasures } from "./CrmCampaignMeasures";
import { matchesCampaign } from "../../utils/crmCampaignLink";
import { CAMPAIGN_LINK_PLACEHOLDER } from "../../utils/campaignCode";
import {
  campaignBudgetFromInput,
  CAMPAIGN_BUDGET_ERROR,
} from "../../utils/campaignBudget";
import { CrmSelect } from "./CrmSelect";
import { crmId } from "../../utils/crmIndonesian";
import { crmValue, crmLocale } from "../../utils/crmLanguage";
import React, { useState, useEffect, useMemo, useRef } from "react";
import { CampaignQrImage } from "./CampaignQrImage";
import {
  Plus,
  QrCode,
  Copy,
  ExternalLink,
  Calendar,
  MapPin,
  Users,
  Award,
  TrendingUp,
  Sparkles,
  Check,
  Eye,
  Trash2,
  Edit3,
  ArrowRight,
  Download,
  Share2,
  DollarSign,
  Target,
  MessageSquare,
  Printer,
X,
  ChevronRight,
  FileText,
  CheckCircle2,
  GraduationCap,
  Briefcase,
  Video,
  Flame,
  Globe,
  HelpCircle,
  Clock,
  Send,
  Building,
  BarChart3,
  SlidersHorizontal,
  ChevronDown,
  Bot,
} from "lucide-react";
import type {
  CrmCampaignRecord,
  CampaignType,
  CampaignStatus,
  CampaignLocationType,
} from "../../types/crmCampaign";
import {
  CAMPAIGN_TYPE_OPTIONS,
  CAMPAIGN_STATUS_OPTIONS,
} from "../../types/crmCampaign";
import type { CrmLeadRecord } from "../../types/crmLead";
import type { HookType, HookContextType } from "../../types/leadSystem";
interface CrmCampaignHubProps {
  canManageCampaigns?: boolean;
  reviewCounts?: PromotionReviewCounts;
  reviewPendingCount?: number;
  reviewCountsLoading?: boolean;
  onRefreshReviewCounts?: () => void;
  isLight: boolean;
  lang: "en" | "zh" | "id";
  leads: CrmLeadRecord[];
  onSelectLeadInCrm?: (leadId: string) => void;
  onNavigateTab?: (tab: "leads" | "campaigns" | "policy" | "docs") => void;
}
export function CrmCampaignHub({
  canManageCampaigns = false,
  reviewCounts: promotionReviews = { available: false, counts: {} },
  reviewPendingCount,
  reviewCountsLoading = false,
  onRefreshReviewCounts,
  isLight,
  lang,
  leads: initialLeads,
  onSelectLeadInCrm,
  onNavigateTab,
}: CrmCampaignHubProps) {
  const reviewState=sourceReviewState(reviewPendingCount,reviewCountsLoading);
  const [refreshedLeads, setRefreshedLeads] = useState<CrmLeadRecord[] | null>(null);
  const leads = refreshedLeads ?? initialLeads;
  const u = campaignUi(lang);
  const t = (en: string, zh: string) =>
    campaignUiMessages[en]
      ? u(en)
      : lang === "id"
        ? crmId(en)
        : lang === "zh"
          ? zh
          : en;
  const [campaigns, setCampaigns] = useState<CrmCampaignRecord[]>([]);
  const [isLoading, setIsLoading] = useState<boolean>(true);
  const [reviewRefresh, setReviewRefresh] = useState(0);
  const [reviewsLoading, setReviewsLoading] = useState(true);
  const [campaignError, setCampaignError] = useState(false);
  const [campaignDenied,setCampaignDenied]=useState(false);
  const [searchQuery, setSearchQuery] = useState(
    () =>
      new URLSearchParams(
        typeof window === "undefined" ? "" : window.location.search,
      ).get("campaignSearch") || "",
  );
  const [selectedType, setSelectedType] = useState<string>(
    () =>
      new URLSearchParams(
        typeof window === "undefined" ? "" : window.location.search,
      ).get("campaignType") || "All",
  );
  const [selectedStatus, setSelectedStatus] = useState<string>(
    () =>
      new URLSearchParams(
        typeof window === "undefined" ? "" : window.location.search,
      ).get("campaignStatus") || "All",
  );
  const [listSort,setListSort]=useState<CampaignListSort>(()=>campaignListSort(new URLSearchParams(typeof window==='undefined'?'':window.location.search).get('campaignSort')));
  const [listPage,setListPage]=useState(()=>{const n=Number(new URLSearchParams(typeof window==='undefined'?'':window.location.search).get('campaignPage')??1);return Number.isSafeInteger(n)&&n>0?n:1;});
  const [listColumns,setListColumns]=useState(['owner','assessed']);
  type DetailTab = "overview" | "info" | "leads" | "collaterals";
  const [pageUrl, setPageUrl] = useState(() =>
    typeof window === "undefined"
      ? "http://localhost/crm"
      : window.location.href,
  );
  const pageParams = new URL(pageUrl).searchParams;
  const requestedCampaign =
    pageParams.get("campaignArea") === "overview"
      ? null
      : pageParams.get("campaign");
  const campaignArea =
    canManageCampaigns && pageParams.get("campaignArea") === "sources"
      ? "sources"
      : "campaigns";
  const [showCampaignOverview, setShowCampaignOverview] = useState(
    () =>
      typeof window !== "undefined" &&
      window.matchMedia("(min-width: 768px)").matches,
  );
  useEffect(() => {
    if (pageParams.get("campaignArea") !== "overview") return;
    const url = new URL(pageUrl);
    url.searchParams.delete("campaignArea");
    url.searchParams.delete("campaign");
    url.searchParams.delete("campaignView");
    window.history.replaceState({}, "", url);
    setPageUrl(url.href);
    setShowCampaignOverview(true);
  }, [pageUrl]);
  const [mobileList, setMobileList] = useState(false);
  const [wide,setWide] = useState(()=>typeof window!=="undefined"&&window.innerWidth>=recordSplitMinWidth);
  useEffect(()=>{
    const media=window.matchMedia(`(min-width: ${recordSplitMinWidth}px)`);
    const sync=()=>{setWide(media.matches);if(media.matches)setMobileList(false);};
    sync();
    media.addEventListener("change",sync);
    return ()=>media.removeEventListener("change",sync);
  },[]);

  const activeDetailCampaign =
    campaigns.find((c) => c.id === requestedCampaign) || null;
  const requestedDetailTab: DetailTab = (
    ["overview", "info", "leads", "collaterals"].includes(
      pageParams.get("campaignView") || "",
    )
      ? pageParams.get("campaignView")
      : "overview"
  ) as DetailTab;
  const [promotionFormCampaignId, setPromotionFormCampaignId] = useState<string>();
  const addingPromotion = !!activeDetailCampaign && canManageCampaigns &&
    promotionFormCampaignId === activeDetailCampaign.id;
  const presetDetail = !!activeDetailCampaign && isEvergreenCampaign(activeDetailCampaign);
  const organicDetail =
    !!activeDetailCampaign && isOrganicCampaign(activeDetailCampaign);
  const detailTab: DetailTab =
    organicDetail && !["leads", "info"].includes(requestedDetailTab)
      ? "leads"
      : requestedDetailTab;
  const lastOpenedCampaign = useRef(requestedCampaign);
  const listScroll = useRef(0),
    pageHeading = useRef<HTMLHeadingElement>(null),
    workspaceHeading = useRef<HTMLHeadingElement>(null);
  const reviewReturn = useRef<{
      url: string;
      scrollY: number;
      detailTop?: number;
      campaignId?: string;
    } | null>(null),
    previousArea = useRef(campaignArea);
  const updateCampaign = (c: CrmCampaignRecord) =>
    setCampaigns((old) =>
      old.some((x) => x.id === c.id)
        ? old.map((x) => (x.id === c.id ? c : x))
        : [c, ...old],
    );
  const [editor, setEditor] = useState<CrmCampaignRecord | null | undefined>(
    undefined,
  );
  const campaignsReadId=useRef(0);
  const [awaitingSavedRead, setAwaitingSavedRead] = useState(false);
  const [campaignDeleteTarget, setCampaignDeleteTarget] = useState<{id:string;name:string} | null>(null);
  const [campaignDeleteError, setCampaignDeleteError] = useState("");
  const [campaignDeleting, setCampaignDeleting] = useState(false);
  const shellHeight = useCrmShellHeight();
  const scrollMode=useRecordScrollMode(shellHeight);
  const w = (en: string, id: string, zh: string) =>
    campaignText(lang, en, id, zh);
  const materialState = useRef({ dirty: false, busy: false });
  const [pendingLeave, setPendingLeave] = useState<(() => void) | null>(null),
    [workspaceEpoch, setWorkspaceEpoch] = useState(0);
  const requestLeave = (proceed: () => void) => {
    if (materialState.current.busy) return;
    if (materialState.current.dirty) {
      setPendingLeave(() => proceed);
      return;
    }
    proceed();
  };
  const finishLeave = () => {
    const action = pendingLeave;
    setPendingLeave(null);
    materialState.current = { dirty: false, busy: false };
    setWorkspaceEpoch((n) => n + 1);
    action?.();
  };
  const navigateCampaign = (
    c: CrmCampaignRecord | null,
    tab: DetailTab = "overview",
    replace = false,
  ) => {
    const url = new URL(window.location.href);
    url.hash = "";
    url.searchParams.set("tab", "campaigns");
    url.searchParams.delete("campaignArea");
    url.searchParams.delete("lead");
    url.searchParams.delete("leadView");
    url.searchParams.delete("sourceIssue");
    url.searchParams.delete("sourceCampaign");
    for (const [key, value] of [
      ["campaignSearch", searchQuery],
      ["campaignType", selectedType],
      ["campaignStatus", selectedStatus],
      ["campaignSort",listSort],
      ["campaignPage",String(listPage)],
    ]) {
      if (value && value !== "All") url.searchParams.set(key, value);
      else url.searchParams.delete(key);
    }
    if (c) {
      lastOpenedCampaign.current = c.id;
      url.searchParams.set("campaign", c.id);
      url.searchParams.set("campaignView", tab);
      if (!requestedCampaign) listScroll.current = window.scrollY;
    } else {
      url.searchParams.delete("campaign");
      url.searchParams.delete("campaignView");
    }
    window.history[replace ? "replaceState" : "pushState"]({}, "", url);
    setPageUrl(url.href);
  };
  const openCampaign = (
    c: CrmCampaignRecord,
    tab: DetailTab = activeDetailCampaign ? detailTab : "overview",
    addPromotion = false,
  ) => {
    if (isOrganicCampaign(c) && !["leads", "info"].includes(tab)) tab = "leads";
    const formCampaignId = addPromotion && canManageCampaigns && tab === "overview" ? c.id : undefined;
    if (c.id === requestedCampaign && tab === detailTab) {
      if (formCampaignId) setPromotionFormCampaignId(formCampaignId);
      setMobileList(false);
      return;
    }
    requestLeave(() => {
      setPromotionFormCampaignId(formCampaignId);
      setMobileList(false);
      navigateCampaign(c, tab);
    });
  };
  const closeCampaign = () =>
    requestLeave(() => {
      setPromotionFormCampaignId(undefined);
      setMobileList(false);
      navigateCampaign(null);
    });
  const recordLayout=useAdminRecordSidebarLayout({id:'crm-campaign-records',lang,persistent:wide,
    listOpen:mobileList,setListOpen:setMobileList,back:{label:u("Back to campaign list"),onClick:closeCampaign}});
  const changeDetailTab = (tab: DetailTab, keyboard = false) => {
    if (activeDetailCampaign && tab !== detailTab)
      requestLeave(() => {
        setPromotionFormCampaignId(undefined);
        navigateCampaign(activeDetailCampaign, tab);
      });
  };
  const openSourceReview = (c?: CrmCampaignRecord) =>
    requestLeave(() => {
      const filters = {
        search: searchQuery,
        type: selectedType,
        status: selectedStatus,
      };
      reviewReturn.current = {
        url: campaignReviewReturnUrl(window.location.href, filters),
        scrollY: window.scrollY,
        detailTop: document.getElementById("crm-campaign-content")?.scrollTop,
        campaignId: c?.id,
      };
      const url = campaignReviewUrl(window.location.href, filters, c?.id);
      window.history.pushState({}, "", url);
      setPageUrl(url);
    });
  const returnFromSourceReview = () =>
    requestLeave(() => {
      const url =
        reviewReturn.current?.url ||
        campaignReviewReturnUrl(window.location.href, {
          search: searchQuery,
          type: selectedType,
          status: selectedStatus,
        });
      window.history.pushState({}, "", url);
      setPageUrl(url);
    });
  const reviewCampaignPromotions = (c: CrmCampaignRecord) =>
    openSourceReview(c);
  const clearPromotionFilter = () => {
    const url = new URL(window.location.href);
    url.searchParams.delete("sourceCampaign");
    window.history.replaceState({}, "", url);
    setPageUrl(url.href);
  };
  const handleOpenCreateWizard = () =>
    requestLeave(() => {
      setEditor(null);
    });
  const handleOpenEditWizard = (c: CrmCampaignRecord, materials = false) => {
    if (isEvergreenCampaign(c)) return;
    if (materials) openCampaign(c, "collaterals");
    else requestLeave(() => setEditor(c));
  };
  const handleSaved = (c: CrmCampaignRecord) => {
    const created = editor === null;
    setEditor(undefined);
    updateCampaign(c);
    navigateCampaign(c, created ? "overview" : "info");
    setAwaitingSavedRead(true);
    void fetchCampaigns();
  };
  useEffect(() => {
    const pop = () => {
      const target = window.location.href;
      if (new URL(target).searchParams.get("tab") !== "campaigns") return;
      if (materialState.current.dirty || materialState.current.busy) {
        window.history.pushState({}, "", pageUrl);
        requestLeave(() => {
          window.history.replaceState({}, "", target);
          setPromotionFormCampaignId(undefined);
          setPageUrl(target);
        });
      } else {
        setPromotionFormCampaignId(undefined);
        setPageUrl(target);
      }
    };
    const leave = (e: Event) => {
      if (materialState.current.dirty || materialState.current.busy) {
        e.preventDefault();
        const detail = (e as CustomEvent).detail;
        if (detail?.history) window.history.pushState({}, "", pageUrl);
        const action = detail?.proceed;
        if (action) requestLeave(action);
      }
    };
    window.addEventListener("popstate", pop);
    window.addEventListener("crm-campaign-before-leave", leave);
    return () => {
      window.removeEventListener("popstate", pop);
      window.removeEventListener("crm-campaign-before-leave", leave);
    };
  }, [pageUrl, lang]);
  useEffect(() => {
    const returning =
        previousArea.current === "sources" && campaignArea !== "sources",
      entering = previousArea.current !== campaignArea;
    previousArea.current = campaignArea;
    if (campaignArea === "sources") {
      if (entering)
        requestAnimationFrame(() => {
          window.scrollTo({ top: 0 });
          workspaceHeading.current?.focus({ preventScroll: true });
        });
      return;
    }
    requestAnimationFrame(() => {
      if (returning) {
        const context = reviewReturn.current;
        window.scrollTo({ top: context?.scrollY || 0 });
        const target = context?.campaignId
          ? document.querySelector<HTMLButtonElement>(
              `[data-campaign-review="${CSS.escape(context.campaignId)}"]`,
            )
          : document.getElementById("campaign-source-review-trigger");
        const body=document.getElementById("crm-campaign-content");
        if(body&&context?.detailTop!==undefined)body.scrollTop=context.detailTop;
        (target??(requestedCampaign?pageHeading.current:document.querySelector<HTMLInputElement>('.campaign-home .admin-search-field input')))?.focus({ preventScroll: true });
      } else if (requestedCampaign) {
        document
          .querySelector(".campaign-workpage")
          ?.scrollIntoView({ block: "start", behavior: "instant" });
        pageHeading.current?.focus({ preventScroll: true });
      } else {
        window.scrollTo({ top: listScroll.current });
        const previous=lastOpenedCampaign.current&&document.querySelector<HTMLButtonElement>(
          `[data-campaign-card="${CSS.escape(lastOpenedCampaign.current)}"]`,
        );
        if(lastOpenedCampaign.current)(previous||document.querySelector<HTMLInputElement>('.campaign-home .admin-search-field input'))?.focus({ preventScroll: true });
      }
    });
  }, [campaignArea, requestedCampaign, Boolean(activeDetailCampaign)]);
  useEffect(() => {
    const body = document.getElementById("crm-campaign-content");
    if (body) body.scrollTop = 0;
  }, [requestedCampaign, detailTab]);
  // Canonicalize old organic links without exposing irrelevant promotion/material tabs.
  useEffect(() => {
    if (!organicDetail || detailTab === requestedDetailTab) return;
    const url = new URL(pageUrl);
    url.searchParams.set("campaignView", detailTab);
    window.history.replaceState({}, "", url);
    setPageUrl(url.href);
  }, [organicDetail, detailTab, requestedDetailTab]);
  // Fetch campaigns
  const fetchCampaigns = async (refreshReviews = true) => {
    const readId=++campaignsReadId.current;
    if (refreshReviews) onRefreshReviewCounts?.();
    setIsLoading(true);
    setCampaignError(false);setCampaignDenied(false);
    try {
      const data = await loadCampaignWorkspace(fetch);
      if(readId!==campaignsReadId.current)return;
      setCampaigns(data.campaigns);
      setRefreshedLeads(data.leads);
      setAwaitingSavedRead(false);
    } catch (err) {
      if(readId!==campaignsReadId.current)return;
      setCampaignError(true);
      if([401,403].includes((err as any)?.status)){setCampaigns([]);setRefreshedLeads([]);setCampaignDenied(true);}
      console.error("[CAMPAIGN HUB] Failed to fetch campaigns:", err);
    } finally {
      if(readId===campaignsReadId.current)setIsLoading(false);
    }
  };
  useEffect(() => {
    void fetchCampaigns(false);
  }, []);
  // Filtered campaigns
  const filteredCampaigns = useMemo(() => {
    return sortCampaignList(campaigns.filter((c) => {
      if (selectedType !== "All" && c.type !== selectedType) return false;
      if (selectedStatus !== "All" && c.status !== selectedStatus) return false;
      if (searchQuery.trim()) {
        const query = searchQuery.toLowerCase().trim();
        const inName = c.name.toLowerCase().includes(query);
        const inCode = c.code.toLowerCase().includes(query);
        const inVenue = c.venue.toLowerCase().includes(query);
        const inCity = c.city.toLowerCase().includes(query);
        const inOrganizer = c.organizer.toLowerCase().includes(query);
        if (!inName && !inCode && !inVenue && !inCity && !inOrganizer) {
          return false;
        }
      }
      return true;
    }),listSort,canManageCampaigns?promotionReviews:{available:false,counts:{}});
  }, [campaigns, selectedType, selectedStatus, searchQuery,listSort,promotionReviews,canManageCampaigns]);
  const listFilters=JSON.stringify([searchQuery,selectedStatus,selectedType,listSort]),previousListFilters=useRef(listFilters);
  useEffect(()=>{if(previousListFilters.current!==listFilters){previousListFilters.current=listFilters;setListPage(1);}},[listFilters]);
  const cataloguePage=campaignListPage(filteredCampaigns.filter(c=>!isOrganicCampaign(c)),listPage);
  useEffect(()=>{if(!isLoading&&!campaignError&&cataloguePage.page!==listPage)setListPage(cataloguePage.page);},[cataloguePage.page,listPage,isLoading,campaignError]);
  useEffect(()=>{if(requestedCampaign||campaignArea!=='campaigns')return;const url=new URL(window.location.href);for(const [key,value]of [['campaignSearch',searchQuery],['campaignType',selectedType==='All'?'':selectedType],['campaignStatus',selectedStatus==='All'?'':selectedStatus],['campaignSort',listSort],['campaignPage',String(isLoading?listPage:cataloguePage.page)]])if(value)url.searchParams.set(key,value);else url.searchParams.delete(key);window.history.replaceState(window.history.state,'',url);},[searchQuery,selectedType,selectedStatus,listSort,listPage,cataloguePage.page,isLoading,requestedCampaign,campaignArea]);
  const handleDeleteCampaign = async () => {
    if (!campaignDeleteTarget || campaignDeleting) return;
    const {id} = campaignDeleteTarget;
    setCampaignDeleting(true);
    try {
      const res = await fetch(`/api/crm/campaigns/${encodeURIComponent(id)}`, { method: "DELETE" });
      if (!res.ok) {
        const result = await res.json();
        setCampaignDeleteError(result.error || "Campaign could not be deleted.");
        return;
      }
      setCampaignDeleteTarget(null);
      if (activeDetailCampaign?.id === id) navigateCampaign(null);
      void fetchCampaigns();
    } catch {
      setCampaignDeleteError("Deletion could not be confirmed. Check the campaign list before trying again.");
      void fetchCampaigns();
    } finally {
      setCampaignDeleting(false);
    }
  };
  const campaignLeads = leads;
  const campaignLeadError = campaignError;
  // Campaign cohort is independent of the worklist's current filters.

  const matchedLeadsForActiveCampaign = useMemo(() => {
    if (!activeDetailCampaign) return [];
    return campaignLeads.filter(
      (l) =>
        matchesCampaign(l, activeDetailCampaign) &&
        campaigns.filter((c) => matchesCampaign(l, c)).length === 1,
    );
  }, [activeDetailCampaign, campaignLeads, campaigns]);
  const [promotionSelection, setPromotionSelection] = useState<{campaignId: string; key: string}>();
  const activePromotionKey = promotionSelection?.campaignId === activeDetailCampaign?.id ? promotionSelection?.key : undefined;
  const shownCampaignLeads = activePromotionKey && activeDetailCampaign
    ? campaignLeads.filter(lead => {
        if (lead.identityReview?.pending || lead.identityLifecycle === 'pending') return false;
        if (campaigns.filter(c => matchesCampaign(lead, c)).length > 1) return false;
        const origin = promotionResultOrigins(lead, activeDetailCampaign)[0];
        return origin && promotionResultKey(origin, activeDetailCampaign) === activePromotionKey;
      })
    : matchedLeadsForActiveCampaign;
  const promotionLabel = (key: string, name?: string) => name || u(
    key === ':invalid' ? 'Invalid promotion attribution' : key === ':unverified' ? 'Unverified promotion' : key === ':untagged' ? 'Untagged visits' : 'Campaign without a promotion link',
  );
  const getTypeIcon = (type: CampaignType | "") => {
    switch (type) {
      case "campus_seminar":
        return <GraduationCap className="w-4 h-4 crm-campaign-muted" />;
      case "enterprise_roadshow":
        return <Briefcase className="w-4 h-4 crm-campaign-muted" />;
      case "webinar_class":
        return <Video className="w-4 h-4 crm-campaign-muted" />;
      case "social_paid_ad":
        return <Flame className="w-4 h-4 crm-campaign-muted" />;
      case "community_referral":
        return <Users className="w-4 h-4 crm-campaign-muted" />;
      case "education_fair":
        return <Award className="w-4 h-4 crm-campaign-muted" />;
      default:
        return <Sparkles className="w-4 h-4 crm-campaign-muted" />;
    }
  };
  return (
    <div
      className="crm-campaigns crm-detail-root space-y-5 animate-in fade-in duration-300"
      data-theme={isLight ? "light" : "dark"}
      data-record-scroll={scrollMode}
      data-campaign-area={campaignArea}
      onKeyDown={containPaneKeys}
      style={
        { "--crm-shell-height": `${shellHeight}px` } as React.CSSProperties
      }
    >
                {canManageCampaigns && campaignDeleteTarget && !isOrganicCampaign(campaignDeleteTarget) && !isEvergreenCampaign(campaignDeleteTarget) && (
                    <AdminDiscardDialog
                      lang={lang}
                      isLight={isLight}
                      tone="danger"
                      busy={campaignDeleting}
                      announceDescription
                      title={u("Delete {name}?", {name: campaignDeleteTarget.name})}
                      description={campaignDeleteError
                        ? campaignUiError(lang, campaignDeleteError)
                        : u("Shared short links and QR codes will stop working after deletion.")}
                      keepLabel={u(campaignDeleteError ? "Close" : "Cancel")}
                      discardLabel={u(campaignDeleting ? "Working…" : "Delete campaign")}
                      onKeep={() => setCampaignDeleteTarget(null)}
                      onDiscard={campaignDeleteError ? undefined : () => void handleDeleteCampaign()}
                    />
                  )}
      {(!requestedCampaign||!activeDetailCampaign)&&<CampaignWorkspaceHeading
        onCreate={!requestedCampaign ? handleOpenCreateWizard : undefined}
        onRefresh={campaignArea === "sources" && canManageCampaigns ? () => {
          setReviewRefresh(value => value + 1);
          onRefreshReviewCounts?.();
        } : !requestedCampaign ? () => void fetchCampaigns() : undefined}
        refreshing={campaignArea === "sources" ? reviewsLoading : isLoading}
        lang={lang}
        title={t("Marketing Campaigns", "营销活动中心")}
        reviewing={campaignArea === "sources"}
        canManage={canManageCampaigns}
        isLight={isLight}
        onOpen={campaignArea === "campaigns" && !requestedCampaign && reviewState.pending ? () => openSourceReview() : undefined}
        onReturn={returnFromSourceReview}
        returnToDetail={Boolean(reviewReturn.current&&new URL(reviewReturn.current.url).searchParams.has("campaign"))}
        headingRef={workspaceHeading}
      />}
      {campaignArea === "sources" && canManageCampaigns && (
        <section aria-label={u("Promotion source exceptions")}>
          <CrmPromotionReviews
            campaignFilter={campaigns.find(
              (c) => c.id === pageParams.get("sourceCampaign"),
            )}
            onClearCampaignFilter={clearPromotionFilter}
            key={workspaceEpoch}
            refreshRevision={reviewRefresh}
            onLoadingChange={setReviewsLoading}
            onStateChange={(state) => {
              materialState.current = state;
            }}
            lang={lang}
            isLight={isLight}
            campaigns={campaigns}
            onChanged={fetchCampaigns}
            onLead={onSelectLeadInCrm && (id => requestLeave(() => onSelectLeadInCrm(id)))}
          />
        </section>
      )}
      {campaignArea === "campaigns" && !requestedCampaign && (
        <section className="campaign-home" aria-label={u("Campaign catalogue")}>
          <CampaignOverview
            lang={lang}
            campaigns={filteredCampaigns}
            expanded={showCampaignOverview}
            onToggle={() => setShowCampaignOverview((v) => !v)}
            loading={isLoading}
            error={campaignError}
            onRetry={() => void fetchCampaigns()}
            isLight={isLight}
          />
          <AdminListToolbar lang={lang} isLight={isLight} count={filteredCampaigns.length} total={campaigns.length}
            filtered={Boolean(searchQuery.trim()||selectedStatus!=='All'||selectedType!=='All')}
            onClear={()=>{setSearchQuery('');setSelectedStatus('All');setSelectedType('All');}}
            search={{label:u('Search campaigns'),placeholder:u('Search name, code, venue or organizer…'),value:searchQuery,onChange:setSearchQuery}}
            sort={{value:listSort==='review'&&(!canManageCampaigns||!promotionReviews.available)?'updated':listSort,onChange:value=>setListSort(campaignListSort(value)),options:[{value:'updated',label:u('Recently updated')},{value:'review',label:u('Most attribution reviews'),disabled:!canManageCampaigns||!promotionReviews.available},{value:'start',label:u('Campaign start date')}]}}>
            <CrmSelect label={u('Campaign status filter')} lang={lang} isLight={isLight} value={selectedStatus} filterBaseline="All" onChange={setSelectedStatus}>
              <option value="All">{u('All statuses')}</option>{CAMPAIGN_STATUS_OPTIONS.map(o=><option key={o.value} value={o.value}>{u(o.labelEn)}</option>)}
            </CrmSelect>
            <CrmSelect label={u('Campaign type filter')} lang={lang} isLight={isLight} value={selectedType} filterBaseline="All" onChange={setSelectedType}>
              <option value="All">{u('All campaign types')}</option>{CAMPAIGN_TYPE_OPTIONS.map(o=><option key={o.value} value={o.value}>{u(o.labelEn)}</option>)}
            </CrmSelect>
            <AdminSingleSelect label={u('Visible columns')} displayValue={u('Visible columns')} lang={lang} isLight={isLight} value="" onChange={()=>{}} multiple
              values={listColumns} onValuesChange={setListColumns} options={[{value:'owner',label:u('Organizer')},{value:'assessed',label:u('Assessed customers')}]}/>
          </AdminListToolbar>
          <p className="campaign-list-count" aria-live="polite">
            {campaignCollectionLabel(filteredCampaigns, lang)}
          </p>
          <p className="campaign-catalogue-scope">
            {u(
              "Current lifetime totals · Customers within your access scope. Campaign statuses are manually maintained; saved links describe configuration, not measured traffic.",
            )}
          </p>
          {canManageCampaigns &&
            reviewState.unavailable && (
              <p className="campaign-hint" role="status">
                {u("Promotion review counts unavailable.")}{" "}
                <button
                  type="button"
                  className="underline"
                  onClick={onRefreshReviewCounts}
                >
                  {u("Retry")}
                </button>
              </p>
            )}
          {campaignError&&<AdminListState lang={lang} state={campaignDenied?'denied':'error'} message={campaignDenied?undefined:u('Campaigns unavailable. Refresh to retry.')} onRetry={campaignDenied?undefined:()=>void fetchCampaigns()}/>}
          {campaignDenied?null:isLoading && !campaigns.length ? (
            <AdminListState lang={lang} state="loading" message={u('Loading campaigns…')}/>
          ) : !filteredCampaigns.length ? (
            <AdminListState lang={lang} state="empty" message={u('No matching campaigns.')}/>
          ) : (
            <>
            <CampaignList
              campaigns={cataloguePage.rows} systemSources={filteredCampaigns.filter(isOrganicCampaign)} columns={listColumns} busy={isLoading} sort={listSort==='review'&&(!canManageCampaigns||!promotionReviews.available)?'updated':listSort}
              lang={lang}
              reviewCounts={promotionReviews}
              onReview={
                canManageCampaigns ? reviewCampaignPromotions : undefined
              }
              onOpen={(c, tab, addPromotion) => openCampaign(c, tab || "overview", addPromotion)}
              onEdit={canManageCampaigns ? (c) => handleOpenEditWizard(c) : undefined}
              onDelete={canManageCampaigns ? c=>{setCampaignDeleteError('');setCampaignDeleteTarget(c);} : undefined}
            />
            <AdminListPagination lang={lang} page={cataloguePage.page} pageCount={cataloguePage.pageCount} busy={isLoading} onPageChange={setListPage}/>
            </>
          )}
        </section>
      )}
      {campaignArea === "campaigns" && requestedCampaign && (
        <div className="campaign-records" data-record-detail="true" data-record-scroll={scrollMode}
          data-sidebar-visible={recordLayout.sidebarVisible}>
          {recordLayout.listNavigation}
          <CrmRecordSidebar {...recordLayout.sidebar} title={u("Campaigns")} count={campaignError?undefined:filteredCampaigns.length}
            selectedId={requestedCampaign} busy={isLoading} busyLabel={u("Loading campaigns…")}
            note={activeDetailCampaign&&!isLoading&&!campaignError&&!filteredCampaigns.some(c=>c.id===requestedCampaign)
              ?u("The current campaign is outside these filters. Its details and draft stay open."):undefined}
            filters={<CrmRecordFilters lang={lang} count={Number(selectedStatus!=="All")+Number(selectedType!=="All")}
                search={<CrmRecordSearch label={u("Search campaigns")}
                  placeholder={u("Search name or code…")} value={searchQuery} onChange={setSearchQuery}/>}>
                <CrmSelect label={u("Campaign status filter")} lang={lang} isLight={isLight}
                  value={selectedStatus} filterBaseline="All" onChange={setSelectedStatus}>
                  <option value="All">{u("All statuses")}</option>
                  {CAMPAIGN_STATUS_OPTIONS.map(o=><option key={o.value} value={o.value}>{u(o.labelEn)}</option>)}
                </CrmSelect>
                <CrmSelect label={u("Campaign type filter")} lang={lang} isLight={isLight}
                  value={selectedType} filterBaseline="All" onChange={setSelectedType}>
                  <option value="All">{u("All campaign types")}</option>
                  {CAMPAIGN_TYPE_OPTIONS.map(o=><option key={o.value} value={o.value}>{u(o.labelEn)}</option>)}
                </CrmSelect>
              </CrmRecordFilters>}
            empty={campaignError?<p className="crm-record-sidebar-message" role="alert">{u("Campaigns unavailable. Refresh to retry.")}</p>
              :isLoading&&!campaigns.length?<p className="crm-record-sidebar-message" role="status">{u("Loading campaigns…")}</p>
              :!filteredCampaigns.length?<p className="crm-record-sidebar-message">
                {u("No matching campaigns.")}{" "}
                <button type="button" className="crm-work-link" onClick={()=>{
                  setSearchQuery("");setSelectedStatus("All");setSelectedType("All");
                }}>{u("Reset filters")}</button>
              </p>:undefined}>
            {[...filteredCampaigns.filter(c=>!isOrganicCampaign(c)),...filteredCampaigns.filter(isOrganicCampaign)].map(c=>
              <CampaignSidebarRow key={c.id} campaign={c} lang={lang} selected={c.id===requestedCampaign}
                onClick={()=>openCampaign(c)} reviewCount={promotionReviews.available?promotionReviews.counts[c.id]:undefined}/>)}
          </CrmRecordSidebar>
          <div className="campaign-detail-column" hidden={recordLayout.listOnly}>
            {requestedCampaign && !activeDetailCampaign && (
              <section aria-live="polite">
                <p>
                  {isLoading
                    ? u("Loading campaign…")
                    : campaignError
                      ? u(
                          "Campaign unavailable. Retry to load its saved information.",
                        )
                      : u("Campaign not found or unavailable to your account.")}
                </p>
                <button
                  className="campaign-workspace-action"
                  onClick={() => void fetchCampaigns()}
                >
                  {u("Retry")}
                </button>
                {recordLayout.headerBack&&<AdminRecordBack target={recordLayout.headerBack}/>}
              </section>
            )}
            {/* Dedicated campaign workspace; normal document scrolling, no overlay. */}
            {activeDetailCampaign && (
              <section
                className="campaign-workpage crm-detail-panel"
                aria-labelledby="campaign-page-title"
              >
                <AdminRecordHeader back={recordLayout.headerBack}
                  title={<CrmRecordTitle id="campaign-page-title" titleRef={pageHeading}
                    title={organicDetail?organicCampaignName(lang):campaignName(activeDetailCampaign,lang)}
                    meta={<code>{activeDetailCampaign.code}</code>}
                    status={<div className="campaign-record-status">
                      {(activeDetailCampaign.presetKey||activeDetailCampaign.systemManaged)&&
                        <span className="campaign-preset-badge">{u("System preset")}</span>}
                      {!presetDetail&&<span className="campaign-workpage-status">{organicDetail?u("Read-only · System source"):
                        u(CAMPAIGN_STATUS_OPTIONS.find(o=>o.value===activeDetailCampaign.status)?.labelEn||activeDetailCampaign.status)}</span>}
                    </div>}/>}
                  actions={<CrmDetailActions label={u("Campaign actions")}
                    secondary={<>
                      {recordLayout.browseAction}
                      {canManageCampaigns&&!organicDetail&&!presetDetail&&<>
                        <AdminPageAction icon={Edit3} label={u("Edit information")} onClick={()=>handleOpenEditWizard(activeDetailCampaign)}/>
                        <AdminPageAction icon={Trash2} label={u("Delete campaign")} onClick={()=>{
                          setCampaignDeleteError("");
                          setCampaignDeleteTarget(activeDetailCampaign);
                        }}/>
                      </>}
                    </>}
                    primary={detailTab==="overview"&&canManageCampaigns&&<AdminPageAction icon={Plus} variant="primary"
                      label={u(activeDetailCampaign.promotionLinks?.length?"Add another promotion link":"Add promotion link")}
                      onClick={()=>setPromotionFormCampaignId(activeDetailCampaign.id)}/>}/>}/>
                {awaitingSavedRead&&campaignError&&<AdminSavedReadError lang={lang} busy={isLoading} onRetry={()=>void fetchCampaigns(false)}/>}
                <AdminDetailTabs
                  id="crm-campaign"
                  contentId="crm-campaign-content"
                  label={u("Campaign sections")}
                  value={detailTab}
                  onChange={(tab, keyboard) =>
                    changeDetailTab(tab as DetailTab, keyboard)
                  }
                  tabs={
                    organicDetail
                      ? [
                          {
                            id: "leads",
                            label: u("Results & customers"),
                            icon: Users,
                          },
                          {
                            id: "info",
                            label: u("Source information"),
                            icon: FileText,
                          },
                        ]
                      : [
                          {
                            id: "overview",
                            label: u("Promotion links"),
                            icon: QrCode,
                          },
                          {
                            id: "info",
                            label: u("Campaign information"),
                            icon: Calendar,
                          },
                          {
                            id: "collaterals",
                            label: u("Materials"),
                            icon: FileText,
                          },
                          {
                            id: "leads",
                            label: u("Results & customers"),
                            icon: Users,
                          },
                        ]
                  }
                />
                <div
                  id="crm-campaign-content"
                  data-admin-scroll="detail"
                  tabIndex={0}
                  className="campaign-workpage-body crm-detail-body space-y-5"
                  role="tabpanel"
                  aria-labelledby={`crm-campaign-tab-${detailTab}`}
                >
                  {/* TAB 1: OVERVIEW */}
                  {detailTab === "overview" && (
                    <div className="space-y-4">
                      <CampaignPromotionLinks
                        lang={lang}
                        key={activeDetailCampaign.id + workspaceEpoch}
                        campaign={activeDetailCampaign}
                        isLight={isLight}
                        adding={addingPromotion}
                        canManage={canManageCampaigns}
                        onCloseForm={() => setPromotionFormCampaignId(undefined)}
                        onSaved={(c) => {
                          updateCampaign(c);
                          setAwaitingSavedRead(true);
                          void fetchCampaigns();
                        }}
                        onStateChange={(state) => {
                          materialState.current = state;
                        }}
                      />
                    </div>
                  )}
                  {detailTab === "info" && (
                    <>
                      {organicDetail ? (
                        <section className="campaign-info-section">
                          <h3>{u("Non-campaign source · System source")}</h3>
                          <p>
                            {u(
                              "Customers whose first registration did not carry a specific campaign code, including entries using the reserved home and organic codes. This does not identify organic search or prove the traffic was unpaid. For example, an advertising link with UTM parameters but no campaign code can appear here. Unknown campaign codes remain separate for verification.",
                            )}
                          </p>
                          <p>
                            {u(
                              "Existing first-touch attribution is retained when a customer returns through another campaign.",
                            )}
                          </p>
                          <p>
                            {u(
                              "This source is read-only. It does not require promotion entries or campaign materials.",
                            )}
                          </p>
                          <dl className="campaign-info-grid">
                            <div>
                              <dt>{u("Source code")}</dt>
                              <dd>
                                <code>{activeDetailCampaign.code}</code>
                              </dd>
                            </div>
                            <div>
                              <dt>{u("Management")}</dt>
                              <dd>{u("System managed")}</dd>
                            </div>
                          </dl>
                        </section>
                      ) : (
                        <CampaignInformation
                          lang={lang}
                          campaign={activeDetailCampaign}
                        />
                      )}
                    </>
                  )}

                  {/* TAB 2: SOURCED LEADS (CLOSED-LOOP) */}
                  {detailTab === "leads" && (
                    <div className="space-y-3">
                      <CrmCampaignMeasures
                        campaigns={[activeDetailCampaign]}
                        lang={lang}
                        isLight={isLight}
                        detail
                        systemSource={organicDetail}
                        scopeLabel={
                          organicDetail ? u("This system source") : undefined
                        }
                      />
                      {!!activeDetailCampaign.promotionResults?.length && (
                        <div className="crm-doc-table-scroll">
                          <table className="crm-doc-table">
                            <caption>{u("Results by promotion link")}</caption>
                            <thead><tr>
                              {["Promotion link", "Attribution method", "Promotion type", "Customers", "Enrollments", "Verified receipts", "Verified refunds", "Net receipts"].map(label =>
                                <th key={label} scope="col">{u(label)}</th>)}
                            </tr></thead>
                            <tbody>{activeDetailCampaign.promotionResults.map(row => (
                              <tr key={row.key}>
                                <th scope="row">
                                  <button type="button" className="campaign-workspace-action" aria-pressed={activePromotionKey === row.key}
                                    onClick={() => setPromotionSelection(activePromotionKey === row.key ? undefined : {campaignId:activeDetailCampaign.id, key:row.key})}>
                                    {promotionLabel(row.key, row.name)}
                                  </button>
                                  {row.source && <small>{row.source} · {row.medium}</small>}
                                </th>
                                <td>{row.attribution ? u(row.attribution === 'manual' ? 'Manually confirmed' : 'System identified') : '—'}</td>
                                <td>{row.kind ? u(row.kind === 'paid' ? 'Paid promotion' : row.kind === 'unpaid' ? 'Unpaid promotion' : 'Unclassified') : '—'}</td>
                                <td>{row.customers}</td><td>{row.enrolled}</td>
                                {[row.received, row.refunded, row.net].map((amount, index) =>
                                  <td key={index}>{formatCurrency(amount,lang)}</td>)}
                              </tr>
                            ))}</tbody>
                          </table>
                        </div>
                      )}
                      {activeDetailCampaign.promotionResults?.some(row=>row.enrollmentJourney)&&(
                        <div className="crm-doc-table-scroll">
                          <table className="crm-doc-table">
                            <caption>{u("Course enrollment by promotion link")}</caption>
                            <thead><tr>
                              {["Promotion link","Saved course records","Seats reserved","Enrollments confirmed after full payment"].map(label=>
                                <th key={label} scope="col">{u(label)}</th>)}
                            </tr></thead>
                            <tbody>{activeDetailCampaign.promotionResults.flatMap(row=>row.enrollmentJourney?[(
                              <tr key={row.key}>
                                <th scope="row">{promotionLabel(row.key,row.name)}</th>
                                <td>{row.enrollmentJourney.submitted}</td><td>{row.enrollmentJourney.seats}</td>
                                <td>{row.enrollmentJourney.confirmed}</td>
                              </tr>
                            )]:[])}</tbody>
                          </table>
                          <p className="crm-work-muted">{u("Saved records include course preferences, waitlists, and applications with a seat. Counts are cumulative.")}</p>
                        </div>
                      )}
                      <div className="flex items-center justify-between text-xs">
                        <span className="text-slate-400">
                          {organicDetail
                            ? u("Customers attributed to this source:")
                            : t(
                                "Leads automatically matched from CRM:",
                                "由该活动短链自动沉淀至 CRM 的潜客学员：",
                              )}
                        </span>
                        <span className="font-bold text-primary-600">
                          {shownCampaignLeads.length}{" "}
                          {organicDetail
                            ? u("Customers")
                            : t("Leads Total", "条线索")}
                        </span>
                      </div>

                      {campaignLeadError ? (
                        <p role="alert">
                          {t(
                            "Campaign customer list unavailable; reopen to retry.",
                            "活动客户列表暂不可用，请重新打开重试。",
                          )}
                        </p>
                      ) : shownCampaignLeads.length === 0 ? (
                        <div
                          className={`p-8 text-center rounded-2xl border ${isLight ? "bg-white border-slate-200" : "bg-slate-900 border-slate-800"}`}
                        >
                          <Users className="w-10 h-10 text-slate-400 mx-auto mb-2 opacity-60" />
                          <p className="text-xs text-slate-400">
                            {organicDetail
                              ? u(
                                  "No customers are attributed to this system source yet.",
                                )
                              : t(
                                  "No leads have entered through this campaign short link yet.",
                                  "暂无学员通过该专属渠道短链完成进线留资。",
                                )}
                          </p>
                        </div>
                      ) : (
                        <div className="space-y-2">
                          {shownCampaignLeads.map((lead) => (
                            <div
                              key={lead.id}
                              className={`p-3.5 rounded-xl border flex items-center justify-between gap-3 transition-all ${isLight ? "bg-white border-slate-200 hover:border-slate-300" : "bg-slate-900 border-slate-800 hover:border-slate-700"}`}
                            >
                              <div className="space-y-1 min-w-0">
                                <div className="flex items-center gap-2">
                                  <span className="font-bold text-xs truncate">
                                    {lead.fullName}
                                  </span>
                                  <span
                                    className={`text-[10px] font-bold px-1.5 py-0.5 rounded-md ${isLight ? "bg-slate-100 text-slate-600" : "bg-slate-800 text-slate-300"}`}
                                  >
                                    {crmValue(lead.tier, lang)}
                                  </span>
                                  <CrmSalesStage stage={lead.currentStage} lang={lang}/>
                                </div>
                                <div className="text-[11px] text-slate-400 flex items-center gap-2">
                                  <span>
                                    {u("WA:")} {lead.whatsapp}
                                  </span>
                                  <span>•</span>
                                  <span className="truncate">
                                    {crmValue(lead.goal, lang)}
                                  </span>
                                </div>
                              </div>

                              <div className="flex items-center gap-2 shrink-0">
                                <JourneyButton leadId={lead.id} lang={lang} isLight={isLight}/>
                                {lead.revenue ? (
                                  <span className="text-xs font-mono font-bold text-emerald-600">
                                    {" "}
                                    {formatCurrency(lead.revenue,lang)}
                                  </span>
                                ) : null}

                                <button
                                  type="button"
                                  onClick={() => {
                                    if (onSelectLeadInCrm) {
                                      onSelectLeadInCrm(lead.id);
                                    }
                                    if (onNavigateTab) {
                                      onNavigateTab("leads");
                                    }
                                  }}
                                  className="px-2.5 py-1 rounded-lg bg-primary-700 hover:bg-primary-800 text-white text-xs font-bold flex items-center gap-1 cursor-pointer"
                                >
                                  <span>{t("View in CRM", "在CRM跟进")}</span>
                                  <ArrowRight className="w-3 h-3" />
                                </button>
                              </div>
                            </div>
                          ))}
                        </div>
                      )}
                    </div>
                  )}

                  {detailTab === "collaterals" && (
                    <CampaignMaterials
                      key={activeDetailCampaign.id + workspaceEpoch}
                      campaign={activeDetailCampaign}
                      lang={lang}
                      isLight={isLight}
                      canEdit={
                        canManageCampaigns &&
                        !organicDetail && !presetDetail
                      }
                      onStateChange={(dirty, busy) => {
                        materialState.current = { dirty, busy };
                      }}
                      onSaved={(c) => {
                        updateCampaign(c);
                        setAwaitingSavedRead(true);
                        void fetchCampaigns();
                      }}
                    />
                  )}
                </div>
              </section>
            )}
          </div>
        </div>
      )}
      {pendingLeave && (
        <AdminDiscardDialog
          lang={lang}
          isLight={isLight}
          onKeep={() => setPendingLeave(null)}
          onDiscard={finishLeave}
        />
      )}
      {editor !== undefined && (
        <CampaignEditor
          campaign={editor}
          lang={lang}
          isLight={isLight}
          onClose={() => setEditor(undefined)}
          onSaved={handleSaved}
        />
      )}
    </div>
  );
}
