import {EnrollmentOrderWhatsApp} from './EnrollmentOrderWhatsApp';
import {publicWhatsAppEntryUrl} from '../utils/publicWhatsAppEntry';
import {EnrollmentWhatsAppPrefill} from './EnrollmentWhatsAppPrefill';
import {mergeWhatsAppContactPrefill,type WhatsAppContactPrefill} from '../utils/whatsappPrefill';
import {EnrollmentOrderMail} from './EnrollmentOrderMail';
import {enrollmentQuoteVersion,type EnrollmentQuote} from '../utils/enrollmentQuote';
import {submitGuestInterest,pendingGuestInterest} from '../services/enrollmentGuestInterest';
import {EnrollmentGuestOrders} from './EnrollmentGuestOrders';
import {EnrollmentTeacherLabel} from './EnrollmentTeacherLabel';
import type {EnrollmentClassIdentity} from '../utils/enrollmentCatalog';
import {EnrollmentClassName} from './EnrollmentClassName';
import {EnrollmentContactFields} from './EnrollmentContactFields';
import {createBrowserUuid} from '../utils/browserUuid';
import {trackEnrollmentStep} from '../utils/analytics';
import {visitorScope} from '../services/visitorScope';
import {preloadEnrollmentNavigation,readEnrollmentClassDetails,type PublicEnrollmentAppointment} from '../services/enrollmentClassDetails';
import {watchReadReconnect} from '../services/readReconnect';
import {readPendingDemand,submitPendingDemand,type DemandReceipt,type PendingDemand} from '../services/enrollmentDemandSubmission';
import {enrollmentDateFormatter,enrollmentTimeZoneLabel,type EnrollmentClassTimeZone} from '../utils/enrollmentDateFormat';
import {enrollmentCodeInput,enrollmentPost,postEnrollmentProof,readEnrollmentAftercareResponse,readEnrollmentOperation,readEnrollmentEmailAddress,readEnrollmentInterestsResponse,readEnrollmentOrderResponse,readEnrollmentOrdersResponse,readEnrollmentBrowserOrdersResponse,recoverEnrollmentOperation,requestEnrollmentEmailCode,signOutEnrollmentEmail,submitEnrollmentInterest,verifyEnrollmentEmail,watchEnrollmentEmailSession} from '../services/enrollmentSession';
import {readVisitorContact,readEnrollmentDraft,writeEnrollmentDraft,subscribeVisitorContact,type VisitorContact} from '../services/visitorContact';
import {getStudentContext} from '../services/studentProfileStorage';
import {enrollmentCodeRequestErrors,enrollmentReadinessMessage} from '../utils/enrollmentReadinessCopy';
import {enrollmentDemandPrefill} from '../utils/enrollmentGuidance';
import {useEnrollmentPhoneField} from './useEnrollmentPhoneField';
import {EnrollmentCodeDeliveryHelp} from './EnrollmentCodeDeliveryHelp';
import {confirmedCodeSends,enrollmentCodeHelpCopy} from '../utils/enrollmentCodeHelp';
import {useEnrollmentCodeResend} from './useEnrollmentCodeResend';
import type {EnrollmentIntakeTools} from './EnrollmentIntake';
import { enrollmentCopy, enrollmentInstant, enrollmentClassTitle,enrollmentFixedLessonDuration,enrollmentPrivateLessonTitle, enrollmentScheduleLabel } from '../utils/enrollmentCatalog';
import { allowsEnrollmentProof, enrollmentOrderTone, enrollmentSeatReviewCopy, enrollmentStatuses } from '../utils/enrollmentOrderStatus';
import type {EnrollmentCancellationFeedback} from '../utils/enrollmentCancellation';
import {enrollmentPhoneDisplay} from '../utils/enrollmentInterests';
import {EnrollmentCancellationDialog,type EnrollmentCancellationKind} from './EnrollmentCancellationDialog';
import {enrollmentProofUploadTimeout,prepareEnrollmentProofFile} from '../utils/enrollmentProofFile';
import { useEffect, useEffectEvent, useLayoutEffect, useMemo, useRef, useState, type MouseEvent, type ReactNode } from 'react';
import { ArrowLeft, ChevronDown, ChevronRight, CircleCheck } from 'lucide-react';
import { useLocation, useNavigate, useSearchParams } from 'react-router-dom';
import {EnrollmentEmailIdentity,maskEnrollmentEmail} from './EnrollmentEmailIdentity';
import {enrollmentOrderReturnParam,EnrollmentJourneyLink,useEnrollmentJourneyState,useEnrollmentRecordReturn} from './EnrollmentJourneyLink';
import {EnrollmentContactInformation,EnrollmentDetailActions,EnrollmentDetailFields,EnrollmentDetailSection,EnrollmentIntakeSummary,EnrollmentListRecord,EnrollmentOrderInformation,EnrollmentPriceActions,EnrollmentRecordActions,EnrollmentRecordCourseFacts,EnrollmentRecordTitleIdentity,EnrollmentRecordStatus,EnrollmentRecordSummary} from './EnrollmentRecordLayout';
import {promotionJourneyUrl} from '../utils/promotionNavigation';
import {isPlainLinkClick} from '../utils/chatJourneyNavigation';
import { formatCurrency } from '../utils/currency';
import type { PublicEnrollmentClass } from '../utils/enrollmentCatalog';
import { readEnrollmentAftercare, type EnrollmentAftercare } from '../utils/enrollmentAftercare';
import {enrollmentSupportPath} from '../utils/enrollmentSupportNavigation';
import { EnrollmentModuleBoundary, lazyEnrollmentModule } from './EnrollmentModuleBoundary';
import { EnrollmentPayment, type EnrollmentOrder as Order } from './EnrollmentPayment';
import {EnrollmentPaymentInformation} from './EnrollmentPaymentInformation';
import {enrollmentExistingTransferCopy,enrollmentPaymentPausedCopy,enrollmentRecordPaymentSummary,type EnrollmentProofDraft,type EnrollmentProofSubmission} from '../utils/enrollmentLearnerPayments';
import { interestOption, waitlistStates } from '../utils/enrollmentInterestCopy';
import { parseEnrollmentInterests, type DemandCriteria, type DemandItem, type Interests } from '../utils/enrollmentInterestRecords';
import { enrollmentRecordClassLookup, sortEnrollmentRecords } from '../utils/enrollmentRecordOrder';
import { enrollmentAssistancePath } from '../utils/enrollmentAssistance';
import { validContactEmail } from '../utils/contactEmail';
import { parseEnrollmentBank } from '../utils/enrollmentBank';
import {SocialProfileIcon,socialProfiles} from './SocialProfileIcon';
import {withSpamFolderHint} from '../utils/enrollmentSpamCopy';

type Language = 'zh' | 'en' | 'id';
type Copy = readonly [string, string, string];
const EnrollmentOrderAftercare = lazyEnrollmentModule(() => import('./EnrollmentOrderAftercare').then(module => module.EnrollmentOrderAftercare));
const EnrollmentOrderResult = lazyEnrollmentModule(() => import('./EnrollmentOrderResult').then(module => module.EnrollmentOrderResult));

function isOrderView<T extends Partial<Order>>(receipt:T|null|undefined,orderId:string):receipt is T & Order {
  return receipt?.id===orderId&&typeof receipt.classId==='string'&&
    typeof receipt.status==='string'&&Object.hasOwn(enrollmentStatuses,receipt.status)&&
    typeof receipt.restored==='boolean'&&Number.isFinite(receipt.received);
}
type OrderSummary = Order & EnrollmentClassIdentity & {teacherType?:'local'|'foreign';schedule?:string;weeklySchedule?:PublicEnrollmentClass['weeklySchedule'];minutes?:number;sessions?:number;opened?:boolean;level:string;firstLesson:string;classCancelled?:boolean;updatedAt?:string;needsPayment?:boolean;invitation?:{id:string;deadline:string;timeZone?:EnrollmentClassTimeZone}};
type EnrollmentListCard = {key:string;active:boolean;completed?:boolean;updatedAt?:string|null;needsAction:boolean;card:ReactNode};
type AssistedApplication={id:string;name:string;quote:EnrollmentClassIdentity&{level:string;format:string;firstLesson:string;schedule:string;price:number;teacherType?:'local'|'foreign'};
  createdAt:string;expiresAt:string;active:boolean};
type ApplicationClass = EnrollmentClassIdentity & {quoteVersion?:string;teacherType?:'local'|'foreign';sessions?:number;minutes?:number; title: string; schedule: string; price: number; detailsPath: string; listPath: string; fromWaitlist?: string };
type InterestRecord = { kind: 'waitlist' | 'demands'; id: string };

type LearnerDraft={email?:string;name?:string;phone?:string;contactName?:string};
type IntentDraft={requestId:string;fingerprint:string;id?:string;previousIntentId?:string};
type ContactDraft=LearnerDraft & {forAnother?:boolean;priority?:boolean;personal?:LearnerDraft;delegate?:LearnerDraft;applicationRequestId?:string;intent?:IntentDraft};
type ApplicationEmailDraft = {email:string; verifying:boolean; challengeId?:string; sendId?:string; resendAt?:number; successfulSends?:number};
const enrollmentCodeReceivedEvent='uper:enrollment-code-received';
const emptyRecordClasses: ReadonlyMap<string,PublicEnrollmentClass> = new Map();
const paymentClassFallbackDelayMs = 300;

type EnrollmentFormProps = {
  classId?: string; language: Language; full?: boolean; demandOnly?: boolean;
  applicationClass?: ApplicationClass; waitlistClass?: PublicEnrollmentClass; mine?: boolean; record?: InterestRecord;
  privateLesson?:PublicEnrollmentAppointment;
  privateLessonNavigation?:{registrationHeading:ReactNode;completionBack:ReactNode};
  listHeading?:string;
  returnAction?: ReactNode;
} & ({payment: true; intakeTools?: never} | {payment?: false; intakeTools: EnrollmentIntakeTools});

function focusPrivateConfirmation(node:HTMLHeadingElement|null) {
  node?.focus();
}

function focusPreferencesEditor(node:HTMLElement|null) {
  node?.focus();
}

export function EnrollmentForm({ classId, language, full = false, demandOnly = false, payment = false, applicationClass, waitlistClass, mine = false, record, returnAction, intakeTools,privateLesson,privateLessonNavigation,listHeading }: EnrollmentFormProps) {
  const t = (text: Copy) => enrollmentCopy(language,text);
  function privateLessonWhatsApp(level:string,period='any') {
    const url=new URL(publicWhatsAppEntryUrl('',window.location.search,'/enrollment',language),window.location.origin);
    const time=interestOption(language,period);
    url.searchParams.set('message',t([
      `你好，我已登记 ${level} 一对一，想确认上课时间。${period==='any'?'':'我偏好的时段是'+time+'。'}`,
      `Hello, I’ve requested ${level} one-to-one lessons and would like to confirm the schedule.${period==='any'?'':' Preferred time: '+time+'.'}`,
      `Halo, saya sudah mengajukan kelas privat ${level} dan ingin mengonfirmasi jadwal.${period==='any'?'':' Waktu pilihan: '+time+'.'}`,
    ]));
    return url.toString();
  }
  const [params,setParams] = useSearchParams();
  const navigate = useNavigate();
  const chatReturnState = useEnrollmentJourneyState();
  const locationKey=useLocation().key;
  const recordReturn=useEnrollmentRecordReturn();
  const orderId = record ? null : params.get('order');
  const [loadedOrder,setOrder] = useState<Order>();
  const order=loadedOrder?.id===orderId ? loadedOrder : undefined;
  const [lastReadOrder,setLastReadOrder] = useState<string | null>(null);
  const [retryingOrder,setRetryingOrder] = useState(false);
  const loadingOrder=!!orderId && (lastReadOrder!==orderId || retryingOrder);
  const [loadedAftercare,setAftercare] = useState<EnrollmentAftercare>();
  const aftercare=order ? loadedAftercare : undefined;
  const [aftercareFailedFor,setAftercareFailedFor] = useState<string>();
  const aftercareFailureNetwork = useRef(0);
  const confirmedPaymentRead=useRef<AbortSignal|undefined>(undefined);
  const [open,setOpen] = useState(!!orderId || !classId || params.get('apply') === '1');
  const [orders,setOrders] = useState<OrderSummary[]>();
  const [assistedApplications,setAssistedApplications] = useState<AssistedApplication[]>([]);
  const [interests,setInterests] = useState<Interests>();
  const [interestsReadFailed,setInterestsReadFailed] = useState(false);
  const listContent=useRef<HTMLDivElement>(null);
  const restoredListKey=useRef<string|undefined>(undefined);
  useLayoutEffect(()=>{
    if(!recordReturn||orderId||record||!listContent.current||restoredListKey.current===locationKey)return;
    if(!interests&&!interestsReadFailed&&/^enrollment-entry-(?:waitlist|demand)-/.test(recordReturn.focus))return;
    const frame=requestAnimationFrame(()=>{
      if(!listContent.current)return;
      const entry=document.getElementById(recordReturn.focus)??
        document.getElementById(recordReturn.focus.replace(/-(?:pay|invite|balance|apply|matches)$/,''));
      const inside=entry&&listContent.current.contains(entry);
      const target=inside?entry:document.getElementById('enrollment-mine-heading');
      if(inside){
        const history=entry.closest<HTMLDetailsElement>('details.enrollment-history');
        if(history)history.open=true;
        window.scrollTo({top:recordReturn.scrollY,behavior:'instant'});
        if(history)entry.scrollIntoView({block:'nearest',behavior:'instant'});
      }
      target?.focus({preventScroll:true});
      restoredListKey.current=locationKey;
    });
    return ()=>cancelAnimationFrame(frame);
  });
  // The list can batch optional class details with its waitlist and preferences.
  const recordClassesReady = payment || mine && (!!interests || interestsReadFailed);
  const orderClassId=payment||mine ? order?.classId : undefined;
  const classInfo=aftercare?.currentClass;
  const hasOrderClassInfo=!!(classInfo?.level&&classInfo.format&&classInfo.period&&
    typeof classInfo.schedule==='string'&&typeof classInfo.opened==='boolean');
  const loadingTransferInstructions=payment&&!!order?.bank&&!params.has('view')&&
    (order.status==='awaiting_payment'||order.payment?.action==='top_up'&&params.get('proof')==='balance'||
      !order.payment&&order.status==='partial'&&params.get('proof')==='upload')&&!order.restored;
  // The verified aftercare response already includes the class shown on order details.
  const needsOrderClass=!!order&&!hasOrderClassInfo &&
    (loadingTransferInstructions || aftercareFailedFor===order.id || !!aftercare);
  const classLookup=useMemo(()=>{
    if (orderClassId) return needsOrderClass ? orderClassId : '';
    if (!recordClassesReady) return '';
    return enrollmentRecordClassLookup(orders,interests,record);
  },[recordClassesReady,orderClassId,needsOrderClass,orders,interests,record]);
  const [classDetails,setClassDetails] = useState<{key:string;byId:ReadonlyMap<string,PublicEnrollmentClass>}>();
  const recordClasses = classDetails?.key===classLookup ? classDetails.byId : emptyRecordClasses;
  useEffect(() => {
    if (!classLookup) return;
    const controller=new AbortController();
    const collected = new Map<string,PublicEnrollmentClass>();
    const failedIds=new Set<string>();
    const reconnect=watchReadReconnect(()=>void readClassDetails([...failedIds],false),{foregroundOnly:true});
    async function readClassDetails(ids:readonly string[],allowRetry:boolean) {
      const signal=AbortSignal.any([controller.signal,AbortSignal.timeout(15000)]);
      await readEnrollmentClassDetails(ids,signal,{
        includeAvailability: false,
        onTemporaryFailure: ids => {
          for(const id of ids)failedIds.add(id);
        },
        onBatch: rows => {
          for(const row of rows)collected.set(row.id,row);
          setClassDetails({key:classLookup,byId:new Map(collected)});
        },
      });
      if(allowRetry&&!controller.signal.aborted&&failedIds.size)reconnect.failed();
      else reconnect.stop();
    }
    // Aftercare normally supplies the class information. Keep the public
    // lookup as a fallback when aftercare is slow or incomplete.
    let timer:ReturnType<typeof setTimeout>|undefined;
    const load=()=>void readClassDetails(classLookup.split(','),true);
    if(payment&&orderClassId)timer=setTimeout(load,paymentClassFallbackDelayMs);
    else load();
    return ()=>{clearTimeout(timer);controller.abort();reconnect.stop();};
  },[classLookup,payment,orderClassId]);
  const tab = ['orders','waitlist','demands'].find(value=>value===params.get('tab')) || 'all';
  function selectTab(value: string) {
    const next = new URLSearchParams(params);
    if (value === 'all') next.delete('tab');
    else next.set('tab', value);
    setParams(next, { replace: true, preventScrollReset: true, state:chatReturnState });
    setEditDemand(undefined);
  }
  const [editDemand,setEditDemand] = useState<DemandItem>();
  const appointmentEditButton=useRef<HTMLButtonElement>(null);
  const demandEditButton=useRef<HTMLButtonElement>(null);
  const [joined,setJoined] = useState(false);
  const [lastSeatWaitlist,setLastSeatWaitlist] = useState<{id:string;classId:string;email:string;waiting:boolean}>();
  const [savedDemand,setSavedDemand] = useState<DemandReceipt>();
  const [hasNoSeat,setHasNoSeat] = useState(full);
  const [owner]=useState(visitorScope);
  const mounted=useRef(false);
  useLayoutEffect(()=>{
    mounted.current=true;
    return ()=>{mounted.current=false;};
  },[]);
  const formActive=()=>mounted.current&&visitorScope()===owner;
  const formKey=payment?'payment:'+orderId:classId?(waitlistClass||full?'waitlist:':'apply:')+classId:privateLesson?'private-lesson:'+privateLesson.id:demandOnly?'demand':'mine';
  const emailDraftKey=formKey+':email-verification';
  const [savedDraft]=useState(()=>readEnrollmentDraft<ContactDraft>(owner,formKey)??{});
  const draftRef=useRef(savedDraft);
  const submittedApplication=useRef<ContactDraft|undefined>(savedDraft.applicationRequestId?savedDraft:undefined);
  const applicationIntent=useRef<IntentDraft|undefined>(savedDraft.intent);
  const [contact]=useState<VisitorContact>(()=>readVisitorContact(owner)??getStudentContext()?.leadProfile??{});
  function saveDraft(patch:ContactDraft) {
    if(submittedApplication.current&&!Object.hasOwn(patch,'applicationRequestId'))return;
    draftRef.current={...draftRef.current,forAnother,...patch};
    writeEnrollmentDraft(owner,formKey,draftRef.current);
  }
  function clearDraft() {
    submittedApplication.current=undefined;
    draftRef.current={};
    writeEnrollmentDraft(owner,formKey);
    writeEnrollmentDraft(owner,emailDraftKey);
    applicationIntent.current=undefined;
  }
  const [forAnother,setForAnother]=useState(savedDraft.forAnother??(Object.keys(savedDraft).length?false:contact.forAnother===true));
  const [editingContact,setEditingContact]=useState(false);
  const prefillTouched=useRef<Partial<Record<keyof WhatsAppContactPrefill,boolean>>>({});
  const [email,updateEmail] = useState(savedDraft.email ?? (payment?'':contact.email??''));
  const [contactName,setContactName]=useState(savedDraft.contactName??(forAnother?contact.fullName??'':''));
  const [quoteToConfirm,setQuoteToConfirm]=useState<EnrollmentQuote>();
  const [acceptedQuote,setAcceptedQuote]=useState<EnrollmentQuote>();
  const guestOrderAccess=useRef(false);
  const isIntake=!!(classId||demandOnly||waitlistClass||privateLesson);
  const [name,updateName] = useState(savedDraft.name ?? (forAnother||!isIntake?'':contact.fullName??''));
  const [phone,updatePhone] = useState(savedDraft.phone ?? (isIntake?contact.whatsapp??'':''));
  const setEmail=(value:string)=>{prefillTouched.current.email=true;updateEmail(value);saveDraft({email:value});};
  const setName=(value:string)=>{updateName(value);saveDraft({name:value});};
  const setPhone=(value:string)=>{prefillTouched.current.phone=true;updatePhone(value);saveDraft({phone:value});};
  const {ContactPhoneInput, EnrollmentDemandForm, rememberVisitorContact} = intakeTools ?? {};
  const phoneField = useEnrollmentPhoneField(language,phone,intakeTools?.phoneValidation);

  const [priority,updatePriority] = useState(savedDraft.priority??true);
  const setPriority=(value:boolean)=>{updatePriority(value);saveDraft({priority:value});};
  const [savedEmailDraft]=useState(()=>{
    const draft=readEnrollmentDraft<ApplicationEmailDraft>(owner,emailDraftKey);
    if(draft&&draft.email===email.trim().toLowerCase())return draft;
  });
  const [challenge,setChallenge] = useState(savedEmailDraft?.challengeId);
  const [successfulCodeSends,setSuccessfulCodeSends] = useState(savedEmailDraft?.challengeId?confirmedCodeSends(savedEmailDraft,savedEmailDraft.challengeId):0);
  const [resendAt,setResendAt] = useState(savedEmailDraft?.resendAt);
  const resendCountdown=useEnrollmentCodeResend(resendAt,language);
  const [code,setCode] = useState('');
  const [verificationStep,setVerificationStep] = useState(applicationClass?false:savedEmailDraft?.verifying??false);
  const [sendingCode,setSendingCode] = useState(false);
  const [sessionAddress,setSessionAddress]=useState('');
  const emailCheck = useRef(0);
  const recordsEmail = useRef('');
  const recordRead = useRef<AbortController | undefined>(undefined);
  const orderRead = useRef<AbortController | undefined>(undefined);
  const operationReceiptRead = useRef<AbortController | undefined>(undefined);
  const [checkingRecords,setCheckingRecords] = useState(!!mine&&!orderId);
  const [privateReadRevision,setPrivateReadRevision] = useState(0);
  const enteredEmailField = useRef<HTMLInputElement>(null);
  const applicationHeading = useRef<HTMLHeadingElement>(null);
  const currentEmail = email.trim().toLowerCase();
  const emailConfirmed = sessionAddress === currentEmail && !!currentEmail;
  useEffect(()=>{
    function readConfirmedCode(){
      const saved=readEnrollmentDraft<ApplicationEmailDraft>(owner,emailDraftKey);
      if(saved?.email===currentEmail&&saved.challengeId&&!saved.sendId){
        setChallenge(saved.challengeId);
        setResendAt(saved.resendAt);
        setSuccessfulCodeSends(confirmedCodeSends(saved,saved.challengeId));
      }
    }
    // The sender may belong to an earlier mount of this same form.
    window.addEventListener(enrollmentCodeReceivedEvent,readConfirmedCode);
    readConfirmedCode();
    return ()=>window.removeEventListener(enrollmentCodeReceivedEvent,readConfirmedCode);
  },[owner,emailDraftKey,currentEmail]);
  const canSummarize = !forAnother && emailConfirmed && !!name.trim() && phoneField.valid;
  const [verified,setVerified] = useState(false);
  const [browserOrders,setBrowserOrders] = useState(false);
  const browserListAccess=useRef(false);
  const [findingOtherOrders,setFindingOtherOrders]=useState(false);
  const [busy,setBusy] = useState(false);
  const [pendingApplication,setPendingApplication]=useState(Boolean(savedDraft.applicationRequestId));
  const [checkingApplicationReceipt,setCheckingApplicationReceipt]=useState(false);
  const [applicationRecovery,setApplicationRecovery]=useState<{requestId:string;afterNetworkRevision?:number}|undefined>(()=>
    savedDraft.applicationRequestId?{requestId:savedDraft.applicationRequestId}:undefined);
  const applicationDraftLocked=busy||pendingApplication;
  const personOption=<label className="enrollment-learner-switch">
    <input type="checkbox" checked={forAnother} disabled={applicationDraftLocked} onChange={event=>{
      const another=event.target.checked;
      const drafts=draftRef.current;
      setForAnother(another);
      setEditingContact(false);
      const saved=another?drafts.delegate:drafts.personal;
      const defaults=readVisitorContact(owner)??contact;
      const next={
        email:saved?.email??defaults.email??'',
        name:saved?.name??(another?'':defaults.fullName??''),
        phone:saved?.phone??defaults.whatsapp??'',
        contactName:saved?.contactName??(another?defaults.fullName??'':''),
      };
      editEmail(next.email);
      updateName(next.name);
      updatePhone(next.phone);
      setContactName(next.contactName);
      saveDraft({...next,forAnother:another,[another?'personal':'delegate']:{email,name,phone,contactName}});
    }}/>
    {t(['我在替他人填写','I’m filling this in for someone else','Saya mengisi untuk orang lain'])}
  </label>;
  const [error,setError] = useState('');
  useEffect(()=>{
    if (payment || challenge || verified || verificationStep || applicationDraftLocked) return;
    return subscribeVisitorContact(owner,contact=>{
      const edits=draftRef.current;
      if(edits.email===undefined)updateEmail(contact.email??'');
      if(isIntake){
        if(!forAnother&&edits.name===undefined)updateName(contact.fullName??'');
        if(edits.phone===undefined)updatePhone(contact.whatsapp??'');
        if(forAnother&&edits.contactName===undefined)setContactName(contact.fullName??'');
      }
    });
  },[owner,forAnother,payment,challenge,verified,verificationStep,applicationDraftLocked,isIntake]);
  const [requestId,setRequestId] = useState(() => savedDraft.applicationRequestId??createBrowserUuid());
  const running=useRef(false);
  const proofKey='proof:'+orderId;
  const proofTransferKey=proofKey+':transfer';
  const [pendingProof,setPendingProof]=useState(()=>payment?readEnrollmentDraft<string>(owner,proofKey):undefined);
  const [checkingProofReceipt,setCheckingProofReceipt]=useState(false);
  const [submittingProof,setSubmittingProof]=useState(false);
  const [receiptCheck,setReceiptCheck]=useState<{verdict:'missing'|'unavailable';orderId:string;file:File;transfer:EnrollmentProofSubmission}>();
  const [proofNeedsCheck,setProofNeedsCheck]=useState(false);
  const proofUpload=useRef<AbortController|undefined>(undefined);
  const [proofRecovery,setProofRecovery]=useState<{uploadId:string;afterNetworkRevision?:number}|undefined>(()=>
    pendingProof?{uploadId:pendingProof}:undefined);
  const [proofReadFailure,setProofReadFailure]=useState<'unavailable'|'not_found'>();
  const [confirmedProofOrderId,setConfirmedProofOrderId]=useState<string>();
  const [file,setFile] = useState<File>();
  const [proofTransfer,setProofTransfer] = useState<EnrollmentProofDraft>({amount:'',reference:''});
  const [paymentRefresh,setPaymentRefresh] = useState<'checking'|'failed'>();
  const networkRevision=useRef(0);
  useEffect(()=>{
    const onOnline=()=>{networkRevision.current++;};
    window.addEventListener('online',onOnline);
    return ()=>window.removeEventListener('online',onOnline);
  },[]);
  const [cancellationTarget,setCancellationTarget]=useState<{kind:EnrollmentCancellationKind;id:string}>();
  const [cancellationDraft,setCancellationDraft]=useState<EnrollmentCancellationFeedback>();
  const [cancellationUnconfirmed,setCancellationUnconfirmed]=useState(false);
  const cancellationRecovery=useRef<{id:string;email:string;owner:string;feedback:EnrollmentCancellationFeedback}|undefined>(undefined);
  const base = '/api/enrollment';
  function updateProofTransfer(next:typeof proofTransfer) {
    setReceiptCheck(undefined);
    setProofTransfer(next);
    const email=recordsEmail.current;
    if(!payment||!orderId||!email)return;
    writeEnrollmentDraft(owner,proofTransferKey,next.amount||next.reference||next.transferId?{email,...next}:undefined);
  }
  function persistEmailStep(verifying:boolean, challengeId?:string, sendId?:string) {
    writeEnrollmentDraft<ApplicationEmailDraft>(owner,emailDraftKey,{email:currentEmail,verifying,challengeId,sendId,resendAt:challengeId?resendAt:undefined,successfulSends:challengeId?successfulCodeSends:0});
  }
  function invalidateEmailConfirmation() {
    emailCheck.current++;
    setSessionAddress('');
  }
  function markEmailVerified() {
    emailCheck.current++;
    setSessionAddress(currentEmail);
  }
  async function readOrderData(read:(request:AbortSignal)=>Promise<void>) {
    orderRead.current?.abort();
    const request=new AbortController();
    orderRead.current=request;
    try { await read(request.signal); }
    catch(error) { if(!request.signal.aborted)throw error; }
    finally { if(orderRead.current===request)orderRead.current=undefined; }
  }
  async function readAftercare(path:string,address:string,request:AbortSignal):Promise<EnrollmentAftercare|undefined> {
    const response=await readEnrollmentAftercareResponse(path,address,request,()=>networkRevision.current);
    if(response?.status===401)throw Error('enrollment_verification_required');
    if(request.aborted||visitorScope()!==owner)return;
    const details=readEnrollmentAftercare(response?.data);
    if(!details)aftercareFailureNetwork.current=networkRevision.current;
    return details;
  }
  function getOrder(id:string, allowEarlyPayment = false, onPaymentChecked?:()=>void) {
    const expected=recordsEmail.current||currentEmail;
    const path=base+'/orders/'+encodeURIComponent(id);
    return readOrderData(async request=>{
      const response=await readEnrollmentOrderResponse(path,validContactEmail(expected)?expected:'',request,
        ()=>networkRevision.current,()=>(payment||mine)&&!document.hidden&&formActive());
      if(request.aborted||!formActive())return;
      if (response?.status === 401) throw Error('enrollment_verification_required');
      if (response?.status === 404) throw Error('enrollment_order_not_found');
      if (!response?.ok) throw Error('enrollment_order_read_failed');
      const data=response.data as (Partial<Order> & {verifiedEmail?:string;accessEmail?:string;guestAccess?:boolean}) | undefined;
      if (!isOrderView(data,id) || !Number.isFinite(data.price) || typeof data.deadline !== 'string' || !Number.isFinite(Date.parse(data.deadline)) ||
        (data.verifiedEmail !== undefined && !validContactEmail(data.verifiedEmail))) throw Error('enrollment_order_read_failed');
      const {verifiedEmail:provenEmail,accessEmail,bank,...details}=data;
      const address=provenEmail??accessEmail;
      guestOrderAccess.current=data.guestAccess===true;
      const validBank=parseEnrollmentBank(bank);
      const nextOrder={...details,contactEmail:address,bank:validBank??undefined,bankDetailsInvalid:bank!==undefined&&!validBank};
      const serverDate=Date.parse(response.headers.get('Date') ?? '');
      nextOrder.serverClockOffsetMs=Number.isFinite(serverDate)?serverDate-Date.now():undefined;
      const verifiedAddress=address??expected;
      const showPayment = nextOrder.status === 'awaiting_payment' ||
        (nextOrder.payment?.action==='top_up'&&params.get('proof')==='balance'&&!nextOrder.restored) ||
        (!nextOrder.payment&&nextOrder.status==='partial'&&params.get('proof')==='upload'&&!nextOrder.restored);
      const renderEarly=allowEarlyPayment && payment && !params.has('view') && address && showPayment && nextOrder.bank;
      if(renderEarly) {
        // The order endpoint has verified ownership and suppresses bank details for a cancelled class.
        recordsEmail.current=verifiedAddress;
        setAftercare(undefined);
        setAftercareFailedFor(undefined);
        setOrder(nextOrder);
        setLastReadOrder(id);
        setRetryingOrder(false);
        confirmedPaymentRead.current=request;
        onPaymentChecked?.();
      } else if (!order && address && ['proof_review','partial','paid'].includes(nextOrder.status)) {
        // The verified order can show its status while aftercare is loading.
        // Payment, transfer and refund controls still wait for their own checks.
        recordsEmail.current=verifiedAddress;
        setAftercare(undefined);
        setAftercareFailedFor(undefined);
        setOrder(nextOrder);
      }
      const nextAftercare=await readAftercare(path,verifiedAddress,request);
      if(request.aborted)return;
      recordsEmail.current=verifiedAddress;
      setAftercare(nextAftercare);
      setAftercareFailedFor(nextAftercare?undefined:id);
      setOrder(nextOrder);
      setMineRefreshFailedFor(previous=>previous===id?undefined:previous);
      setProofReadFailure(undefined);
      if(!renderEarly)onPaymentChecked?.();
    });
  }
  function retryOrderRead(id: string) {
    return run(async release => {
      setRetryingOrder(true);
      try { await getOrder(id,true,payment?release:undefined); }
      finally { setRetryingOrder(false); }
    });
  }
  function retryAftercare(id:string) {
    return readOrderData(async request=>{
      const next=await readAftercare(base+'/orders/'+encodeURIComponent(id),recordsEmail.current,request);
      if(request.aborted)return;
      setAftercare(next);
      setAftercareFailedFor(next?undefined:id);
    });
  }
  function clearOrders() {
    recordRead.current?.abort();
    setVerified(false);
    setBrowserOrders(false);
    browserListAccess.current=false;
    setOrders(undefined);
    setAssistedApplications([]);
    setInterests(undefined);
    setInterestsReadFailed(false);
    setEditDemand(undefined);
    setCancellationTarget(undefined);
  }
  function clearPrivateRecords() {
    clearOrders();
    orderRead.current?.abort();
    operationReceiptRead.current?.abort();
    proofUpload.current?.abort();
    setProofNeedsCheck(false);
    if(payment){
      const uploadId=readEnrollmentDraft<string>(owner,proofKey);
      if(uploadId)setProofRecovery({uploadId});
    }
    setOrder(undefined);
    setAftercare(undefined);
    setAftercareFailedFor(undefined);
    setFile(undefined);
    setReceiptCheck(undefined);
    setProofTransfer({amount:'',reference:''});
    setPaymentRefresh(undefined);
    setProofReadFailure(undefined);
    setConfirmedProofOrderId(undefined);
  }
  function requireEmailVerification() {
    invalidateEmailConfirmation();
    setChallenge(undefined);
    setSuccessfulCodeSends(0);
    setResendAt(undefined);
    setCode('');
    clearPrivateRecords();
    if(applicationClass){setVerificationStep(true);persistEmailStep(true);}
    else writeEnrollmentDraft(owner,emailDraftKey);
  }
  useEffect(()=>{
    let interruptedFirstRead=false;
    const check=async(isLatest:()=>boolean,signal:AbortSignal,sessionChanged:boolean)=>{
      const revision=++emailCheck.current;
      const displayedAddress=recordsEmail.current;
      if(sessionChanged&&!displayedAddress&&(recordRead.current||orderRead.current)){
        // An initial private read may have used the old cookie before it could confirm an address.
        recordRead.current?.abort();
        orderRead.current?.abort();
        interruptedFirstRead=true;
      }
      const address=await readEnrollmentEmailAddress(signal);
      if(!isLatest()||revision!==emailCheck.current||visitorScope()!==owner)return;
      // A temporary failure on focus does not prove expiry. Cross-tab changes fail closed.
      if(address===undefined&&!sessionChanged)return false;
      setSessionAddress(address??'');
      if(displayedAddress&&recordsEmail.current===displayedAddress&&displayedAddress!==address&&(!guestOrderAccess.current||sessionChanged)){
        recordsEmail.current='';
        clearPrivateRecords();
        setPrivateReadRevision(value=>value+1);
      } else if(browserListAccess.current||sessionChanged&&!displayedAddress){
        if(sessionChanged)clearPrivateRecords();
        setPrivateReadRevision(value=>value+1);
      }
      if(interruptedFirstRead){
        if(address===undefined)return false;
        interruptedFirstRead=false;
        if(address)setPrivateReadRevision(value=>value+1);
      }
      return address!==undefined;
    };
    return watchEnrollmentEmailSession(check,true);
  },[owner]);
  async function readRecords(read:(signal:AbortSignal)=>Promise<unknown>) {
    recordRead.current?.abort();
    const request=new AbortController();
    recordRead.current=request;
    try {
      await read(request.signal);
    } catch(error) {
      if(!request.signal.aborted)throw error;
    } finally {
      if(recordRead.current===request)recordRead.current=undefined;
    }
  }
  async function readInterests(address:string, request:AbortSignal, {
    preserveEmailChallenge=false, confirmSession=!!record,
  } = {}) {
    setInterestsReadFailed(false);
    try {
      const response=await readEnrollmentInterestsResponse(address,request,()=>networkRevision.current);
      if(request.aborted||visitorScope()!==owner)return;
      if(response?.status===401){if(!preserveEmailChallenge)requireEmailVerification();return false;}
      if(!response?.ok)throw Error('enrollment_failed');
      const data=response.data as {verifiedEmail?:unknown}|null;
      const interests=parseEnrollmentInterests(data);
      if(confirmSession){
        const verifiedAddress=data?.verifiedEmail??address;
        if(typeof verifiedAddress!=='string'||!validContactEmail(verifiedAddress)||(address&&verifiedAddress!==address))throw Error('enrollment_failed');
        recordsEmail.current=verifiedAddress;
        setVerified(true);
      }
      setInterests(interests);
    } catch {
      if(request.aborted||visitorScope()!==owner)return;
      if(record&&!verified)throw Error('enrollment_records_read_failed');
      setInterestsReadFailed(true);
    }
  }
  function refreshInterests() {
    return readRecords(request => readInterests(recordsEmail.current, request));
  }
  function getRecords(preserveEmailChallenge=false, refreshRelated=true) {
    const expected=recordsEmail.current||(!mine||orderId?currentEmail:'');
    if(record)return readRecords(request=>readInterests(expected,request,{preserveEmailChallenge}));
    const hasRelated=!classId&&!demandOnly&&!payment;
    return readRecords(async request=>{
      const [response,browserResponse]=await Promise.all([
        readEnrollmentOrdersResponse(expected,request,()=>networkRevision.current),
        mine&&!orderId?readEnrollmentBrowserOrdersResponse(request,()=>networkRevision.current):Promise.resolve(null),
      ]);
      if(request.aborted||visitorScope()!==owner)return;
      const browserData=browserResponse?.data as {orders?:OrderSummary[];scope?:string}|undefined;
      const validRows=(rows:unknown):rows is OrderSummary[]=>Array.isArray(rows)&&rows.every(row=>typeof row?.id==='string'&&isOrderView(row,row.id)&&typeof row.level==='string'&&typeof row.firstLesson==='string'&&(row.updatedAt==null||typeof row.updatedAt==='string'));
      if(mine&&!orderId&&(!browserResponse?.ok||browserData?.scope!=='browser'||!validRows(browserData.orders)))throw Error('enrollment_records_read_failed');
      const fromBrowser=browserData?.orders??[];
      if (response?.status === 401) {
        if(fromBrowser.length){
          recordsEmail.current='';
          setOrders(fromBrowser);setAssistedApplications([]);setInterests(undefined);setInterestsReadFailed(false);
          browserListAccess.current=true;setBrowserOrders(true);setVerified(false);setCheckingRecords(false);
          return;
        }
        // No browser grants and no proven mailbox: historical lookup still needs OTP.
        if(!preserveEmailChallenge)requireEmailVerification();
        return;
      }
      const data=response?.data as {orders?:OrderSummary[];applications?:AssistedApplication[];verifiedEmail?:string}|undefined;
      if (!Array.isArray(data?.orders) || data.orders.some(row => typeof row?.id !== 'string' ||
        !isOrderView(row,row.id) || typeof row.level !== 'string' || typeof row.firstLesson !== 'string' ||
        (row.updatedAt!=null&&typeof row.updatedAt!=='string') ||
        (row.invitation!=null&&(typeof row.invitation.id!=='string'||typeof row.invitation.deadline!=='string'))) ||
        (data.applications !== undefined && (!Array.isArray(data.applications) || data.applications.some(row =>
          typeof row?.id !== 'string' || typeof row.quote?.firstLesson !== 'string' ||
          (row.createdAt!=null&&typeof row.createdAt!=='string') ||
          (row.active&&(typeof row.expiresAt!=='string'||!Number.isFinite(Date.parse(row.expiresAt))))))) ||
        (data.verifiedEmail !== undefined && (!validContactEmail(data.verifiedEmail) || (expected && data.verifiedEmail!==expected)))) {
        // The related records endpoint verifies the same email independently.
        // An unavailable order list need not hide the learner's other records.
        if(mine&&hasRelated&&!interests){
          const authorized=await readInterests(expected,request,{preserveEmailChallenge,confirmSession:true});
          if(request.aborted||visitorScope()!==owner||authorized===false)return;
        }
        throw Error('enrollment_records_read_failed');
      }
      const verifiedAddress: string = data.verifiedEmail ?? expected;
      browserListAccess.current=false;setBrowserOrders(false);setFindingOtherOrders(false);
      recordsEmail.current=verifiedAddress;
      setOrders([...new Map([...fromBrowser,...data.orders].map(row=>[row.id,row])).values()]);
      setAssistedApplications(data.applications??[]);
      setVerified(true);
      setCheckingRecords(false);
      if (hasRelated&&refreshRelated) await readInterests(verifiedAddress,request);
    });
  }
  function retryRecordsRead() {
    return run(async () => {
      if (!verified) setCheckingRecords(true);
      try { await getRecords(false,!interests); }
      finally { setCheckingRecords(false); }
    });
  }
  useEffect(()=>{
    const ordersFailed=error==='enrollment_records_read_failed';
    if(!mine||orderId||(!ordersFailed&&!interestsReadFailed))return;
    const retry=()=>{
      if(document.hidden||running.current||recordRead.current||!formActive())return;
      if(ordersFailed)void retryRecordsRead();
      else if(verified)void run(refreshInterests);
    };
    const onVisible=()=>{if(navigator.onLine!==false)retry();};
    window.addEventListener('online',retry);
    document.addEventListener('visibilitychange',onVisible);
    return ()=>{
      window.removeEventListener('online',retry);
      document.removeEventListener('visibilitychange',onVisible);
    };
  },[mine,orderId,error,interestsReadFailed,verified,interests,owner]);
  useEffect(() => setHasNoSeat(full),[full]);
  useEffect(() => {
    if(!orderId || savedDraft.email===''&&(mine||payment)){
      setLastReadOrder(orderId);
      return;
    }
    setError('');
    let active=true;
    void getOrder(orderId,true).catch(reason=>{
      if(active){setOrder(undefined);setAftercare(undefined);setError(reason.message);}
    }).finally(()=>{if(active)setLastReadOrder(orderId);});
    return ()=>{active=false;orderRead.current?.abort();};
  },[orderId,privateReadRevision]);
  const showListForMissingOrder=mine&&error==='enrollment_order_not_found';
  useEffect(() => {
    let active=true;
    if (open && (!mine || !orderId || showListForMissingOrder) && !payment && !applicationClass && !demandOnly && !waitlistClass) {
      if (savedDraft.email === undefined || validContactEmail(currentEmail)) {
        if (!verified && mine) setCheckingRecords(true);
        void getRecords(!!savedEmailDraft?.challengeId).catch(reason=>{if(active)setError(reason.message);}).finally(()=>{if(active)setCheckingRecords(false);});
      } else setCheckingRecords(false);
    } else setCheckingRecords(false);
    return ()=>{active=false;recordRead.current?.abort();};
  },[open,classId,orderId,showListForMissingOrder,privateReadRevision]);
  const currentOrderId=order?.id;
  useEffect(()=>()=>operationReceiptRead.current?.abort(),[owner,orderId,classId]);
  useEffect(()=>{
    const address=recordsEmail.current;
    if (!payment || !currentOrderId || !pendingProof || !address || busy || !proofRecovery || proofRecovery.uploadId!==pendingProof) return;
    const {afterNetworkRevision}=proofRecovery;
    const path=base+'/orders/'+encodeURIComponent(currentOrderId)+'/proofs/'+encodeURIComponent(pendingProof)+'/result';
    return recoverEnrollmentOperation<Order>({
      path,email:address,waitForConnection:afterNetworkRevision===networkRevision.current,
      isCurrent:()=>!running.current&&formActive()&&recordsEmail.current===address,
      matchesOrder:receipt=>isOrderView(receipt,currentOrderId),
      onChecking:setCheckingProofReceipt,
      onResult:result=>{
        setProofRecovery(undefined);
        if(result.state==='saved')finishProof(result.order);
        else if(result.uploadActive===false){
          storePendingProof(undefined);
          setError('enrollment_upload_expired');
        }else setProofNeedsCheck(true);
      },
      onUnavailable:()=>setProofNeedsCheck(true),
      onVerificationRequired:()=>{
        requireEmailVerification();
        setError('enrollment_verification_required');
      },
    });
  },[payment,currentOrderId,pendingProof,owner,busy,proofRecovery]);
  useEffect(()=>{
    if(!payment||!currentOrderId||!recordsEmail.current)return;
    const draft=readEnrollmentDraft<typeof proofTransfer & {email:string}>(owner,proofTransferKey);
    if(draft?.email===recordsEmail.current&&typeof draft.amount==='string'&&typeof draft.reference==='string')
      setProofTransfer({amount:draft.amount,reference:draft.reference,transferId:draft.transferId});
  },[payment,currentOrderId,owner,proofTransferKey]);
  const [mineRefreshFailedFor,setMineRefreshFailedFor]=useState<string>();
  const [mineRefreshChecking,setMineRefreshChecking]=useState(false);
  async function refreshMineOrder() {
    const address=recordsEmail.current;
    if(!order||!address||!formActive()||running.current||orderRead.current)return;
    const id=order.id;
    setMineRefreshChecking(true);
    try {
      await getOrder(id);
    } catch(cause) {
      if(!formActive()||recordsEmail.current!==address)return;
      const reason=(cause as Error).message;
      if(reason==='enrollment_verification_required'||reason==='enrollment_order_not_found'){
        requireEmailVerification();
        setError(reason);
      }else setMineRefreshFailedFor(id);
    } finally {
      setMineRefreshChecking(false);
    }
  }
  const recheckMineOrder=useEffectEvent(()=>void refreshMineOrder());
  const watchMineOrder=mine&&!payment&&!!order&&
    ['awaiting_payment','proof_review','partial','paid_cancelled','refunding'].includes(order.status);
  useEffect(()=>{
    if(!watchMineOrder)return;
    let wasHidden=document.hidden;
    const onVisibility=()=>{
      if(document.hidden){wasHidden=true;return;}
      if(!wasHidden)return;
      wasHidden=false;
      recheckMineOrder();
    };
    document.addEventListener('visibilitychange',onVisibility);
    return ()=>document.removeEventListener('visibilitychange',onVisibility);
  },[watchMineOrder,currentOrderId]);
  const visiblePaymentOrderId=payment?currentOrderId:undefined;
  useEffect(()=>{
    if(!visiblePaymentOrderId)return;
    let wasHidden=document.hidden;
    const onVisibility=()=>{
      if(document.hidden){wasHidden=true;return;}
      if(!wasHidden)return;
      wasHidden=false;
      void refreshPaymentOrder(visiblePaymentOrderId);
    };
    document.addEventListener('visibilitychange',onVisibility);
    return ()=>document.removeEventListener('visibilitychange',onVisibility);
  },[visiblePaymentOrderId,params]);
  useEffect(()=>{
    if((!payment&&!mine)||!orderId)return;
    const failedOrderRead=!visiblePaymentOrderId&&error==='enrollment_order_read_failed';
    const onOnline=()=>{
      if(document.hidden)return;
      if(visiblePaymentOrderId&&paymentRefresh==='failed')void refreshPaymentOrder(visiblePaymentOrderId);
      else if(visiblePaymentOrderId&&proofReadFailure==='unavailable'&&!running.current&&!orderRead.current)
        void refreshSavedProof(visiblePaymentOrderId);
      else if(failedOrderRead)void retryOrderRead(orderId);
    };
    const onVisible=()=>{if(failedOrderRead&&navigator.onLine!==false)onOnline();};
    window.addEventListener('online',onOnline);
    document.addEventListener('visibilitychange',onVisible);
    return ()=>{
      window.removeEventListener('online',onOnline);
      document.removeEventListener('visibilitychange',onVisible);
    };
  },[payment,mine,orderId,visiblePaymentOrderId,paymentRefresh,proofReadFailure,error,params]);
  useEffect(()=>{
    if(!currentOrderId||aftercareFailedFor!==currentOrderId)return;
    const retryMissingAftercare=()=>{
      const address=recordsEmail.current;
      if(document.hidden||running.current||orderRead.current||!address||!formActive())return;
      stop();
      void retryAftercare(currentOrderId).catch(cause=>{
        if(formActive()&&recordsEmail.current===address&&(cause as Error).message==='enrollment_verification_required'){
          requireEmailVerification();
          setError('enrollment_verification_required');
        }
      });
    };
    const onVisible=()=>{if(navigator.onLine!==false)retryMissingAftercare();};
    const stop=()=>{
      window.removeEventListener('online',retryMissingAftercare);
      document.removeEventListener('visibilitychange',onVisible);
    };
    window.addEventListener('online',retryMissingAftercare);
    // Payment already revalidates the entire order when it returns to the foreground.
    if(mine&&!payment)document.addEventListener('visibilitychange',onVisible);
    // Reconnection can arrive after the failed read but before React installs this listener.
    if(aftercareFailureNetwork.current!==networkRevision.current)retryMissingAftercare();
    return stop;
  },[currentOrderId,aftercareFailedFor,mine,payment,owner]);
  async function refreshPaymentOrder(id:string) {
    // A later foreground return may replace an outstanding aftercare read.
    // An in-flight order check already keeps payment details hidden.
    if(running.current||!recordsEmail.current||
      (orderRead.current&&orderRead.current.signal!==confirmedPaymentRead.current))return;
    const address=recordsEmail.current;
    setPaymentRefresh('checking');
    try {
      await getOrder(id,true,()=>setPaymentRefresh(undefined));
    } catch(error) {
      const reason=(error as Error).message;
      if(recordsEmail.current!==address)return;
      if(reason==='enrollment_verification_required'||reason==='enrollment_order_not_found'){
        requireEmailVerification();
        setError(reason);
      }else setPaymentRefresh('failed');
    }
  }
  useEffect(() => {
    if (!verificationStep&&error!=='enrollment_already_has_seat') return;
    window.scrollTo(0, 0);
    applicationHeading.current?.focus();
  },[verificationStep,error]);
  const lostSeatWaitlist = error==='enrollment_class_full' ? applicationClass?.fromWaitlist : undefined;
  const stillWaiting=lastSeatWaitlist?.id===lostSeatWaitlist&&lastSeatWaitlist?.classId===classId&&lastSeatWaitlist?.email===currentEmail
    ? lastSeatWaitlist?.waiting : undefined;
  useEffect(() => {
    if (!lostSeatWaitlist || !classId || !validContactEmail(currentEmail)) return;
    const target={id:lostSeatWaitlist,classId,email:currentEmail};
    const controller = new AbortController();
    const {signal}=controller;
    async function check(retryDuringRead:boolean) {
      const response=await readEnrollmentInterestsResponse(currentEmail,signal,retryDuringRead?()=>networkRevision.current:undefined);
      if(signal.aborted||visitorScope()!==owner)return;
      if(response?.ok){
        const data=response.data as {verifiedEmail?:unknown}|null;
        if(data?.verifiedEmail!==target.email)return;
        try {
          const {waitlist}=parseEnrollmentInterests(data);
          const waiting=waitlist.some(row=>row.id===target.id&&row.classId===target.classId&&row.state==='waiting');
          setLastSeatWaitlist({...target,waiting});
        }catch{/* Keep the waitlist link when the server did not confirm its state. */}
      }else if(retryDuringRead&&(!response||response.status===408||response.status>=500)){
        window.addEventListener('online',onOnline,{once:true});
      }
    }
    const onOnline=()=>{if(visitorScope()===owner)void check(false);};
    void check(true);
    return ()=>{
      controller.abort();
      window.removeEventListener('online',onOnline);
    };
  }, [lostSeatWaitlist,classId,currentEmail,owner]);
  async function run(action: (release:()=>void) => Promise<void>) {
    if (running.current) return;
    running.current=true;
    setBusy(true);
    setError('');
    let released=false;
    // Payment can release the form after its order read while aftercare continues.
    // A finishing background read must not reset a later operation's busy state.
    const release=()=>{
      if(released)return;
      released=true;
      running.current=false;
      setBusy(false);
    };
    try { await action(release); } catch (cause) {
      if(!formActive()||cause instanceof DOMException&&cause.name==='AbortError')return;
      const message=(cause as Error).message || 'enrollment_failed';
      if (message==='enrollment_class_full') {
        setLastSeatWaitlist(undefined);
        setHasNoSeat(true);
        window.scrollTo(0,0);
      }
      if (message==='enrollment_seat_available') setHasNoSeat(false);
      if(!pendingApplication&&['enrollment_intent_unavailable','enrollment_intent_changed'].includes(message)){
        applicationIntent.current=undefined;saveDraft({intent:undefined});setChallenge(undefined);setCode('');
      }
      if (message==='enrollment_verification_required') requireEmailVerification();
      if(message==='enrollment_already_has_seat')settleExistingApplication();
      if(message==='enrollment_quote_changed')await refreshApplicationQuote();
      setError(message);
    }
    finally { release(); }
  }
  async function requestCode() {
    if(resendAt&&resendAt>Date.now())return;
    const sendId=createBrowserUuid();
    const currentSend=()=>readEnrollmentDraft<ApplicationEmailDraft>(owner,emailDraftKey)?.sendId===sendId;
    persistEmailStep(!!applicationClass,challenge,sendId);
    setSendingCode(true);
    try {
      const intentId=applicationClass&&!pendingApplication?await ensureApplicationIntent():undefined;
      const sent=await requestEnrollmentEmailCode(email,language,!classId&&!demandOnly?'mine':'apply',intentId);
      // Another visit to the same form may have changed the address or sent a newer code.
      if(!currentSend())return;
      const sends=confirmedCodeSends(readEnrollmentDraft<ApplicationEmailDraft>(owner,emailDraftKey),sent.challengeId);
      setSuccessfulCodeSends(sends);
      setChallenge(sent.challengeId);
      setResendAt(sent.resendAt);
      // Clear an unchanged code from an older challenge, even when the new message arrives first.
      if(challenge)setCode(current=>current===code?'':current);
      writeEnrollmentDraft<ApplicationEmailDraft>(owner,emailDraftKey,{email:currentEmail,verifying:!!applicationClass,...sent,successfulSends:sends});
      window.dispatchEvent(new Event(enrollmentCodeReceivedEvent));
    } catch (cause) {
      if(currentSend())throw cause;
    } finally {
      setSendingCode(false);
    }
  }
  function sendCode() { return run(requestCode); }
  function beginApplicationVerification() {
    return run(async()=>{
      saveDraft({email,name,phone,priority});
      const previous=applicationIntent.current?.id;
      const intent=await ensureApplicationIntent();
      setVerificationStep(true);
      if(challenge&&previous===intent)persistEmailStep(true,challenge);
      else {setChallenge(undefined);setCode('');await requestCode();}
    });
  }
  function verify() {
    return run(async release => {
      await verifyEnteredEmail();
      if(!payment)rememberVisitorContact?.(owner,{email});
      clearDraft();
      recordsEmail.current=currentEmail;
      if (orderId) {
        try { await getOrder(orderId,payment,payment?release:undefined); }
        catch(error) {
          if(payment&&(error as Error).message==='enrollment_order_not_found'){
            recordsEmail.current='';
            requireEmailVerification();
          }
          throw error;
        }
      }
      else if (!classId) await getRecords();
      else setVerified(true);
      const recovery=cancellationRecovery.current;
      if(orderId&&recovery?.id===orderId&&recovery.email===currentEmail&&recovery.owner===owner){
        cancellationRecovery.current=undefined;
        setCancellationDraft(recovery.feedback);
        setCancellationTarget({kind:'order',id:orderId});
        setError('enrollment_cancel_reconfirm');
      }
    });
  }
  function sourceQuery() {
    const source=new URLSearchParams(params);
    source.set('lang',language);
    return source.toString();
  }
  function openApplicationResult(result:Pick<Order,'id'>) {
    // Keep the original receipt lookup available if the learner left this form.
    if(!formActive())return;
    if(typeof result?.id!=='string'||!result.id)throw Error('enrollment_operation_unconfirmed');
    trackEnrollmentStep('enrollment_seat_reserved',result.id);
    setApplicationRecovery(undefined);
    if(!forAnother&&(emailConfirmed||applicationClass))rememberVisitorContact?.(owner,{fullName:name,email,whatsapp:phone});
    clearDraft();
    const next=new URLSearchParams(params);
    next.set('order',result.id);
    next.delete('apply');
    navigate('/enrollment/payment?' + next.toString(), { replace:true,state:chatReturnState });
  }
  async function checkApplication() {
    if(!applicationClass)await verifyEnteredEmail();
    if(!formActive())return;
    if(submittedApplication.current?.email!==email)throw Error('enrollment_operation_unconfirmed');
    await confirmApplicationReceipt();
  }
  function settleExistingApplication(){
    submittedApplication.current=undefined;
    saveDraft({applicationRequestId:undefined});
    setPendingApplication(false);setApplicationRecovery(undefined);setVerificationStep(false);
    setError('enrollment_already_has_seat');
  }
  async function readApplicationReceipt() {
    const result=await readCurrentOperationReceipt(base+'/applications/results/'+encodeURIComponent(applicationIntent.current?.requestId??requestId),
      currentEmail||recordsEmail.current,receipt=>receipt.classId===classId);
    if(result.state==='unconfirmed'&&result.issue==='enrollment_already_has_seat')throw Error('enrollment_already_has_seat');
    return result.state==='saved'?result.order:undefined;
  }
  async function confirmApplicationReceipt() {
    try {
      const saved=await readApplicationReceipt();
      if(!formActive())return;
      if(!saved)throw Error('enrollment_operation_unconfirmed');
      openApplicationResult(saved);
    } catch(error) {
      if(!formActive())return;
      if((error as Error).message==='enrollment_operation_unconfirmed'){
        setApplicationRecovery({requestId,afterNetworkRevision:networkRevision.current});
      }
      throw error;
    }
  }
  const hasApplicationClass=!!applicationClass;
  useEffect(()=>{
    if(hasApplicationClass&&classId&&!full)trackEnrollmentStep('enrollment_application_start');
  },[hasApplicationClass,classId,full]);
  useEffect(()=>{
    if(!hasApplicationClass||busy||!pendingApplication||applicationRecovery?.requestId!==requestId)return;
    const {afterNetworkRevision}=applicationRecovery;
    const path=base+'/applications/results/'+encodeURIComponent(requestId);
    return recoverEnrollmentOperation<Order>({
      path,email:currentEmail,waitForConnection:afterNetworkRevision===networkRevision.current,
      isCurrent:()=>!running.current&&formActive(),
      matchesOrder:receipt=>receipt.classId===classId,
      onChecking:setCheckingApplicationReceipt,
      onResult:result=>{
        setApplicationRecovery(undefined);
        if(result.state==='saved')openApplicationResult(result.order);
        else if(result.issue==='enrollment_already_has_seat')settleExistingApplication();
      },
      onVerificationRequired:()=>{
        setApplicationRecovery(undefined);
        requireEmailVerification();
        setError('enrollment_verification_required');
      },
    });
  },[hasApplicationClass,classId,currentEmail,emailConfirmed,busy,pendingApplication,applicationRecovery,requestId,owner]);
  async function submitApplication() {
    if(!formActive())return;
    if(pendingApplication){
      const original=submittedApplication.current;
      if(original?.email!==email)throw Error('enrollment_operation_unconfirmed');
      const saved=await readApplicationReceipt();
      if(!formActive())return;
      if(saved){openApplicationResult(saved);return;}
      if(original.name!==name||original.phone!==phone||original.priority!==priority)throw Error('enrollment_operation_unconfirmed');
    }
    saveDraft({email,name,phone,priority,applicationRequestId:applicationIntent.current?.requestId??requestId});
    setApplicationRecovery(undefined);
    submittedApplication.current=draftRef.current;
    setPendingApplication(true);
    let result;
    try {
      result=await enrollmentPost(base+'/applications',{classId,name,phone,priority,forAnother,requestId:applicationIntent.current?.requestId??requestId,...(forAnother?{contactName}:{}),source:sourceQuery(),
        ...(applicationIntent.current?.id?{intentId:applicationIntent.current.id}:{})},
        currentEmail||recordsEmail.current,AbortSignal.timeout(15000));
    } catch(cause){
      if(!formActive())return;
      const status=(cause as {status?:number}).status;
      const message=(cause as Error).message;
      if((status&&status>=400&&status<500&&![401,408,409,425,429].includes(status))||
          ['enrollment_class_full','enrollment_class_unavailable','enrollment_quote_changed'].includes(message)||message.startsWith('enrollment_intake_')){
        submittedApplication.current=undefined;
        saveDraft({applicationRequestId:undefined});
        setPendingApplication(false);
        setRequestId(createBrowserUuid());
        throw cause;
      }
      if(message==='enrollment_verification_required'||message==='enrollment_already_has_seat')throw cause;
      if(status&&status<500&&status!==408)throw Error('enrollment_operation_unconfirmed');
    }
    if(!formActive())return;
    if(typeof result?.id==='string'&&result.id){openApplicationResult(result);return;}
    // The application may have committed before its response was lost.
    await confirmApplicationReceipt();
  }
  const apply = () => phoneField.check() && run(submitApplication);
  async function ensureApplicationIntent(){
    if(!applicationClass)return undefined;
    if(pendingApplication&&applicationIntent.current?.id)return applicationIntent.current.id;
    const fingerprint=JSON.stringify([classId,email.trim().toLowerCase(),name.trim(),phone.trim(),forAnother,priority,forAnother?contactName:null]);
    let intent=applicationIntent.current;
    if(!intent||intent.fingerprint!==fingerprint){
      intent={requestId:createBrowserUuid(),fingerprint,...(intent?.id?{previousIntentId:intent.id}:{})};
      applicationIntent.current=intent;setRequestId(intent.requestId);saveDraft({intent});
    }
    if(!intent.id){
      let saved:{intentId?:string;requestId?:string};
      const chatAnchor=chatReturnState?.chatRecommendation?.anchor;
      const chatOrigin=chatAnchor&&{conversationId:chatAnchor.conversationId,messageId:chatAnchor.messageId};
      try{saved=await enrollmentPost(base+'/application-intents',{...intent,classId,email,name,phone,priority,forAnother,chatOrigin,...(forAnother?{contactName}:{}),quoteVersion:acceptedQuote?.version??applicationClass?.quoteVersion??enrollmentQuoteVersion({...applicationClass!,id:classId}),language,source:sourceQuery()},undefined,AbortSignal.timeout(15000));}
      catch(error){const status=(error as {status?:number}).status;if(status&&status>=400&&status<500&&status!==408)throw error;throw Error('enrollment_intent_unconfirmed');}
      if(!formActive()||applicationIntent.current?.requestId!==intent.requestId)throw Error('enrollment_intent_changed');
      if(typeof saved?.intentId!=='string'||!saved.intentId||typeof saved.requestId!=='string'||!saved.requestId)throw Error('enrollment_intent_unconfirmed');
      intent={...intent,id:saved.intentId,requestId:saved.requestId};applicationIntent.current=intent;setRequestId(intent.requestId);saveDraft({intent});
    }
    return intent.id;
  }
  async function verifyEnteredEmail() {
    if (emailConfirmed) return;
    if (!challenge || code.length!==6) throw Error('enrollment_verification_required');
    await verifyEnrollmentEmail(email,challenge,code,pendingApplication?undefined:applicationIntent.current?.id);
    markEmailVerified();
  }
  function verifyApplication() {
    return run(async () => {
      if(forAnother&&!contactName.trim())throw Error('enrollment_invalid_application');
      await ensureApplicationIntent();
      await submitApplication();
    });
  }
  async function refreshApplicationQuote(){
    if(!applicationIntent.current?.id)return;
    try{
      const response=await fetch(base+'/application-intents/'+applicationIntent.current.id+'/quote',{cache:'no-store'});
      if(!response.ok)return;
      const quote=await response.json();
      if(typeof quote.version==='string'&&Number.isSafeInteger(quote.price)&&formActive())setQuoteToConfirm(quote);
    }catch{/* Keep the explicit price-change state until a fresh quote can be read. */}
  }
  function acceptApplicationQuote(){return run(async()=>{
    if(!quoteToConfirm||!applicationIntent.current?.id)return;
    try{const quote=await enrollmentPost(base+'/application-intents/'+applicationIntent.current.id+'/quote',{version:quoteToConfirm.version});setAcceptedQuote(quote);setQuoteToConfirm(undefined);await submitApplication();}
    catch(cause){if((cause as Error).message==='enrollment_intent_already_ordered'){await confirmApplicationReceipt();return;}throw cause;}
  });}
  function editEmail(value: string) {
    setEmail(value);
    setChallenge(undefined);
    setSuccessfulCodeSends(0);
    setResendAt(undefined);
    writeEnrollmentDraft(owner,emailDraftKey);
    setCode('');
    setError('');
  }
  function changeRecordsEmail() {
    recordsEmail.current='';
    editEmail('');
    clearPrivateRecords();
  }
  function signOutEmail() {
    void run(async()=>{
      await signOutEnrollmentEmail(recordsEmail.current);
      invalidateEmailConfirmation();
      changeRecordsEmail();
    });
  }
  function upload(transfer:EnrollmentProofSubmission) {
    if (!order || !file || checkingProofReceipt) return;
    setReceiptCheck(undefined);
    return run(async () => {
      const controller=new AbortController();
      proofUpload.current=controller;
      try { await submitProof(transfer,order,file,controller.signal); }
      finally { if(proofUpload.current===controller)proofUpload.current=undefined; }
    });
  }
  async function submitProof(transfer:EnrollmentProofSubmission,order:Order,file:File,signal:AbortSignal) {
    setConfirmedProofOrderId(undefined);
    setProofReadFailure(undefined);
    const path=base+'/orders/'+encodeURIComponent(order.id)+'/proofs';
    const expected=recordsEmail.current||currentEmail;
    const current=()=>formActive()&&!signal.aborted;
    let reservation:{uploadId:string;transport?:'binary-v1'}|undefined;
    if(pendingProof){
      const result=await readCurrentOperationReceipt(path+'/'+pendingProof+'/result',expected,receipt=>isOrderView(receipt,order.id));
      if(!current())return;
      if(result.state==='saved'){finishProof(result.order);return;}
      // The binary-aware start endpoint can recheck the same receipt under
      // the order lock and refresh an eligible upload before sending bytes.
      if(result.uploadActive!==false && result.proofTransport!=='binary-v1')reservation={uploadId:pendingProof};
    }
    const proof=await prepareEnrollmentProofFile(file);
    if(!current())return;
    if(!proof)throw Error('enrollment_invalid_proof');
    if(!reservation){
      const result=await enrollmentPost(path+'/start',pendingProof?{previousUploadId:pendingProof}:{},expected,
        AbortSignal.any([signal,AbortSignal.timeout(15000)]));
      if(!current())return;
      if(result?.state==='saved'){
        finishProof(result.order);
        return;
      }
      reservation=result;
    }
    const uploadId=reservation?.uploadId;
    if(typeof uploadId!=='string'||!uploadId)throw Error('enrollment_operation_unconfirmed');
    storePendingProof(uploadId);
    setSubmittingProof(true);
    let saved;
    try{
      const metadata={uploadId,...transfer};
      const deadline=()=>AbortSignal.any([signal,AbortSignal.timeout(enrollmentProofUploadTimeout(proof.size,reservation?.transport))]);
      if(reservation?.transport==='binary-v1'){
        saved=await postEnrollmentProof(path+'/finish',proof,metadata,expected,deadline());
      }else{
        const encoded=await new Promise<string>((resolve,reject)=>{
          const reader=new FileReader();
          reader.onerror=reject;
          reader.onload=()=>resolve(String(reader.result).split(',')[1]||'');
          reader.readAsDataURL(proof);
        });
        if(!current())return;
        saved=await enrollmentPost(path+'/finish',{...metadata,mime:proof.type,encoded},expected,deadline());
      }
    }
    catch(cause){
      if(!current())return;
      const message=(cause as Error).message;
      if(['enrollment_invalid_proof','enrollment_upload_expired','enrollment_invalid_proof_amount','enrollment_invalid_proof_transfer','enrollment_origin_rejected'].includes(message)){
        storePendingProof(undefined);
        throw cause;
      }
      if(message==='enrollment_verification_required'||message==='enrollment_already_has_seat')throw cause;
      // The upload can finish on the server even when its response is lost.
      await checkProofResult(order.id,uploadId,expected);
      return;
    } finally {
      setSubmittingProof(false);
    }
    if(!current())return;
    if(saved?.state==='receipt_check'){
      setReceiptCheck({verdict:saved.receiptCheck==='unavailable'?'unavailable':'missing',orderId:order.id,file,transfer});
      return;
    }
    setReceiptCheck(undefined);
    if(isOrderView(saved,order.id))finishProof(saved);
    else await checkProofResult(order.id,uploadId,expected);
  }
  function storePendingProof(id?:string){
    setProofRecovery(undefined);
    setProofNeedsCheck(false);
    setPendingProof(id);
    writeEnrollmentDraft(owner,proofKey,id);
  }
  function finishProof(saved:Order){
    if(!formActive())return;
    if(!order||!isOrderView(saved,order.id))throw Error('enrollment_operation_unconfirmed');
    trackEnrollmentStep('enrollment_proof_saved',saved.id);
    setError(current=>current==='enrollment_operation_unconfirmed'?'':current);
    // A supplemental proof can be saved without changing the order's payment status.
    setConfirmedProofOrderId(saved.status==='proof_review'?undefined:saved.id);
    storePendingProof(undefined);
    setFile(undefined);
    updateProofTransfer({amount:'',reference:''});
    setOrder(previous=>previous?.id===saved.id?{...previous,...saved}:previous);
    navigate(orderPath(saved.id),{replace:true,state:chatReturnState});
    window.scrollTo(0,0);
  }
  async function refreshSavedProof(id:string){
    if(!formActive())return;
    const address=recordsEmail.current;
    if(!address)return;
    try{await getOrder(id);}
    catch(error){
      if(!formActive()||recordsEmail.current!==address)return;
      const reason=(error as Error).message;
      if(reason==='enrollment_verification_required'){
        requireEmailVerification();
        setError('enrollment_verification_required');
        return;
      }
      setProofReadFailure(reason==='enrollment_order_not_found'?'not_found':'unavailable');
    }
  }
  async function checkProof(){
    if(!order||!pendingProof)return;
    await checkProofResult(order.id,pendingProof,recordsEmail.current||currentEmail);
  }
  async function readCurrentOperationReceipt(path:string,email:string,matchesOrder:(order:Order)=>boolean) {
    if(visitorScope()!==owner)throw Error('enrollment_verification_required');
    const controller=new AbortController();
    operationReceiptRead.current=controller;
    try{
      return await readEnrollmentOperation<Order>(path,email,controller.signal,()=>networkRevision.current,matchesOrder);
    }finally{
      if(operationReceiptRead.current===controller)operationReceiptRead.current=undefined;
    }
  }
  async function checkProofResult(id:string,uploadId:string,expectedEmail:string){
    const path=base+'/orders/'+encodeURIComponent(id)+'/proofs/'+encodeURIComponent(uploadId)+'/result';
    try {
      const result=await readCurrentOperationReceipt(path,expectedEmail,receipt=>isOrderView(receipt,id));
      if(result.state==='unconfirmed'&&result.uploadActive===false){
        storePendingProof(undefined);
        throw Error('enrollment_upload_expired');
      }
      if(result.state!=='saved')throw Error('enrollment_operation_unconfirmed');
      finishProof(result.order);
    } catch(error) {
      if((error as Error).message==='enrollment_operation_unconfirmed'&&formActive()&&recordsEmail.current===expectedEmail){
        setProofNeedsCheck(true);
        setProofRecovery({uploadId,afterNetworkRevision:networkRevision.current});
      }
      throw error;
    }
  }
  const join = () => phoneField.check() && run(async () => {
    if(waitlistClass){await saveGuestRequest({kind:'waitlist',classId,phone,name,email,forAnother,...(forAnother?{contactName}:{}),source:sourceQuery()});return;}
    await submitEnrollmentInterest('waitlist',{classId,phone,name,source:sourceQuery()},currentEmail||recordsEmail.current);
    if(waitlistClass&&!forAnother)rememberVisitorContact?.(owner,{fullName:name,email,whatsapp:phone});
    clearDraft();
    setJoined(true);
  });
  async function submitDemand(request:PendingDemand,recovering:boolean,preserveDraft=false) {
    const saved=await submitPendingDemand(owner,currentEmail,request,recovering);
    if(!formActive())return;
    if(!request.forAnother)rememberVisitorContact?.(owner,{fullName:request.name,email:currentEmail,whatsapp:request.criteria.phone});
    if(!preserveDraft){
      clearDraft();
      writeEnrollmentDraft(owner,formKey+':criteria');
    }
    setSavedDemand(saved);
  }
  function savePreferences(data: Parameters<React.ComponentProps<EnrollmentIntakeTools['EnrollmentDemandForm']>['onSave']>[0]) {
    void run(async () => {
      if (demandOnly) {
        await saveGuestRequest({kind:privateLesson?'private':'preferences',criteria:data.criteria,name,email,phone,forAnother,...(forAnother?{contactName}:{}),...(privateLesson?{appointmentId:privateLesson.id}:{}),source:sourceQuery()});
      }
      else {
        await enrollmentPost(base+'/demands',{...data,source:sourceQuery()},recordsEmail.current);
        setEditDemand(undefined);
        await refreshInterests();
      }
    });
  }
  async function saveGuestRequest(payload:Record<string,unknown>,preserveDraft=false){
    const saved=await submitGuestInterest(owner,formKey,payload);
    if(!formActive())return;
    if(saved.state==='existing')throw Error('enrollment_interest_existing');
    if(saved.state==='seat_available'){setHasNoSeat(false);throw Error('enrollment_seat_available');}
    if(saved.state==='unavailable')throw Error('enrollment_class_unavailable');
    if(!preserveDraft){clearDraft();writeEnrollmentDraft(owner,formKey+':criteria');}
    if(payload.forAnother===false)rememberVisitorContact?.(owner,{fullName:String(payload.name),email:String(payload.email),whatsapp:String(payload.phone)});
    if(saved.kind==='waitlist')setJoined(true);
    else setSavedDemand({id:saved.id!,quote:saved.quote});
  }
  function withdrawWaitlist(id:string) {
    void run(async () => {
      await enrollmentPost(base+'/waitlist/'+encodeURIComponent(id)+'/withdraw',{},recordsEmail.current);
      await refreshInterests();
    });
  }
  const publicQuery = '?lang='+language;
  const mineLink=promotionJourneyUrl('/enrollment/mine'+publicQuery,params);
  const joinText=t(['加入候补','Join waitlist','Masuk daftar tunggu']);
  const applyText=t(['申请这个班','Apply for this class','Daftar kelas ini']);
  const errors: Record<string, Copy> = {
    enrollment_invitation_expired:['邀请已到期。请刷新查看可转班次。','This invitation has expired. Refresh to check available classes.','Undangan kedaluwarsa. Muat ulang untuk melihat kelas.'],
    enrollment_aftercare_conflict:['报名状态已变化，请刷新后再操作。','Your enrollment has changed. Refresh before trying again.','Pendaftaran berubah. Muat ulang sebelum melanjutkan.'],
    enrollment_class_full:['班次已满，报名资料已保存，尚未创建订单，无需付款。销售可协助选择其他班次。','The class is full. Your details are saved; no order or payment is due. Sales can help find another class.','Kelas penuh. Data tersimpan; pesanan belum dibuat dan belum perlu membayar. Sales dapat membantu memilih kelas lain.'],
    enrollment_seat_available:['现在有空位，可以申请这个班。','A seat is available. You can apply now.','Ada kursi tersedia. Anda dapat mendaftar.'],
    enrollment_demand_conflict:['这条需求已更新或撤回，请刷新后查看。','This request has changed or been withdrawn. Refresh to review.','Permintaan berubah atau ditarik. Muat ulang.'],
    enrollment_appointment_unavailable:['该一对一课程暂不可登记。','This one-to-one course is unavailable.','Kelas privat ini tidak tersedia.'],
    enrollment_demand_previous_unconfirmed:['上次提交还未确认。请先重试上次提交，你刚修改的内容会保留为草稿。','Your previous submission is unconfirmed. Retry it first. Your edits will stay in your draft.','Pengiriman sebelumnya belum dikonfirmasi. Coba kirim ulang terlebih dahulu. Perubahan tetap tersimpan sebagai draf.'],
    enrollment_interest_unconfirmed:['暂时无法确认提交结果。可在「我的报名」查看，或用相同信息重试。','We could not confirm the submission. Check My enrollments or retry with the same details.','Pengiriman belum dapat dikonfirmasi. Periksa Pendaftaran saya atau coba lagi dengan data yang sama.'],
    enrollment_interest_existing:['本次没有新增记录。请验证邮箱后查询已有报名或需求；你提交的资料已保留。','No new record was added. Verify your email to check existing enrollments or requests. Your submitted details are saved.','Tidak ada catatan baru. Verifikasi email untuk memeriksa pendaftaran atau permintaan sebelumnya. Data Anda tersimpan.'],
    ...enrollmentCodeRequestErrors,
    enrollment_withdraw_reason_invalid:['请选择撤回原因，或填写不超过 300 字的说明。','Select a reason for withdrawing or enter up to 300 characters.','Pilih alasan penarikan atau masukkan keterangan hingga 300 karakter.'],
    enrollment_cancel_transfer_confirmation_required:['请先确认尚未转账。已转账请提交凭证。','Confirm you have not made a transfer. If you have paid, submit proof.','Konfirmasi bahwa Anda belum transfer. Jika sudah, kirim bukti.'],
    enrollment_cancel_unconfirmed:['取消结果尚未确认。请先查询结果，不要重复提交。','Cancellation is unconfirmed. Check its result before submitting again.','Hasil pembatalan belum terkonfirmasi. Periksa hasil sebelum mengirim lagi.'],
    enrollment_cancel_reconfirm:['访问权限已恢复。请核对当前状态后，再确认是否取消。','Access restored. Review the current status and confirm cancellation again.','Akses pulih. Periksa status terbaru lalu konfirmasi pembatalan kembali.'],
    enrollment_cancel_reason_invalid:['请选择取消原因，或填写不超过 300 字的说明。','Select a cancellation reason or enter up to 300 characters.','Pilih alasan pembatalan atau masukkan keterangan hingga 300 karakter.'],
    enrollment_cancel_not_available:['当前报名无法自行取消。请刷新核对是否已提交凭证、已到账或已超时。','This enrollment can no longer be canceled here. Refresh to check whether a proof was submitted, payment was verified, or the deadline passed.','Pendaftaran ini tidak lagi bisa dibatalkan di sini. Muat ulang untuk memeriksa bukti, pembayaran, atau tenggat.'],
    enrollment_invalid_code:['验证码无效或已过期。','The code is invalid or expired.','Kode tidak berlaku atau kedaluwarsa.'],
    enrollment_intent_invalid:['请核对报名资料后再继续。','Check your enrollment details before continuing.','Periksa data pendaftaran sebelum melanjutkan.'],
    enrollment_intent_changed:['报名资料或验证步骤已变化，请返回资料页核对后继续。','The enrollment details or verification step changed. Return to your details and review them.','Data atau langkah verifikasi berubah. Kembali dan periksa data pendaftaran.'],
    enrollment_intent_unavailable:['本次报名意向暂不可用，请重新核对资料。','This enrollment submission is unavailable. Review your details again.','Pengajuan ini tidak tersedia. Periksa kembali data Anda.'],
    enrollment_intent_unconfirmed:['暂时无法确认资料是否保存。请重试，我们会核对同一次提交。','We could not confirm that your details were saved. Retry to check the same submission.','Data belum dapat dikonfirmasi tersimpan. Coba lagi untuk memeriksa pengajuan yang sama.'],
    enrollment_intent_rate_limited:['提交过于频繁，请稍后重试。','Too many submissions. Try again later.','Terlalu banyak pengajuan. Coba lagi nanti.'],
    enrollment_email_verification_unconfirmed:['暂时无法确认邮箱验证结果。请重试验证，或重新获取验证码。','We could not confirm email verification. Try verifying again or request a new code.','Verifikasi email belum dapat dikonfirmasi. Coba verifikasi lagi atau minta kode baru.'],
    enrollment_email_signout_unconfirmed:['暂时无法确认是否已退出报名邮箱，请重试退出。','We could not confirm sign-out. Try signing out again.','Status keluar belum dapat dikonfirmasi. Coba keluar lagi.'],
    enrollment_verification_required:['请验证当前邮箱后继续。','Verify this email address to continue.','Verifikasi alamat email ini untuk melanjutkan.'],
    enrollment_order_not_found:payment?[
      '无法用当前邮箱查看这笔订单。请验证报名时使用的邮箱。',
      'This order cannot be opened with the current email. Verify the email you used to enroll.',
      'Pesanan ini tidak dapat dibuka dengan email saat ini. Verifikasi email yang Anda gunakan untuk mendaftar.',
    ]:['找不到这条报名。','This enrollment could not be found.','Pendaftaran ini tidak ditemukan.'],
    enrollment_order_read_failed:['暂时无法读取报名，请重试。','This enrollment could not be loaded. Please try again.','Pendaftaran belum dapat dimuat. Silakan coba lagi.'],
    enrollment_records_read_failed:['暂时无法读取报名记录。','Enrollment records could not be loaded.','Catatan pendaftaran belum dapat dimuat.'],
    enrollment_invalid_waitlist:['请检查姓名和带区号的电话号码。','Check the name and phone number with country code.','Periksa nama dan nomor telepon beserta kode negara.'],
    enrollment_already_has_seat:['这位学员已有本班席位。请前往「我的报名」查看。','This learner already has a seat. Check My enrollments.','Siswa ini sudah mendapat kursi. Lihat Pendaftaran saya.'],
    enrollment_invalid_application:['请检查学员姓名和带区号的电话号码。','Check the learner name and phone number with country code.','Periksa nama siswa dan nomor telepon beserta kode negara.'],
    enrollment_class_unavailable:['此班次已停止接受报名。','This class is no longer accepting applications.','Pendaftaran kelas ini sudah ditutup.'],
    enrollment_intake_paused:['新报名暂时暂停。已有订单仍可在「我的报名」查看。','New applications are paused. You can still access existing orders from My enrollments.','Pendaftaran baru dijeda. Pesanan yang sudah ada tetap dapat dibuka di Pendaftaran saya.'],
    enrollment_email_unavailable:['目前无法发送验证码，请稍后重试或联系销售。','We could not send your verification code. Try again later or contact our team.','Kode verifikasi belum dapat dikirim. Coba lagi nanti atau hubungi tim kami.'],
    enrollment_transfer_unavailable:['该班次目前无法转入，请返回可转班次刷新查看。','This class is no longer available for transfer. Go back and check the list again.','Kelas ini tidak lagi tersedia. Kembali dan periksa daftar kelas.'],
    enrollment_priority_unavailable:['当前报名无法开启优先安排，请刷新核对状态。','Priority arrangements are unavailable for this enrollment. Refresh to check its status.','Pengaturan prioritas tidak tersedia untuk pendaftaran ini. Muat ulang untuk memeriksa status.'],
    enrollment_invalid_proof:['凭证上传失败。请检查文件后重试。','Upload failed. Check the file and retry.','Unggahan gagal. Periksa file dan coba lagi.'],
    enrollment_upload_expired:['上次上传已失效，请重新提交凭证。','The last upload expired. Submit your proof again.','Unggahan terakhir kedaluwarsa. Kirim kembali bukti Anda.'],
    enrollment_invalid_proof_amount:['请填写有效的实际转账金额（Rp 整数）。','Enter the actual amount transferred as a whole number in Rp.','Masukkan nominal transfer aktual dalam rupiah tanpa desimal.'],
    enrollment_invalid_proof_transfer:['无法关联这笔转账。请核对凭证和所选记录。','This transfer could not be linked. Check the proof and the transfer you selected.','Transfer tidak dapat ditautkan. Periksa bukti dan transfer yang dipilih.'],
    enrollment_origin_rejected:['上传请求已被拒绝。请从原报名页面重新打开后再试。','The upload was rejected. Reopen it from your enrollment page and try again.','Unggahan ditolak. Buka kembali dari halaman pendaftaran Anda, lalu coba lagi.'],
    enrollment_operation_unconfirmed:['结果尚未确认。请查询上次提交。','The result is unconfirmed. Check your last submission.','Hasil belum terkonfirmasi. Periksa pengiriman terakhir Anda.'],
  };
  const message=enrollmentReadinessMessage(error.replace(/^enrollment_intake_/,''),language)??t(errors[error] || ['操作未完成，请核对后重试。','The action could not be completed. Please review and retry.','Tindakan belum selesai. Periksa dan coba lagi.']);
  function transfer(targetClassId:string,decision:'accept'|'decline',invitationId?:string) {
    if(!order) return;
    void run(async()=>{
      await enrollmentPost(base+'/orders/'+encodeURIComponent(order.id)+'/transfer',{classId:order.classId,targetClassId,decision,invitationId,requestId:createBrowserUuid()});
      await getOrder(order.id);
      if (decision==='accept') {
        const next = new URLSearchParams(params);
        next.delete('view');
        next.delete('target');
        setParams(next,{replace:true,preventScrollReset:true,state:chatReturnState});
      }
      window.scrollTo(0,0);
    });
  }
  function enablePriority() {
    if(!order) return;
    void run(async()=>{
      await enrollmentPost(base+'/orders/'+encodeURIComponent(order.id)+'/priority',{classId:order.classId});
      await getOrder(order.id);
    });
  }
  const paymentPath = (id: string, proof?:'balance'|'upload', fromDetail=false) => {
    const next = new URLSearchParams(params);
    for(const key of ['apply','view','target','proof',enrollmentOrderReturnParam])next.delete(key);
    next.set('order', id);
    if(proof)next.set('proof',proof);
    if(fromDetail)next.set(enrollmentOrderReturnParam,'1');
    return '/enrollment/payment?' + next.toString();
  };
  const paymentBar=mine&&order?.status==='awaiting_payment'&&!order.restored&&!order.paymentPaused;
  const canUpload=order&&(order.canSupplementReceipt||
    order.status!=='paid_cancelled'&&allowsEnrollmentProof(order.status,order.closureReason)&&!order.restored);
  const cancelable=!payment&&order?.canCancel===true;
  function openCancellation() {
    if(cancelable&&order){
      setError('');
      setCancellationDraft(undefined);
      setCancellationUnconfirmed(false);
      setCancellationTarget({kind:'order',id:order.id});
    }
  }
  function openWithdrawal(row:DemandItem) {
    setError('');
    setCancellationTarget({kind:row.appointment?'appointment':'demand',id:row.id});
  }
  function closeCancellation() {
    cancellationRecovery.current=undefined;
    setCancellationDraft(undefined);
    setCancellationUnconfirmed(false);
    setCancellationTarget(undefined);
    setError('');
  }
  function confirmCancellation(feedback:EnrollmentCancellationFeedback) {
    if(!cancellationTarget)return;
    const {kind,id}=cancellationTarget;
    const email=recordsEmail.current;
    const isOrder=kind==='order';
    void run(async()=>{
      const path=isOrder?'/orders/'+encodeURIComponent(id)+'/cancel':'/demands/'+encodeURIComponent(id)+'/withdraw';
      setCancellationDraft(feedback);
      try{await enrollmentPost(base+path,feedback,email);}
      catch(cause){
        if(isOrder){
          const failure=cause as Error&{status?:number};
          if(failure.message==='enrollment_verification_required'){
            cancellationRecovery.current={id,email,owner,feedback};
          }else if(!failure.status||failure.status>=500||failure.status===408){
            setCancellationUnconfirmed(true);
            throw Error('enrollment_cancel_unconfirmed');
          }else if(failure.message==='enrollment_cancel_not_available'){
            await getOrder(id);
          }
        }
        throw cause;
      }
      if(!formActive()||recordsEmail.current!==email)return;
      closeCancellation();
      if(isOrder)await getOrder(id);
      else {
        setInterests(previous=>previous&&{...previous,demands:previous.demands.map(row=>
          row.id===id?{...row,state:'withdrawn',matches:[]}:row)});
        await refreshInterests();
      }
      if(formActive())document.getElementById('enrollment-mine-heading')?.focus({preventScroll:true});
    });
  }
  const status = order && t(order.seatReview?enrollmentSeatReviewCopy:order.restored ? ['已恢复原班报名','Enrollment restored','Pendaftaran dipulihkan'] : enrollmentStatuses[order.status]);
  const emailLabel=t(forAnother&&(applicationClass||waitlistClass||demandOnly)?['联系人邮箱','Contact email','Email kontak']:['电子邮箱','Email address','Alamat email']);
  const sendLabel=!sendingCode&&resendCountdown.waiting?resendCountdown.label:t(sendingCode?['正在发送…','Sending…','Mengirim…']:
    challenge?['重发验证码','Resend code','Kirim ulang kode']:['发送验证码','Send code','Kirim kode']);
  const learnerLabel=t(['学员姓名','Learner name','Nama siswa']);
  const phoneLabel=t(forAnother&&(applicationClass||waitlistClass||demandOnly)?['联系人的 WhatsApp／手机号','Contact’s WhatsApp or phone','WhatsApp atau nomor HP kontak']:['WhatsApp／手机号','WhatsApp or phone','WhatsApp atau nomor HP']);
  const awaitingCode = !emailConfirmed && (!challenge || code.length!==6);
  const codeField = emailConfirmed ? <p role="status">{t(['邮箱已验证。','Email verified.','Email sudah diverifikasi.'])}</p> :
    <div className="enrollment-code-field">
      <label className="enrollment-field" htmlFor="enrollment-verification-code">{t(['邮箱验证码','Email verification code','Kode verifikasi email'])}</label>
      <div className="enrollment-code-input">
        <input id="enrollment-verification-code" type="text" autoComplete="one-time-code" inputMode="numeric"
          pattern="[0-9]{6}" required value={code} onChange={event=>setCode(enrollmentCodeInput(event.currentTarget.value,code))}
          placeholder={t(['输入 6 位验证码','Enter 6-digit code','Masukkan kode 6 digit'])}/>
        <button type="button" className="enrollment-quiet" disabled={busy||resendCountdown.waiting} onClick={()=>{
          if (!enteredEmailField.current || enteredEmailField.current.reportValidity()) void sendCode();
        }}>{sendLabel}</button>
      </div>
      {sendingCode && <p className="enrollment-code-feedback" role="status">{t(['正在发送验证码…','Sending your verification code…','Mengirim kode verifikasi…'])}</p>}
      {!sendingCode && challenge && !error && <p className="enrollment-code-feedback enrollment-code-sent" role="status">
        <CircleCheck size={15} aria-hidden="true"/>{t(successfulCodeSends>=2?enrollmentCodeHelpCopy.resent:enrollmentCodeHelpCopy.sent)}
      </p>}
      <EnrollmentCodeDeliveryHelp language={language} successfulSends={successfulCodeSends}/>
      {applicationClass && verificationStep && !sendingCode && !challenge && !error &&
        <p className="enrollment-code-feedback" role="status">{t([
          '尚未确认验证码已发出。可点击「发送验证码」继续。',
          'Sending has not been confirmed. Select Send code to continue.',
          'Pengiriman belum terkonfirmasi. Pilih Kirim kode untuk melanjutkan.',
        ])}</p>}
    </div>;
  const emailField = <label className="enrollment-field">{emailLabel}
    <input ref={enteredEmailField} type="email" required autoComplete="email" disabled={busy} readOnly={pendingApplication} value={email} onChange={event=>editEmail(event.target.value)}
      placeholder={t(['输入你的电子邮箱','Enter your email address','Masukkan alamat email'])}/>
  </label>;
  const waContexts=params.getAll('wa_context');
  const whatsappPrefill=waContexts.length===1&&!payment&&!mine&&!emailConfirmed&&(applicationClass||waitlistClass||demandOnly||privateLesson)&&<EnrollmentWhatsAppPrefill
    key={owner+':'+waContexts[0]} context={waContexts[0]} language={language} disabled={applicationDraftLocked} onApply={incoming=>{
      if(!formActive()||applicationDraftLocked||emailConfirmed)return 'unchanged';
      const merged=mergeWhatsAppContactPrefill({email,phone,contactName},incoming,prefillTouched.current);
      if(merged.state==='applied'){
        const patch=merged.patch;
        if(patch.email)updateEmail(patch.email);if(patch.phone)updatePhone(patch.phone);
        if(forAnother&&patch.contactName)setContactName(patch.contactName);
        saveDraft({...patch,...(!forAnother?{contactName:draftRef.current.contactName}:{})});
      }
      return merged.state;
    }}/>;
  const learnerFields = <div className="enrollment-learner">
    {canSummarize&&<div className="enrollment-identity enrollment-learner-identity">
      <div className="enrollment-identity-info">
        <span className="enrollment-identity-label">{t(['学员资料','Learner details','Data siswa'])}</span>
        <strong>{name.trim()}</strong>
      </div>
      <button type="button" className="enrollment-record-link" aria-expanded={editingContact} disabled={applicationDraftLocked}
        onClick={()=>setEditingContact(!editingContact)}>
        {t(editingContact?['收起','Collapse','Tutup']:['修改','Edit','Ubah'])}
      </button>
      {!editingContact&&<div className="enrollment-learner-meta">
        <div className="enrollment-identity-detail">
          <span>{maskEnrollmentEmail(currentEmail)}</span>
          <span className="enrollment-identity-verified">{t(['已验证','Verified','Terverifikasi'])}</span>
        </div>
        <div className="enrollment-identity-detail" dir="ltr">WhatsApp •••• {phone.replace(/\D/g,'').slice(-4)}</div>
      </div>}
    </div>}
    {personOption}
    {whatsappPrefill}
    {(!canSummarize||editingContact)&&<>
      <EnrollmentContactFields nameLabel={learnerLabel} nameLabelClassName="enrollment-field"
        nameInput={{autoComplete:'name',readOnly:applicationDraftLocked,value:name,onChange:event=>setName(event.target.value),
          placeholder:t(['输入学员姓名','Enter learner name','Masukkan nama siswa'])}}
        phoneLabel={phoneLabel} PhoneInput={ContactPhoneInput} phoneField={phoneField}
        phoneInput={{language,readOnly:applicationDraftLocked,value:phone,onValueChange:setPhone}}>
        {forAnother&&sessionAddress&&sessionAddress!==currentEmail&&<button type="button" className="enrollment-record-link"
          disabled={applicationDraftLocked} onClick={()=>editEmail(sessionAddress)}>
          {t(['使用我的已验证邮箱收通知','Use my verified email for updates','Gunakan email terverifikasi saya untuk pemberitahuan'])}
        </button>}
        {emailField}
      </EnrollmentContactFields>
      {forAnother&&(applicationClass||waitlistClass||demandOnly)&&<label className="enrollment-field">{t(['联系人姓名','Contact name','Nama kontak'])} *<input required maxLength={120} value={contactName} readOnly={applicationDraftLocked} onChange={e=>{prefillTouched.current.contactName=true;setContactName(e.target.value);saveDraft({contactName:e.target.value});}}/></label>}
      {!privateLesson&&!applicationClass&&!waitlistClass&&!demandOnly&&codeField}
    </>}
  </div>;
  if(applicationClass&&error==='enrollment_already_has_seat')return <div className="enrollment-last-seat">
    <EnrollmentJourneyLink className="enrollment-back" to={applicationClass.detailsPath}><ArrowLeft size={15} aria-hidden="true"/>{t(['返回班次详情','Back to class details','Kembali ke detail kelas'])}</EnrollmentJourneyLink>
    <h1 ref={applicationHeading} tabIndex={-1}>{t(['本次未新建订单','No new order was created','Tidak ada pesanan baru'])}</h1>
    <p>{t(['为避免重复报名，请前往「我的报名」核对已有报名。查看旧订单需要验证邮箱；新报名无需先验证邮箱。','To avoid a duplicate booking, check your existing enrollments in My enrollments. Email verification protects access to earlier orders; it is not required before a new booking.','Untuk menghindari pendaftaran ganda, periksa pendaftaran sebelumnya di Pendaftaran saya. Verifikasi email melindungi akses pesanan lama; tidak diperlukan sebelum pendaftaran baru.'])}</p>
    <p>{t(['你提交的资料已保留，本次没有新增应付金额。','Your submitted details are saved. This attempt added no amount due.','Data yang Anda kirim tersimpan. Percobaan ini tidak menambah tagihan.'])}</p>
    <div className="enrollment-journey-actions"><button type="button" className="enrollment-quiet" onClick={()=>setError('')}>{t(['返回报名表','Back to application','Kembali ke formulir'])}</button><EnrollmentJourneyLink className="enrollment-primary" to={'/enrollment/mine?'+new URLSearchParams({lang:language})}>{t(['查看已有报名','View existing enrollments','Lihat pendaftaran sebelumnya'])}</EnrollmentJourneyLink></div>
  </div>;
  if (applicationClass && error==='enrollment_class_full') {
    const next = new URLSearchParams(params);
    next.set('apply','1');
    next.set('join','1');
    next.delete('waitlist');
    return <div className="enrollment-last-seat">
      {returnAction}
      <EnrollmentJourneyLink className="enrollment-back" to={applicationClass.listPath}><ArrowLeft size={15} aria-hidden="true"/>
        {t(['返回课程报名','Back to classes','Kembali ke daftar kelas'])}</EnrollmentJourneyLink>
      <h1>{t(['本班已满','This class is full','Kelas ini penuh'])}</h1>
      <div className="enrollment-result-body">
        <article className="enrollment-record"><h2 className="enrollment-class-heading"><EnrollmentClassName title={applicationClass.title}/></h2><p>{applicationClass.schedule}</p></article>
        <p className="enrollment-result-state" role="alert">{t(['你提交申请时，最后一个席位已被其他学员取得。','The last seat was taken while you were applying.','Kursi terakhir diambil saat Anda mengajukan pendaftaran.'])}</p>
        {stillWaiting&&<p className="enrollment-journey-note">{t(['你的候补仍有效，无需重新加入。','Your waitlist entry is still active. You don’t need to join again.','Posisi daftar tunggu Anda masih aktif. Anda tidak perlu mendaftar ulang.'])}</p>}
      </div>
      <div className="enrollment-journey-actions">
        <EnrollmentJourneyLink className="enrollment-quiet" to={applicationClass.listPath}>{t(['查看其他班次','Browse other classes','Lihat kelas lain'])}</EnrollmentJourneyLink>
        {applicationClass.fromWaitlist && stillWaiting!==false ? <EnrollmentJourneyLink className="enrollment-primary" to={applicationClass.detailsPath}>{t(['返回候补详情','Back to waitlist entry','Kembali ke detail daftar tunggu'])}</EnrollmentJourneyLink>
          : <EnrollmentJourneyLink className="enrollment-primary" to={'/enrollment/'+encodeURIComponent(classId ?? '')+'?'+next.toString()}
            onClick={event=>{
              if(!classId||!isPlainLinkClick(event)||!formActive())return;
              const waitlistDraftKey='waitlist:'+classId;
              if(readEnrollmentDraft<ContactDraft>(owner,waitlistDraftKey)===undefined)
                writeEnrollmentDraft<ContactDraft>(owner,waitlistDraftKey,{email,name,phone,forAnother});
            }}>{joinText}</EnrollmentJourneyLink>}
      </div>
    </div>;
  }
  if (applicationClass && !hasNoSeat) return <div>
    {returnAction}
    {verificationStep
      ? <button type="button" className="enrollment-back" onClick={()=>{setVerificationStep(false);persistEmailStep(false,challenge);setError('');}} disabled={busy}>
        <ArrowLeft size={15} aria-hidden="true"/>{t(['返回申请表','Back to application','Kembali ke formulir'])}
      </button>
      : <EnrollmentJourneyLink className="enrollment-back" to={applicationClass.detailsPath}>
        <ArrowLeft size={15} aria-hidden="true"/>{t(applicationClass.fromWaitlist
          ? ['返回候补详情','Back to waitlist entry','Kembali ke detail daftar tunggu']
          : ['返回班次详情','Back to class details','Kembali ke detail kelas'])}
      </EnrollmentJourneyLink>}
    <h1 ref={applicationHeading} tabIndex={-1}>{verificationStep ? t(['验证邮箱','Verify your email','Verifikasi email']) : applyText}</h1>
    {error && <p className="enrollment-form-error" role="alert">{message}</p>}
    {pendingApplication&&<button type="button" className="enrollment-quiet" disabled={busy||checkingApplicationReceipt}
      aria-busy={checkingApplicationReceipt} onClick={()=>void run(checkApplication)}>
      {t(checkingApplicationReceipt?['正在查询上次申请…','Checking last application…','Memeriksa pendaftaran terakhir…']:
        ['查询上次申请','Check last application','Periksa pendaftaran terakhir'])}
    </button>}
    {verificationStep ? <form className="enrollment-journey-form" onSubmit={event=>{event.preventDefault();if(!checkingApplicationReceipt)void verifyApplication();}}>
      <p className="enrollment-journey-note">{t(withSpamFolderHint([
        '验证后，你可以用这个邮箱查看报名。转班邀请、班次取消等重要事项也会通过邮件通知你。',
        'Use this email to check your enrollment. We’ll also email you about important updates, such as class transfer invitations and class cancellations.',
        'Gunakan email ini untuk melihat pendaftaran. Kami juga akan mengirimkan pemberitahuan penting melalui email, seperti undangan pindah kelas dan pembatalan kelas.',
      ]))}</p>
      <label className="enrollment-field">{emailLabel}<input type="email" value={email} readOnly autoComplete="email"/></label>
      {!pendingApplication&&<button type="button" className="enrollment-record-link justify-self-start" disabled={busy} onClick={()=>{
        setVerificationStep(false);
        persistEmailStep(false,challenge);
        setError('');
        setEditingContact(true);
        requestAnimationFrame(()=>enteredEmailField.current?.focus({preventScroll:true}));
      }}>{t(['更换邮箱','Change email','Ganti email'])}</button>}
      {codeField}
      <div className="enrollment-journey-actions">
        <p>{t(['取得席位后进入「转账与凭证」。','Once a seat is reserved, you’ll go to Transfer & proof.','Setelah mendapat kursi, Anda akan masuk ke Transfer dan bukti.'])}</p>
        <button className="enrollment-primary" type="submit" disabled={busy || checkingApplicationReceipt || awaitingCode}>
          {t(emailConfirmed?['继续提交申请','Continue application','Lanjutkan pendaftaran']:['验证并继续','Verify and continue','Verifikasi dan lanjutkan'])}
        </button>
      </div>
    </form> : <form className="enrollment-journey-form" onSubmit={event=>{
      event.preventDefault();
      if(busy||checkingApplicationReceipt||!phoneField.check())return;
      void verifyApplication();
    }}>
      <EnrollmentIntakeSummary teacherType={acceptedQuote?.teacherType??applicationClass.teacherType} firstLesson={acceptedQuote?.firstLesson??applicationClass.firstLesson} timeZone={applicationClass.timeZone} sessions={acceptedQuote?.sessions??applicationClass.sessions} minutes={acceptedQuote?.minutes??applicationClass.minutes} title={applicationClass.title} detail={acceptedQuote?.schedule??applicationClass.schedule} amount={acceptedQuote?.price??applicationClass.price}
        label={t(['本班学费','Class tuition','Biaya kelas'])} language={language}/>
      {error==='enrollment_quote_changed'&&<section className="enrollment-intake-notice" role="alert">
        <strong>{t(['报价或上课信息已更新，本次尚未新建订单。','The price or class details changed. No new order has been created.','Harga atau informasi kelas berubah. Belum ada pesanan baru.'])}</strong>
        {quoteToConfirm?<><p>{formatCurrency(acceptedQuote?.price??applicationClass.price)} → {formatCurrency(quoteToConfirm.price)} · {quoteToConfirm.schedule} · {quoteToConfirm.firstLesson}</p><button type="button" className="enrollment-primary" disabled={busy} onClick={()=>void acceptApplicationQuote()}>{t(['确认更新并继续','Confirm changes and continue','Konfirmasi perubahan dan lanjutkan'])}</button></>:<button type="button" className="enrollment-record-link" onClick={()=>void refreshApplicationQuote()}>{t(['查看最新报价','Check the latest price','Periksa harga terbaru'])}</button>}
      </section>}
      {learnerFields}
      <label className="enrollment-priority">
        <input type="checkbox" checked={priority} disabled={applicationDraftLocked} onChange={event=>setPriority(event.target.checked)}/>
        <span><strong>{t(['优先安排 · 可取消','Priority arrangements · Optional','Pengaturan prioritas · Opsional'])}</strong>
          <span>{t([
            '原班不开课且你已付清学费时，我们会优先寻找最近开课的同级别、同班型班次。有合适席位时先为你保留，再请你确认。',
            'If your original class will not open and you have paid in full, we’ll look for the next class at the same level and in the same format. We’ll hold an available seat and ask you to confirm.',
            'Jika kelas awal tidak dibuka dan biaya sudah lunas, kami akan mencari kelas berikutnya dengan level dan jenis yang sama. Jika ada kursi, kami akan menahannya sambil menunggu konfirmasi Anda.',
          ])}</span>
        </span>
      </label>
      <div className="enrollment-journey-actions">
        <p>{t(['财务核实足额到账后，报名才算成功。','Enrollment is confirmed after Finance verifies full payment.','Pendaftaran berhasil setelah pembayaran penuh diverifikasi.'])}</p>
        <button className="enrollment-primary" type="submit" disabled={busy||checkingApplicationReceipt||error==='enrollment_quote_changed'}>{t(['提交报名并查看付款方式','Submit and view payment options','Ajukan dan lihat cara pembayaran'])}</button>
      </div>
      {!emailConfirmed&&<p className="enrollment-journey-note">{t([
        '无需先验证邮箱。提交成功后直接付款，订单通知将发送至所填邮箱，请核对地址。',
        'No email verification is needed first. Continue straight to payment. Check the email address for order notices.',
        'Tidak perlu verifikasi email dahulu. Langsung lanjut ke pembayaran. Periksa alamat email untuk pemberitahuan pesanan.',
      ])}</p>}
    </form>}
  </div>;
  function classTitle(level: string, firstLesson: string, id: string,timeZone?:EnrollmentClassTimeZone,identity?:EnrollmentClassIdentity) {
    const course = waitlistClass?.id===id ? waitlistClass : recordClasses.get(id);
    if(course)return enrollmentClassTitle(course,language);
    return enrollmentClassTitle({...identity,level,firstLesson,timeZone},language);
  }
  if (waitlistClass || demandOnly) {
    const completed = joined || savedDemand;
    const pendingGuest=pendingGuestInterest(owner,formKey);
    const waitlist = !!waitlistClass;
    const pendingDemand=demandOnly?readPendingDemand(owner,currentEmail):undefined;
    const prefill=enrollmentDemandPrefill(params,language);
    const privateLevel=privateLesson?.level;
    const registrationPrefill:DemandCriteria=privateLesson?{...prefill,level:privateLevel==='HSK 2'||privateLevel==='HSK 3'||privateLevel==='HSK 4'?privateLevel:'HSK 1',format:'one-on-one'}:prefill;
    if(privateLesson&&savedDemand){
      const savedPath=promotionJourneyUrl('/enrollment/mine/demands/'+encodeURIComponent(savedDemand.id)+publicQuery+'&tab=demands',params);
      const quote=savedDemand.quote;
      return <div className="enrollment-private-confirmation">
        <header>
          {privateLessonNavigation?.completionBack}
          <h1 ref={focusPrivateConfirmation} tabIndex={-1}><CircleCheck size={24} aria-hidden="true"/>
            {t(['约课记录已保存','Lesson request saved','Permintaan kelas tersimpan'])}</h1>
        </header>
        <section className="enrollment-detail-section">
          <h2 className="enrollment-class-heading"><EnrollmentClassName title={enrollmentPrivateLessonTitle(privateLesson.level,language)}/></h2>
          {quote&&<EnrollmentDetailFields fields={[
            [t(['课时安排','Lesson duration','Durasi pelajaran']),enrollmentFixedLessonDuration(quote.lessons,quote.minutes,language)],
            [t(['课程学费','Course tuition','Biaya kursus']),formatCurrency(quote.total,language)],
          ]}/>}
        </section>
        <a className="enrollment-quiet enrollment-private-confirmation-contact" href={privateLessonWhatsApp(privateLesson.level)}
          target="_blank" rel="noopener noreferrer"><SocialProfileIcon platform="whatsapp" className="size-4"/>
          {t(['通过 WhatsApp 联系顾问','Contact an advisor on WhatsApp','Hubungi konsultan via WhatsApp'])}</a>
        <div className="enrollment-journey-actions">
          <EnrollmentJourneyLink className="enrollment-primary" to={savedPath}>
            {t(['查看约课记录','View lesson request','Lihat permintaan kelas'])}
          </EnrollmentJourneyLink>
        </div>
      </div>;
    }
    const savedPath=mineLink+'&tab='+(waitlist?'waitlist':'demands');
    const privateSummary=privateLesson&&<EnrollmentIntakeSummary title={enrollmentPrivateLessonTitle(privateLesson.level,language)}
      detail={enrollmentFixedLessonDuration(privateLesson.lessons,privateLesson.minutes,language)} amount={privateLesson.price*privateLesson.lessons}
      label={t(['课程学费','Course tuition','Biaya kursus'])} language={language}/>;
    return <>
      {privateLessonNavigation?.registrationHeading}
      {error && <p className="enrollment-form-error" role="alert">{message}</p>}
      {!completed&&pendingGuest&&<button type="button" className="enrollment-quiet" disabled={busy} onClick={()=>void run(()=>saveGuestRequest(pendingGuest.payload,true))}>{t(['核对上次提交','Check previous submission','Periksa pengiriman sebelumnya'])}</button>}
      {!completed&&emailConfirmed&&typeof pendingDemand==='object'&&pendingDemand.appointmentId===privateLesson?.id&&<button type="button" className="enrollment-quiet" disabled={busy}
        onClick={()=>void run(()=>submitDemand(pendingDemand,true,true))}>
        {t(['重试上次提交','Retry previous submission','Kirim ulang pengiriman sebelumnya'])}
      </button>}
      {(error==='enrollment_interest_unconfirmed'||error==='enrollment_demand_previous_unconfirmed'||error==='enrollment_demand_conflict')&&
        <EnrollmentJourneyLink className="enrollment-quiet" to={mineLink+(demandOnly?'&tab=demands':'')}>{t(['我的报名','My enrollments','Pendaftaran saya'])}</EnrollmentJourneyLink>}
      {completed ? <div className="enrollment-intake-complete">
        <p className="enrollment-result-state" data-state="confirmed" role="status">{t(waitlist
          ? ['候补已登记。','You joined the waitlist.','Anda masuk daftar tunggu.']
          : ['选课需求已保存。','Course preferences saved.','Preferensi kursus disimpan.'])}</p>
        <EnrollmentJourneyLink className="enrollment-primary" to={savedPath}>{t(waitlist
          ? ['查看我的候补','View my waitlist','Lihat daftar tunggu saya']
          : ['查看我的需求','See my preferences','Lihat preferensi saya'])}</EnrollmentJourneyLink>
      </div> : waitlistClass ? <form className="enrollment-journey-form" onSubmit={event=>{event.preventDefault();void join();}}>
        <article className="enrollment-record">
          <h2 className="enrollment-class-heading"><EnrollmentClassName title={classTitle(waitlistClass.level,waitlistClass.firstLesson,waitlistClass.id)}/></h2>
          <p>{enrollmentScheduleLabel(waitlistClass,language)}</p>
          <p><span className="enrollment-status" data-state="full">{t(waitlistClass.opened
            ? ['已确认开班 · 满班','Class confirmed · Full','Kelas dikonfirmasi · Penuh']
            : ['满班','Full','Penuh'])}</span></p>
        </article>
        {learnerFields}
        <div className="enrollment-journey-actions">
          {hasNoSeat ? <>
            <p>{t(withSpamFolderHint(['候补无需付款。有空位时会通知你自行申请。','There is no payment to join the waitlist. We’ll let you know when a seat opens so you can apply.','Daftar tunggu tidak memerlukan pembayaran. Kami akan memberi kabar saat ada kursi agar Anda bisa mendaftar.']))}</p>
            <button type="submit" className="enrollment-primary" disabled={busy}>
              {joinText}
            </button>
          </> : <EnrollmentJourneyLink className="enrollment-primary" to={'/enrollment?'+sourceQuery()}>
            {t(['返回课程报名','Back to classes','Kembali ke daftar kelas'])}
          </EnrollmentJourneyLink>}
        </div>
      </form> : EnrollmentDemandForm&&<EnrollmentDemandForm language={language} prefill={registrationPrefill} privateLesson={!!privateLesson} busy={busy} onSave={savePreferences}
        awaitingCode={false} emailVerified={emailConfirmed} guest summary={privateSummary}
        contact={{name,phone,fields:learnerFields,checkPhone:phoneField.check}} draft={{owner,key:formKey+':criteria'}}/>}
    </>;
  }
  function paymentDeadline(value: string,timeZone?:EnrollmentClassTimeZone) {
    const date = new Date(value);
    if (!Number.isFinite(date.valueOf())) return '';
    const time=enrollmentDateFormatter(language,'time',timeZone).format(date)+' '+enrollmentTimeZoneLabel(timeZone);
    const day=enrollmentDateFormatter(language,'day',timeZone).format(date);
    return t([day+' '+time+' 截止','Due '+day+' at '+time,'Batas '+day+' pukul '+time]);
  }
  const mineParams = new URLSearchParams(params);
  mineParams.delete('order');
  mineParams.delete('proof');
  mineParams.delete('apply');
  mineParams.delete('view');
  mineParams.delete('target');
  mineParams.delete(enrollmentOrderReturnParam);
  function orderPath(id:string) {
    const query=new URLSearchParams(mineParams);
    query.set('order',id);
    return '/enrollment/mine?'+query.toString();
  }
  const paymentLabel=t(['转账与凭证','Transfer & proof','Transfer dan bukti']);
  const topUpLabel=t(['补缴余款','Pay remaining balance','Lunasi sisa pembayaran']);
  function recordEntry(entry:string,to:string,label:ReactNode,primary=false) {
    return <EnrollmentJourneyLink recordEntry={'enrollment-entry-'+entry} to={to} onClick={preloadRecordDestination}
      className={primary?'enrollment-primary':'enrollment-record-title-link'}>
      {label}
    </EnrollmentJourneyLink>;
  }
  function recordTitle(entry:string,to:string,title:string,teacherType?:'local'|'foreign') {
    return recordEntry(entry,to,<><EnrollmentRecordTitleIdentity title={title} teacherType={teacherType} language={language}/><ChevronRight size={15} aria-hidden="true"/></>);
  }
  const orderIsActive = (row: OrderSummary) => row.restored || !['expired','ended','refunded'].includes(row.status);
  const showRecordList=(verified||browserOrders)&&!checkingRecords&&!loadingOrder&&!order&&!payment&&!record&&!classId;
  function transferInvitationPath(id:string,invitationId:string) {
    const query=new URLSearchParams(params);
    query.delete('proof');
    query.set('order',id);
    query.set('view','invitation');
    query.set('target',invitationId);
    return '/enrollment/mine?'+query.toString();
  }
  const orderCards = (showRecordList&&(tab==='all'||tab==='orders')?orders??[]:[]).map(row => {
    const course = recordClasses.get(row.classId)??row;
    const schedule = enrollmentScheduleLabel(course,language);
    const status = row.seatReview?t(enrollmentSeatReviewCopy):row.restored ? t(['已恢复原班报名','Enrollment restored','Pendaftaran dipulihkan']) : t(row.closureReason==='learner_cancelled'
      ?['已取消报名','Enrollment canceled','Pendaftaran dibatalkan']
      : row.status==='partial'&&row.payment?.awaitingVerification
        ? ['部分到账 · 凭证待核实','Partially paid · Proof awaiting verification','Dibayar sebagian · Bukti menunggu verifikasi']
        : enrollmentStatuses[row.status]);
    const active = orderIsActive(row);
    const completed = !row.classCancelled&&(row.status==='paid'||row.restored);
    const payable = !row.paymentPaused&&(row.payment?row.payment.action==='transfer':row.status==='awaiting_payment'&&!row.classCancelled);
    const topUp = row.payment?.action==='top_up';
    const needsSupport = row.payment?.action==='support';
    const proofWaiting = row.status==='proof_review'||row.status==='partial'&&!!row.payment?.awaitingVerification;
    const paymentSummary=enrollmentRecordPaymentSummary(row);
    const amountLabel={
      paid:t(['已付清','Paid','Lunas']),
      balance:t(['剩余应付','Balance due','Sisa tagihan']),
      estimatedBalance:t(['预计剩余应付','Estimated balance due','Perkiraan sisa tagihan']),
      amountDue:t(['应付金额','Amount due','Jumlah tagihan']),
      orderTotal:t(['订单总额','Order total','Total pesanan']),
    }[paymentSummary.kind];
    const amountDetail=paymentSummary.deadline
      ? <time dateTime={paymentSummary.deadline}>{paymentDeadline(paymentSummary.deadline,row.timeZone)}</time>
      : undefined;
    const key='order-'+row.id;
    const primary=row.invitation
      ? recordEntry(key+'-invite',transferInvitationPath(row.id,row.invitation.id),t(['查看转班邀请','View transfer invitation','Lihat undangan pindah kelas']),true)
      : payable ? recordEntry(key+'-pay',paymentPath(row.id),paymentLabel,true)
        : topUp ? recordEntry(key+'-balance',paymentPath(row.id,'balance'),topUpLabel,true)
        : needsSupport ? recordEntry(key+'-support',orderPath(row.id),t(['查看补款安排','View payment arrangements','Lihat pengaturan pembayaran']),true)
        : row.status==='partial'&&row.needsPayment&&!row.paymentPaused
          ? recordEntry(key+'-balance',orderPath(row.id),t(['查看补款','View balance','Lihat sisa tagihan']),true)
          : undefined;
    return {key,active,completed,updatedAt:row.updatedAt,needsAction:active&&!!primary,card:
      <EnrollmentListRecord category={t(['报名申请','Application','Pendaftaran'])} title={recordTitle(key,orderPath(row.id),classTitle(row.level,row.firstLesson,row.classId,row.timeZone,row),course.teacherType??row.teacherType)}
        status={status} tone={enrollmentOrderTone(row.status,{restored:row.restored,classCancelled:row.classCancelled,needsAction:!!primary&&!proofWaiting})} primary={primary}>
        <EnrollmentRecordCourseFacts language={language} firstLesson={course.firstLesson??row.firstLesson} timeZone={course.timeZone??row.timeZone}
          amount={paymentSummary.amount} amountLabel={amountLabel} amountDetail={amountDetail} learnerName={row.learnerName}/>
        {row.invitation&&<p>{t(['待答复转班邀请','Transfer invitation awaiting reply','Undangan pindah kelas menunggu jawaban'])} · {paymentDeadline(row.invitation.deadline,row.invitation.timeZone)}</p>}
        {row.paymentPaused&&<p>{t(['付款已暂停，席位保留。','Payment is paused. Your seat stays reserved.','Pembayaran dijeda. Kursi Anda tetap disimpan.'])}</p>}
        {row.classCancelled&&row.status==='awaiting_payment'&&<p>{t(['原班已停止收款','Payment for the original class is closed','Pembayaran untuk kelas asal ditutup'])}</p>}
        {proofWaiting&&<p>{topUp?t(['按学员申报计算，财务核实后更新。','Based on reported transfers. Updated after verification.','Berdasarkan laporan transfer dan diperbarui setelah verifikasi.'])
          : t(['凭证已提交，等待财务核实。','Proof submitted. Finance is reviewing it.','Bukti sudah dikirim dan sedang diperiksa tim keuangan.'])}</p>}
        {row.status==='paid'&&schedule&&<p>{[course?.opened&&t(['已确认开班','Class confirmed','Kelas dikonfirmasi']),schedule].filter(Boolean).join(' · ')}</p>}
      </EnrollmentListRecord>,
    };
  });
  function recordPath(kind: InterestRecord['kind'], id: string) {
    return '/enrollment/mine/' + kind + '/' + encodeURIComponent(id) + '?' + mineParams.toString();
  }
  const catalogParams = new URLSearchParams(mineParams);
  catalogParams.delete('tab');
  catalogParams.delete('apply');
  const catalogPath = '/enrollment?' + catalogParams.toString();
  function classFromRecord(classId: string, key: 'waitlist' | 'fromDemand', recordId: string) {
    const query = new URLSearchParams(mineParams);
    query.set(key,recordId);
    if (key==='waitlist') query.set('apply','1');
    return '/enrollment/'+encodeURIComponent(classId)+'?'+query.toString();
  }
  function preloadRecordDestination(event:MouseEvent<HTMLAnchorElement>) {
    if(isPlainLinkClick(event))preloadEnrollmentNavigation(new URL(event.currentTarget.href));
  }
  const waitlistDetail = record?.kind === 'waitlist' ? interests?.waitlist.find(row=>row.id===record.id) : undefined;
  const demandDetail = record?.kind === 'demands' ? interests?.demands.find(row=>row.id===record.id) : undefined;
  const demandTitle = (row: DemandItem) => row.appointment?enrollmentPrivateLessonTitle(row.criteria.level,language):[row.criteria.level,row.criteria.period,row.criteria.format]
    .map(value=>interestOption(language,value)).join(' · ');
  const demandStatus = (row: DemandItem) => row.appointment
    ? row.state==='withdrawn'?t(['约课已撤回','Lesson request withdrawn','Permintaan kelas ditarik']):
      row.appointment.confirmation?t(['约课已确认','Lessons confirmed','Jadwal dikonfirmasi']):t(['待约课','Schedule pending','Menunggu jadwal'])
    : row.state==='withdrawn' ? t(['需求已撤回','Request withdrawn','Permintaan ditarik'])
    : row.matches.length ? t(['有符合你需求的班次','Matching classes available','Ada kelas yang cocok'])
    : t(['已登记 · 等待匹配','Saved · Waiting for a match','Tersimpan · Menunggu kecocokan']);
  function renderWaitlistDetail(row: NonNullable<typeof waitlistDetail>) {
    const course = recordClasses.get(row.classId)??row;
    const schedule = enrollmentScheduleLabel(course,language);
    const waiting = row.state==='waiting';
    const available = waiting && row.available;
    const related = new URLSearchParams(mineParams);
    if (row.orderId) related.set('order',row.orderId);
    return <div className="enrollment-interest-detail">
      <EnrollmentRecordSummary language={language} title={classTitle(row.level,row.firstLesson,row.classId,row.timeZone,row)} schedule={schedule} teacherType={course?.teacherType} firstLesson={course?.firstLesson??row.firstLesson} timeZone={course?.timeZone??row.timeZone}
        status={t(waitlistStates[row.state])} tone={available?'confirmed':waiting?'progress':'full'}>
        <EnrollmentDetailFields fields={[[t(['学员姓名','Learner name','Nama siswa']),row.learnerName]]}/>
      </EnrollmentRecordSummary>
      {waiting && <p className="enrollment-journey-note">{t(available
        ? ['本班有空位，可申请。席位以提交时为准。','A seat is available. Availability is checked when you apply.','Ada kursi. Ketersediaan diperiksa saat Anda mendaftar.']
        : withSpamFolderHint(['有空位时会通知你。等待期间也可以查看其他班次。','We’ll notify you if a seat opens. You can browse other classes while you wait.','Kami akan memberi kabar jika ada kursi. Sambil menunggu, Anda bisa melihat kelas lain.']))}</p>}
      {row.state==='withdrawn' && <p role="status" className="enrollment-journey-note">{t(['你已取消候补，之后不会收到本次候补的空位通知。','You cancelled this waitlist entry. You won’t receive availability updates for it.','Anda membatalkan daftar tunggu ini dan tidak akan menerima kabar ketersediaan untuknya.'])}</p>}
      <EnrollmentRecordActions tertiary={waiting&&<button type="button" className="enrollment-quiet enrollment-order-cancel" disabled={busy}
        onClick={()=>withdrawWaitlist(row.id)}>{t(['取消候补','Cancel waitlist entry','Batalkan daftar tunggu'])}</button>}
        secondary={!available&&row.state!=='converted'&&<EnrollmentJourneyLink className="enrollment-outline" to={catalogPath}>
          {t(['查看其他班次','Browse other classes','Lihat kelas lain'])}
        </EnrollmentJourneyLink>} primary={available
        ? <EnrollmentJourneyLink className="enrollment-primary" to={classFromRecord(row.classId,'waitlist',row.id)}
            onClick={preloadRecordDestination}>{applyText}</EnrollmentJourneyLink>
        : row.state==='converted'&&row.orderId ? <EnrollmentJourneyLink className="enrollment-primary" to={'/enrollment/mine?'+related.toString()}>
            {t(['查看对应报名','View related application','Lihat pendaftaran terkait'])}
          </EnrollmentJourneyLink> : undefined}/>

    </div>;
  }
  function renderDemandDetail(row: DemandItem) {
    const active = row.state==='active';
    if(row.appointment){
      const {confirmation,learnerName,lessons,minutes,total,teacherType,phoneDisplay}=row.appointment;
      const editing = editDemand?.id===row.id;
      const canEdit = active&&!confirmation;
      const time=interestOption(language,row.criteria.period);
      const teacher=confirmation?.teacher||t(['待安排','To be assigned','Belum ditentukan']);
      return <div className="enrollment-interest-detail">
        <EnrollmentRecordSummary language={language} title={demandTitle(row)} status={demandStatus(row)}
          tone={!active?'full':confirmation?'confirmed':'progress'} statusSection={{kind:'booking',
            description:active&&!confirmation?<p>{t([
              '可通过 WhatsApp 与顾问确认上课时间。',
              'Use WhatsApp to agree on a lesson schedule with an advisor.',
              'Gunakan WhatsApp untuk menyepakati jadwal dengan konsultan.',
            ])}</p>:undefined,
          }} additionalFields={[
            [t(['授课教师','Teacher','Pengajar']),teacher],
            [t(['首课时间','First class','Pertemuan pertama']),confirmation&&<time dateTime={confirmation.firstLessonAt}>
              {enrollmentDateFormatter(language,'dateTime').format(new Date(confirmation.firstLessonAt))} WIB
            </time>],
            [t(['上课安排','Lesson schedule','Jadwal kelas']),confirmation?.schedule],
            [t(['课时安排','Lesson duration','Durasi pelajaran']),enrollmentFixedLessonDuration(lessons,minutes,language)],
            [t(['课程总价','Total price','Total biaya']),formatCurrency(total,language)],
          ]}/>
        <EnrollmentContactInformation title={t(['约课信息','Booking information','Informasi permintaan kelas'])}
          language={language} learnerName={learnerName} verifiedEmail={recordsEmail.current} phoneDisplay={phoneDisplay}
          additionalFields={[
            [t(['偏好时段','Preferred times','Waktu pilihan']),time,canEdit&&!editing&&
              <button ref={appointmentEditButton} type="button" className="enrollment-quiet enrollment-detail-field-action"
                aria-label={t(['修改时段','Edit preferred times','Ubah waktu pilihan'])} disabled={busy} onClick={()=>setEditDemand(row)}>
                {t(['修改','Edit','Ubah'])}
              </button>],
            [t(['补充说明','Notes','Catatan']),row.criteria.notes],
          ]}/>
        {canEdit&&!editing&&<EnrollmentDetailActions mobileFixed
          secondaryLink={<button type="button" className="enrollment-quiet enrollment-order-cancel" disabled={busy} onClick={()=>openWithdrawal(row)}>
            {t(['撤回约课','Withdraw lesson request','Tarik permintaan kelas'])}
          </button>}>
          <a className="enrollment-primary" href={privateLessonWhatsApp(row.criteria.level,row.criteria.period)} target="_blank" rel="noopener noreferrer">
            {t(['WhatsApp 约课','Open WhatsApp','Buka WhatsApp'])}
          </a>
        </EnrollmentDetailActions>}
        {canEdit&&EnrollmentDemandForm&&editing&&<div className="enrollment-record" tabIndex={-1} ref={focusPreferencesEditor}>
          <EnrollmentDemandForm key={row.id+':'+row.revision} language={language} initial={row} busy={busy} onSave={savePreferences} privateLesson/>
          <button type="button" className="enrollment-record-link" disabled={busy} onClick={()=>{
            setEditDemand(undefined);
            requestAnimationFrame(()=>appointmentEditButton.current?.focus());
          }}>{t(['取消修改','Cancel editing','Batalkan perubahan'])}</button>
        </div>}
      </div>;
    }
    const editing=editDemand?.id===row.id;
    const matches=active?row.matches:[];
    const matchLabel=t(['查看匹配班次','View matching class','Lihat kelas yang cocok']);
    const detailPath=(classId:string)=>classFromRecord(classId,'fromDemand',row.id);
    return <div className="enrollment-interest-detail enrollment-demand-detail">
      <EnrollmentRecordStatus label={t(['需求状态','Request status','Status permintaan'])} status={demandStatus(row)}
        tone={!active?'full':matches.length?'confirmed':'progress'} description={<p>{t(!active
          ? ['这条需求已停止匹配，之后不会收到它的新班通知。','We’ve stopped matching this request and sending updates about new classes.','Pencocokan dan pemberitahuan kelas baru untuk permintaan ini telah dihentikan.']
          : matches.length
            ? ['可查看匹配班次。申请时以实际空位为准。','Review the matching classes. Availability is checked when you apply.','Lihat kelas yang cocok. Ketersediaan diperiksa saat Anda mendaftar.']
            : withSpamFolderHint(['需求已保存。后续通知取决于班次匹配和联系方式，不保证开班或通知时间。','Your request is saved. Updates depend on matching classes and available contact details; a new class or notification time is not guaranteed.','Permintaan tersimpan. Kabar selanjutnya bergantung pada kecocokan kelas dan kontak yang tersedia; pembukaan kelas atau waktu pemberitahuan tidak dijamin.']))}</p>}/>
      <EnrollmentDetailSection title={t(['选课偏好','Course preferences','Preferensi kursus'])}
        action={active&&!editing&&<button ref={demandEditButton} type="button" className="enrollment-quiet enrollment-detail-field-action"
          aria-label={t(['修改需求','Edit preferences','Ubah preferensi'])} disabled={busy} onClick={()=>setEditDemand(row)}>
          {t(['修改','Edit','Ubah'])}
        </button>}
        fields={[
          [t(['级别','Level','Level']),interestOption(language,row.criteria.level)],
          [t(['偏好时段','Preferred times','Waktu pilihan']),interestOption(language,row.criteria.period)],
          [t(['班型','Class type','Jenis kelas']),interestOption(language,row.criteria.format)],
          [t(['补充说明','Notes','Catatan']),row.criteria.notes],
        ]}/>
      {active&&editing&&EnrollmentDemandForm&&<section className="enrollment-detail-section" tabIndex={-1} ref={focusPreferencesEditor}>
        <EnrollmentDemandForm key={row.id+':'+row.revision} language={language} initial={row} busy={busy} onSave={savePreferences}
          onCancel={()=>{setEditDemand(undefined);requestAnimationFrame(()=>demandEditButton.current?.focus());}}/>
      </section>}
      <EnrollmentContactInformation title={t(['联系信息','Contact information','Informasi kontak'])} language={language}
        verifiedEmail={recordsEmail.current} phoneDisplay={enrollmentPhoneDisplay(row.criteria.phone)}/>
      {matches.length>0&&<section className="enrollment-detail-section" aria-labelledby="enrollment-demand-matches">
        <h2 id="enrollment-demand-matches" className="enrollment-record-section-title">{t(['匹配班次','Matching classes','Kelas yang cocok'])}</h2>
        <ul className="enrollment-demand-matches">
          {matches.map(match=>{
            const title=<EnrollmentClassName title={classTitle(match.level,match.firstLesson,match.id,match.timeZone,match)}/>;
            const schedule=enrollmentScheduleLabel(recordClasses.get(match.id),language);
            return <li key={match.id}>
              <h3 className="enrollment-class-heading">{matches.length===1?title:
                <EnrollmentJourneyLink className="enrollment-record-title-link" to={detailPath(match.id)} onClick={preloadRecordDestination}>
                  {title}<ChevronRight size={15} aria-hidden="true"/>
                </EnrollmentJourneyLink>}</h3>
              <p><EnrollmentTeacherLabel teacherType={match.teacherType} language={language}/></p>
              {schedule&&<p>{schedule}</p>}
            </li>;
          })}
        </ul>
      </section>}
      {active&&!editing&&<EnrollmentDetailActions secondaryLink={<button type="button" className="enrollment-quiet enrollment-order-cancel"
        disabled={busy} onClick={()=>openWithdrawal(row)}>{t(['撤回需求','Withdraw request','Tarik permintaan'])}</button>}>
        {matches.length===1&&<EnrollmentJourneyLink className="enrollment-primary" to={detailPath(matches[0].id)}
          onClick={preloadRecordDestination}>{matchLabel}</EnrollmentJourneyLink>}
      </EnrollmentDetailActions>}
    </div>;
  }
  const waitlistCards = (showRecordList&&(tab==='all'||tab==='waitlist')?interests?.waitlist??[]:[]).map(row => {
    const waiting=row.state==='waiting';
    const available=waiting&&row.available;
    const key='waitlist-'+row.id;
    const course=recordClasses.get(row.classId);
    return {key,active:waiting,updatedAt:row.updatedAt,needsAction:available,card:
      <EnrollmentListRecord category={t(['候补','Waitlist','Daftar tunggu'])} title={recordTitle(key,recordPath('waitlist',row.id),classTitle(row.level,row.firstLesson,row.classId,row.timeZone,row),course?.teacherType??row.teacherType)}
        status={available?t(['有空位','Seats available','Kursi tersedia']):t(waitlistStates[row.state])}
        tone={available?'confirmed':waiting?'progress':'full'}
        primary={available&&recordEntry(key+'-apply',classFromRecord(row.classId,'waitlist',row.id),applyText,true)}>
        <EnrollmentRecordCourseFacts language={language} firstLesson={course?.firstLesson??row.firstLesson} timeZone={course?.timeZone??row.timeZone}
          amount={course?.price} amountLabel={t(['参考学费','Tuition reference','Referensi biaya kursus'])} learnerName={row.learnerName}/>
        {waiting&&!available&&<p>{t(['暂无空位','No seats available','Belum ada kursi'])}</p>}
      </EnrollmentListRecord>,
    };
  });
  const demandCards = (showRecordList&&(tab==='all'||tab==='demands')?interests?.demands??[]:[]).map(row => {
    const matched=row.state==='active'&&row.matches.length>0;
    const key='demand-'+row.id;
    return {key,active:row.state==='active',updatedAt:row.updatedAt,needsAction:matched,card:
      <EnrollmentListRecord category={row.appointment?t(['一对一约课','One-to-one request','Permintaan kelas privat']):t(['选课需求','Course preferences','Preferensi kursus'])} title={recordTitle(key,recordPath('demands',row.id),demandTitle(row),row.appointment?.teacherType)}
        status={demandStatus(row)} tone={row.state==='withdrawn'?'full':matched||row.appointment?.confirmation?'confirmed':'progress'}
        primary={matched&&recordEntry(key+'-matches',recordPath('demands',row.id),
          t(['查看匹配班次','View matching classes','Lihat kelas yang cocok']),true)}>
        {row.appointment&&<EnrollmentRecordCourseFacts language={language} firstLesson={row.appointment.confirmation?.firstLessonAt}
          amount={row.appointment.total} learnerName={row.appointment.learnerName}/>}
        {matched&&<p>{t([row.matches.length+' 个匹配班次',row.matches.length===1?'1 matching class':row.matches.length+' matching classes',row.matches.length+' kelas yang cocok'])}</p>}
      </EnrollmentListRecord>,
    };
  });
  function assistancePath(id:string) {
    const destination=new URL(enrollmentAssistancePath(id,language),window.location.origin);
    mineParams.forEach((value,key)=>destination.searchParams.set(key,value));
    return destination.pathname+destination.search+destination.hash;
  }
  const assistedCards=(showRecordList&&(tab==='all'||tab==='orders')?assistedApplications:[]).map(row=>{
    const key='assistance-'+row.id;
    return {key,active:row.active,updatedAt:row.createdAt,needsAction:row.active,card:
      <EnrollmentListRecord category={t(['销售协助报名','Advisor-assisted application','Pendaftaran dibantu tim UPER'])}
        title={<EnrollmentRecordTitleIdentity title={enrollmentClassTitle(row.quote,language)} teacherType={row.quote.teacherType} language={language}/>}
        status={row.active?t(['待学员确认','Awaiting your confirmation','Menunggu konfirmasi kamu'])
          :t(['确认链接已失效','Confirmation link expired','Tautan konfirmasi kedaluwarsa'])}
        tone={row.active?'pending':'full'}
        primary={row.active&&recordEntry(key,assistancePath(row.id),
          t(['确认报名','Review and confirm','Tinjau dan konfirmasi']),true)}>
        <EnrollmentRecordCourseFacts language={language} firstLesson={row.quote.firstLesson} timeZone={row.quote.timeZone}
          amount={row.quote.price} learnerName={row.name}/>
        {row.active&&<p>{t(['确认截止','Confirm by','Konfirmasi sebelum'])} · <time dateTime={row.expiresAt}>
          {enrollmentDateFormatter(language,'dateTime').format(new Date(row.expiresAt))} WIB
        </time></p>}
      </EnrollmentListRecord>,
    };
  });
  const records:EnrollmentListCard[] = showRecordList ? sortEnrollmentRecords([...orderCards,...assistedCards,...waitlistCards,...demandCards]) : [];
  const actionableRecords = records.filter(record=>record.active&&record.needsAction);
  const activeRecords = records.filter(record=>record.active&&!record.needsAction&&!record.completed);
  const completedRecords = records.filter(record=>record.active&&!record.needsAction&&record.completed);
  const pastRecords = records.filter(record=>!record.active);
  const isBalanceLink=params.get('proof')==='balance';
  const editingProof = payment && !!canUpload &&
    (order?.paymentPaused||params.get('proof')==='upload'||isBalanceLink||!!pendingProof||!!file||!!proofTransfer.amount||!!proofTransfer.reference||!!proofTransfer.transferId);
  const classCancelled=aftercare?.originalClassState==='cancelled';
  const existingTransferOnly = !!(editingProof && order && (order.canSupplementReceipt || order.paymentPaused || ((!order.bank||classCancelled) &&
    (order.status==='expired' || order.closureReason==='learner_cancelled' || classCancelled))));
  const refundMode = aftercare?.refund.mode;
  const canConsultRefund = refundMode==='contact_support' || refundMode==='special_review';
  const aftercareView = params.get('view');
  const transferred = order && order.status==='paid' && aftercare?.transferHistory.some(row=>row.target_class_id===order.classId);
  const showAftercare = order && !editingProof && (
    ['paid_cancelled','ended','refunding','refunded'].includes(order.status) || (order.status==='expired' && !order.restored)
    || ((aftercareView==='refund'||aftercareView==='refund-contact') && canConsultRefund)
    || aftercare?.originalClassState==='cancelled' || transferred
  );
  const showOrderResult = order && ['paid','proof_review','partial'].includes(order.status) && !editingProof;
  const aftercareUnavailable=!!order&&aftercareFailedFor===order.id;
  const waitingForAftercare=aftercareUnavailable&&(showAftercare||['transfers','transfer','refund','refund-contact','invitation'].includes(aftercareView??''));
  const resultCourse = order && recordClasses.get(order.classId);
  const cancellationClass=resultCourse??aftercare?.currentClass;
  const refundParams = new URLSearchParams(mineParams);
  if (order) refundParams.set('order',order.id);
  refundParams.set('view','refund');
  const proofParams = new URLSearchParams(mineParams);
  if (order) proofParams.set('order',order.id);
  proofParams.set('proof','upload');
  const showListEmailIdentity=!!recordsEmail.current&&!!listHeading&&showRecordList;
  const summaryClass=aftercare?.currentClass??resultCourse;
  const orderTimeZone=summaryClass?.timeZone??order?.timeZone;
  const summarySchedule=enrollmentScheduleLabel(summaryClass,language);
  const showPaymentForm=payment&&!!order&&!!canUpload&&!checkingRecords&&!loadingOrder&&!waitingForAftercare&&!showAftercare&&!showOrderResult;
  const rejectedProof=showPaymentForm&&['enrollment_invalid_proof','enrollment_upload_expired','enrollment_invalid_proof_amount','enrollment_invalid_proof_transfer','enrollment_origin_rejected'].includes(error);
  const proofFeedback=receiptCheck&&receiptCheck.orderId===order?.id&&receiptCheck.file===file?<div className="enrollment-result-state" data-state="error" role="status">
      <p>{receiptCheck.verdict==='unavailable'
        ?t(['暂时无法识别回单。可以重新上传，也可以直接提交。','The receipt could not be checked. Upload it again or submit it anyway.','Bukti belum dapat diperiksa. Unggah lagi atau kirim langsung.'])
        :t(['没有看到 Reference No. 或同类流水号。请重新上传完整回单，也可以直接提交。','No Reference No. was found. Upload the full receipt again, or submit this file anyway.','Reference No. tidak terlihat. Unggah bukti lengkap lagi, atau kirim file ini langsung.'])}</p>
      <button type="button" className="enrollment-outline" disabled={busy} onClick={()=>{setReceiptCheck(undefined);setFile(undefined);}}>{t(['重新上传','Upload again','Unggah lagi'])}</button>
      <button type="button" className="enrollment-outline" disabled={busy} onClick={()=>void upload({...receiptCheck.transfer,acknowledgeReceiptCheck:true})}>{t(['直接提交','Submit anyway','Kirim langsung'])}</button>
    </div>:rejectedProof?<p role="alert" className="enrollment-result-state" data-state="error">{message}</p>:
    payment&&order&&pendingProof&&!loadingOrder&&!submittingProof&&(checkingProofReceipt||proofNeedsCheck)
    ?<div className="enrollment-result-state enrollment-proof-feedback" data-state="progress">
      {checkingProofReceipt?<p role="status">{t(['正在确认上次上传…','Checking the last upload…','Memeriksa unggahan terakhir…'])}</p>:<>
        <p role="status">{t(['暂未确认是否收到上次凭证。','We could not confirm the last upload.','Unggahan terakhir belum dapat dikonfirmasi.'])}</p>
        <button type="button" className="enrollment-quiet" disabled={busy} onClick={()=>void run(checkProof)}>
          {t(['查看上传结果','Check upload status','Periksa status unggahan'])}
        </button>
      </>}
    </div>:null;
  const emailIdentityActions=<div className="enrollment-identity-actions">
    <button className="enrollment-record-link" type="button" disabled={busy} onClick={changeRecordsEmail}>
      {t(['更换邮箱','Change email','Ganti email'])}
    </button>
    <button className="enrollment-record-link enrollment-identity-signout" type="button" disabled={busy} onClick={signOutEmail}>
      {t(['退出报名邮箱','Sign out','Keluar'])}
    </button>
  </div>;
  const compactEmailIdentity=<EnrollmentEmailIdentity key={'enrollment-email:'+recordsEmail.current} email={recordsEmail.current} language={language} compact>
    {emailIdentityActions}
  </EnrollmentEmailIdentity>;
  const orderDetail=!payment&&!!order;
  const detailEmail=orderDetail&&!guestOrderAccess.current?recordsEmail.current:undefined;
  const cancelAction=cancelable&&<button type="button" className="enrollment-quiet enrollment-order-cancel" disabled={busy} onClick={openCancellation}>
    {t(['取消报名','Cancel enrollment','Batalkan pendaftaran'])}
  </button>;
  const recordsReadFailed=error==='enrollment_records_read_failed' && mine && !orderId;
  const interestsNotice=<div className="enrollment-journey-note" role="status">
    <p>{t(['暂时无法更新候补和选课需求。','Waitlist and course preferences could not be refreshed.','Daftar tunggu dan preferensi kursus belum dapat diperbarui.'])}</p>
    <button type="button" className="enrollment-quiet" disabled={busy} onClick={()=>void run(refreshInterests)}>
      {t(['重试读取','Try again','Coba lagi'])}
    </button>
  </div>;
  function orderDetailsView(content:ReactNode,view:'aftercare'|'result') {
    const proofReceived = view==='result' && order?.status==='proof_review'
      ? t(['已收到付款凭证，等待核实到账。','Payment proof received. Awaiting payment verification.','Bukti pembayaran sudah diterima dan menunggu verifikasi.'])
      : undefined;
    return <EnrollmentModuleBoundary key={`${order?.id}:${view}`}
      pending={<div role="status">
        {proofReceived&&<p>{proofReceived}</p>}
        <p>{t(['正在读取报名详情…','Loading enrollment details…','Memuat detail pendaftaran…'])}</p>
      </div>}
      failure={<div className="enrollment-form-error" role="alert">
        {proofReceived&&<p>{proofReceived}</p>}
        <p>{t(['暂时无法打开报名详情。','Enrollment details could not be opened.','Detail pendaftaran belum dapat dibuka.'])}</p>
        <button type="button" className="enrollment-quiet" onClick={() => window.location.reload()}>
          {t(['刷新页面','Reload page','Muat ulang halaman'])}
        </button>
      </div>}>
      {content}
    </EnrollmentModuleBoundary>;
  }
  const emailLookupForm=<form className="enrollment-journey-form enrollment-lookup"
      onSubmit={event=>{event.preventDefault();if (!awaitingCode) void verify();}}>
      <p className="enrollment-journey-note">{t(payment?[
        '使用这笔订单的报名邮箱查看付款信息或补交凭证。',
        'Use the email on this order to view payment details or submit proof.',
        'Gunakan email pada pesanan ini untuk melihat rincian pembayaran atau mengirim bukti.',
      ]:[
        '输入报名、候补或登记选课需求时使用的邮箱，获取验证码。',
        'Enter the email you used to enroll, join a waitlist, or save course preferences.',
        'Masukkan email yang digunakan untuk mendaftar, masuk daftar tunggu, atau menyimpan preferensi kursus.',
      ])}</p>
      {emailField}{codeField}
      <div className="enrollment-journey-actions">
        <EnrollmentJourneyLink className="enrollment-quiet" stepEntry="enrollment-account-help" to={enrollmentSupportPath('account',language)}>{t(['无法使用原邮箱？联系销售或客服','Can’t use your original email? Contact support','Tidak bisa memakai email awal? Hubungi layanan pelanggan'])}</EnrollmentJourneyLink>
        <button type="submit" className="enrollment-primary" disabled={busy||awaitingCode}>
          {t(emailConfirmed?['查看报名','View enrollments','Lihat pendaftaran']:['验证并查看','Verify and view','Verifikasi dan lihat'])}</button>
      </div>
    </form>;
  if (!open) return <button className="enrollment-action" type="button" onClick={()=>setOpen(true)}>{hasNoSeat?joinText:applyText}</button>;
  return <section className={mine ? "enrollment-application enrollment-mine-content" : payment ? "enrollment-application enrollment-payment-content" : "enrollment-card enrollment-application"}>
    {listHeading&&<header className="enrollment-mine-list-heading">
      <h1>{listHeading}</h1>
      {showListEmailIdentity&&compactEmailIdentity}
    </header>}
    {!cancellationTarget && error && !rejectedProof && !(proofFeedback&&error==='enrollment_operation_unconfirmed') && <p role="alert">{message}{' '}
      {error==='enrollment_order_read_failed' && orderId && <button type="button" className="enrollment-quiet" disabled={busy}
        onClick={()=>void retryOrderRead(orderId)}>{t(['重试读取报名','Retry loading enrollment','Coba muat ulang pendaftaran'])}</button>}
      {recordsReadFailed && <button type="button" className="enrollment-quiet" disabled={busy}
        onClick={()=>void retryRecordsRead()}>{t(['重试读取记录','Retry loading records','Coba muat ulang catatan'])}</button>}
    </p>}
    {cancellationTarget&&<EnrollmentCancellationDialog key={cancellationTarget.kind+':'+cancellationTarget.id}
      kind={cancellationTarget.kind} language={language} busy={busy} error={error?message:undefined}
      initialFeedback={cancellationDraft} unconfirmed={cancellationUnconfirmed}
      summary={cancellationTarget.kind==='order'&&order?<><strong>{order.learnerName}</strong><p>{cancellationClass&&enrollmentClassTitle(cancellationClass,language)}</p><small>{order.id}</small></>:undefined}
      onCheck={()=>void run(async()=>{
        const id=cancellationTarget.id;
        const response=await fetch(base+'/orders/'+encodeURIComponent(id),{cache:'no-store',headers:recordsEmail.current?{'X-Enrollment-Email':recordsEmail.current}:undefined});
        if(response.status===401){cancellationRecovery.current={id,email:recordsEmail.current,owner,feedback:cancellationDraft!};throw Error('enrollment_verification_required');}
        if(!response.ok)throw Error('enrollment_cancel_unconfirmed');
        const latest=await response.json();
        if(!isOrderView(latest,id))throw Error('enrollment_cancel_unconfirmed');
        await getOrder(id);
        if(latest.closureReason==='learner_cancelled')closeCancellation();
        else {setCancellationUnconfirmed(false);setError(latest.canCancel?'enrollment_cancel_reconfirm':'enrollment_cancel_not_available');}
      })}
      onClose={closeCancellation} onConfirm={confirmCancellation}/>}
    {!showPaymentForm&&proofFeedback}
    {order&&proofReadFailure&&<p role="status">
      {t(['凭证已保存。暂时无法更新订单详情。','Proof saved. Order details could not be refreshed.','Bukti disimpan. Detail pesanan belum dapat dimuat ulang.'])}{' '}
      <button type="button" className="enrollment-quiet" disabled={busy} onClick={()=>void run(()=>refreshSavedProof(order.id))}>
        {t(['刷新订单','Refresh order','Muat ulang pesanan'])}
      </button>
    </p>}
    {order&&order.id===orderId&&order.id===confirmedProofOrderId&&!proofReadFailure&&<p className="enrollment-journey-note" role="status">
      {t(['已收到补交的付款凭证。','Additional payment proof received.','Bukti pembayaran tambahan sudah diterima.'])}
    </p>}
    {checkingRecords || loadingOrder ? <>
      {order && <div className="enrollment-result-body">
        <p className="enrollment-result-state" data-state={enrollmentOrderTone(order.status,{restored:order.restored})}>{status}</p>
        <p>{t(['报名编号','Order number','Nomor pendaftaran'])} {order.id}</p>
      </div>}
      <p role="status">{order ? t(['正在读取报名详情…','Loading enrollment details…','Memuat detail pendaftaran…'])
        : t(['正在读取报名…','Loading enrollment…','Memuat pendaftaran…'])}</p>
    </> : order ? <>
      {mineRefreshFailedFor===order.id&&<div className="enrollment-journey-note enrollment-proof-feedback" role="status">
        <p>{t(['暂时无法更新报名状态。','The enrollment status could not be updated.','Status pendaftaran belum dapat diperbarui.'])}</p>
        <button type="button" className="enrollment-quiet" disabled={busy||mineRefreshChecking} onClick={()=>void refreshMineOrder()}>
          {t(['重试','Try again','Coba lagi'])}
        </button>
      </div>}
      {aftercareUnavailable&&<p role="status">
        {t(['暂时无法读取售后详情。','Aftercare details are temporarily unavailable.','Detail layanan lanjutan belum dapat dimuat.'])}{' '}
        <button type="button" className="enrollment-quiet" disabled={busy} onClick={()=>void run(()=>retryAftercare(order.id))}>
          {t(['重试读取售后详情','Retry loading aftercare','Coba muat ulang detail layanan'])}
        </button>
      </p>}
      {waitingForAftercare ? <p>{status}</p> : showAftercare ? orderDetailsView(<EnrollmentOrderAftercare enrollmentDetail={!payment} verifiedEmail={detailEmail} order={order} details={aftercare} catalog={recordClasses} search={params}
        language={language} busy={busy} searchBase={mineParams} proofPath={canUpload ? '/enrollment/payment?'+proofParams.toString() : undefined}
        onCancel={cancelable?openCancellation:undefined} onTransfer={transfer} onEnablePriority={enablePriority}/>, 'aftercare') : showOrderResult ? orderDetailsView(<EnrollmentOrderResult enrollmentDetail={!payment} verifiedEmail={detailEmail} order={order} course={resultCourse} classInfo={aftercare?.currentClass}
        classState={aftercare?.originalClassState} language={language} busy={busy}
        refundPath={canConsultRefund ? '/enrollment/mine?'+refundParams.toString() : undefined}
        balancePath={!order.paymentPaused&&order.bank&&!classCancelled&&(order.payment?.action==='top_up'||!order.payment&&order.status==='partial')
          ? paymentPath(order.id,order.payment?'balance':'upload',true) : undefined}
        uploadPath={canUpload ? '/enrollment/payment?'+proofParams.toString() : undefined}
       />, 'result') : payment ? <div className={existingTransferOnly ? 'enrollment-order-result enrollment-order-result-shell' : 'contents'}>
        {paymentRefresh&&<p role="status" className="enrollment-journey-note">
          {paymentRefresh==='checking'?t(['正在核对付款状态…','Checking payment status…','Memeriksa status pembayaran…']):
            t(['暂时无法确认付款状态。已填写的凭证资料已保留。','Payment status could not be checked. Your proof details are kept.','Status pembayaran belum dapat diperiksa. Isian bukti tetap tersimpan.'])}
          {paymentRefresh==='failed'&&<button type="button" className="enrollment-quiet" disabled={busy} onClick={()=>void refreshPaymentOrder(order.id)}>
            {t(['重试读取','Try again','Coba lagi'])}
          </button>}
        </p>}
        <EnrollmentOrderMail orderId={order.id} language={language}/>
        <EnrollmentPayment order={classCancelled||paymentRefresh?{...order,bank:undefined}:order} course={resultCourse} classInfo={aftercare?.currentClass} language={language}
          status={status ?? ''} canUpload={!!canUpload} file={file} busy={busy||checkingProofReceipt} setFile={next=>{setReceiptCheck(undefined);setFile(next);}}
          proofTransfer={proofTransfer} onProofTransferChange={updateProofTransfer}
          upload={transfer=>void upload(transfer)} existingTransferOnly={existingTransferOnly}
          showTopUp={isBalanceLink&&order.payment?.action==='top_up'}
          submittingProof={submittingProof} proofUploadFailed={rejectedProof} proofFeedback={proofFeedback}/>
      </div> : <>
        <EnrollmentRecordSummary language={language} teacherType={summaryClass?.teacherType} firstLesson={summaryClass?.firstLesson} timeZone={orderTimeZone} title={(summaryClass&&enrollmentClassTitle(summaryClass,language))||t(['班次报名','Class application','Pendaftaran kelas'])}
          status={status} tone={enrollmentOrderTone(order.status,{restored:order.restored,classCancelled})} schedule={summarySchedule}
          sessions={summaryClass?.sessions??resultCourse?.sessions} minutes={summaryClass?.minutes??resultCourse?.minutes}
          statusSection={{kind:'enrollment',description:order.paymentPaused&&<p>{t(enrollmentPaymentPausedCopy)}</p>,fields:[
            [t(['付款截止','Payment deadline','Batas pembayaran']),!order.paymentPaused&&order.status==='awaiting_payment'&&Number.isFinite(Date.parse(order.deadline))&&
              <time dateTime={order.deadline}>{enrollmentDateFormatter(language,'dateTime',orderTimeZone).format(new Date(order.deadline))} {enrollmentTimeZoneLabel(orderTimeZone)}</time>],
          ]}}
          additionalFields={[
            [t(['待付金额','Amount due','Jumlah tagihan']),!paymentBar&&<span className="enrollment-main-amount">{formatCurrency(Math.max(0,order.price-order.received),language)}</span>],
          ]}/>
        {order.payment&&<EnrollmentPaymentInformation order={order} language={language} includeBalance={!paymentBar}/>}
        <EnrollmentOrderInformation order={order} language={language} verifiedEmail={detailEmail}/>
        {canUpload&&paymentBar
          ? <EnrollmentPriceActions label={t(['待付金额','Amount due','Jumlah tagihan'])}
              amount={Math.max(0,order.price-order.received)} language={language} secondaryLink={cancelAction}>
              <EnrollmentJourneyLink className="enrollment-primary" stepEntry="enrollment-order-payment" to={paymentPath(order.id)}>{paymentLabel}</EnrollmentJourneyLink>
            </EnrollmentPriceActions>
          : <EnrollmentRecordActions secondary={cancelAction} primary={canUpload&&<EnrollmentJourneyLink className="enrollment-primary"
            stepEntry={order.paymentPaused?'enrollment-additional-proof':'enrollment-order-payment'} to={paymentPath(order.id,order.paymentPaused?'upload':undefined)}>
            {order.paymentPaused?t(enrollmentExistingTransferCopy):paymentLabel}
          </EnrollmentJourneyLink>}/>}
      </>}
      <EnrollmentOrderWhatsApp key={order.id} orderId={order.id} language={language}/>
      {!showAftercare && !showOrderResult && canConsultRefund && <EnrollmentJourneyLink className="enrollment-quiet" to={'/enrollment/mine?'+refundParams.toString()}>
        {t(['退款咨询','Refund assistance','Bantuan pengembalian dana'])}
      </EnrollmentJourneyLink>}
      {!showAftercare && !showOrderResult && payment && !order.bank && <button type="button" onClick={()=>void run(()=>getOrder(order.id))}>{t(['刷新状态','Refresh status','Muat ulang status'])}</button>}
    </> : (error==='enrollment_order_read_failed' && orderId || recordsReadFailed) && !verified ? null : !verified && !browserOrders && (mine||payment) ? <><EnrollmentGuestOrders language={language}/>{emailLookupForm}</> : !verified && !browserOrders ? <form onSubmit={event=>{event.preventDefault();void (challenge?verify():sendCode());}}>
      <h2>{t(['验证邮箱','Verify your email','Verifikasi email'])}</h2>
      <label>{t(['电子邮箱','Email','Email'])}<input type="email" autoComplete="email" required value={email} disabled={busy} onChange={event=>editEmail(event.target.value)}/></label>
      {challenge && <label>{t(['六位验证码','Six-digit code','Kode enam digit'])}<input autoComplete="one-time-code" required pattern="[0-9]{6}" inputMode="numeric" value={code} onChange={event=>setCode(event.target.value)}/></label>}
      {challenge && <p className="enrollment-code-feedback" role="status">{t(successfulCodeSends>=2?enrollmentCodeHelpCopy.resent:enrollmentCodeHelpCopy.sent)}</p>}
      <button className="enrollment-action" type="submit" disabled={busy}>{t(challenge?['验证','Verify','Verifikasi']:['发送验证码','Send code','Kirim kode'])}</button>
      {challenge && <button type="button" disabled={busy||resendCountdown.waiting} onClick={()=>void sendCode()}>{sendLabel}</button>}
    </form> : payment ? null
    : record ? interestsReadFailed ? interestsNotice
      : waitlistDetail ? renderWaitlistDetail(waitlistDetail)
      : demandDetail ? renderDemandDetail(demandDetail)
      : interests ? <p>{t(['这条记录无法查看。','This record is not available.','Catatan ini tidak tersedia.'])}</p>
      : <p role="status">{t(['正在读取记录…','Loading record…','Memuat catatan…'])}</p>
    : !classId ? <div className="enrollment-records" ref={orders?listContent:undefined}>
      {browserOrders&&<section className="enrollment-journey-note enrollment-browser-orders">
        <p><strong>{t(['本浏览器的报名','Bookings from this browser','Pendaftaran dari browser ini'])}</strong></p>
        <p>{t(['可直接查看本浏览器已授权的全部订单。查询邮箱下其他报名、候补或选课需求，请验证邮箱。','All orders authorized for this browser are shown. Verify your email to find other enrollments, waitlists or course preferences.','Semua pesanan yang diizinkan untuk browser ini ditampilkan. Verifikasi email untuk mencari pendaftaran lain, daftar tunggu, atau preferensi kursus.'])}</p>
        <div className="enrollment-browser-order-actions"><button type="button" className="enrollment-record-link" disabled={busy} onClick={()=>setFindingOtherOrders(value=>!value)} aria-expanded={findingOtherOrders}>
          {t(findingOtherOrders?['收起邮箱查询','Close email lookup','Tutup pencarian email']:['查找其他报名记录','Find other enrollments','Cari pendaftaran lain'])}
        </button>
        <button type="button" className="enrollment-record-link" disabled={busy} onClick={signOutEmail}>{t(['退出本浏览器的报名访问','Sign out of browser bookings','Keluar dari akses pendaftaran browser'])}</button></div>
        {(findingOtherOrders||tab==='waitlist'||tab==='demands')&&emailLookupForm}
      </section>}

      <div className="enrollment-category-tabs enrollment-record-tabs" role="group" aria-label={t(['记录类别','Activity type','Jenis aktivitas'])}>
        {([
          ['all', ['全部','All','Semua']],
          ['orders',['报名','Enrollments','Pendaftaran']],
          ['waitlist',['候补','Waitlist','Daftar tunggu']],
          ['demands',['选课需求','Preferences','Preferensi']],
        ] as const).map(([key,label])=><button type="button" key={key} aria-pressed={tab===key} onClick={()=>selectTab(key)}>
          {t(label)}
        </button>)}
      </div>
      {interestsReadFailed && interestsNotice}
      {(!orders||!browserOrders&&tab!=='orders'&&!interests&&!interestsReadFailed) && !error && <p role="status">{t(['正在读取报名…','Loading enrollments…','Memuat pendaftaran…'])}</p>}
      {([
        [actionableRecords,['需要你处理','Action needed','Perlu tindakan']],
        [activeRecords,['进行中','In progress','Sedang berlangsung']],
        [completedRecords,['已完成','Completed','Selesai']],
      ] as const).map(([group,label])=>!!group.length&&<section className="enrollment-records" key={label[1]}>
        <h2 className="enrollment-history-title">{t(label)}</h2>
        {group.map(item=><div key={item.key}>{item.card}</div>)}
      </section>)}
      {!!pastRecords.length&&<details key={tab} className="enrollment-history">
        <summary className="enrollment-history-title">
          {t(['历史记录','History','Riwayat'])}
          <ChevronDown size={16} aria-hidden="true"/>
        </summary>
        <div className="enrollment-records">
          {pastRecords.map(item=><div key={item.key}>{item.card}</div>)}
        </div>
      </details>}
      {!!orders&&(tab==='orders'||!!interests&&!interestsReadFailed)&&!records.length &&
        <p className="enrollment-record">{t(tab==='waitlist' ? [
          '你还没有候补记录。如果心仪的班次已满，可以在班次详情加入候补。有空位时，我们会通知你申请。',
          'You haven’t joined a waitlist yet. If a class is full, join its waitlist from the class details. We’ll let you know when a seat opens so you can apply.',
          'Kamu belum masuk daftar tunggu. Jika kelas sudah penuh, kamu bisa masuk daftar tunggu dari halaman detail kelas. Kami akan memberi tahu saat ada kursi kosong agar kamu bisa mendaftar.',
        ] : tab==='demands' ? [
          '你还没有登记选课需求。找不到合适班次时，可以登记级别、时段、班型和其他条件，供课程团队查看；登记不保证开班或通知时间。',
          'You haven’t saved any course preferences yet. If no class suits you, submit your level, schedule, class type and other criteria for the course team to review. A new class or notification time is not guaranteed.',
          'Kamu belum menyimpan preferensi kursus. Jika belum ada kelas yang cocok, kirim level, jadwal, jenis kelas, dan kriteria lain untuk ditinjau tim kursus. Pembukaan kelas atau waktu pemberitahuan tidak dijamin.',
        ] : ['该类别暂无记录。','No records in this category.','Belum ada catatan dalam kategori ini.'])}</p>}
    </div> : joined ? <><p role="status">{t(['候补已登记。','You joined the waitlist.','Anda masuk daftar tunggu.'])}</p>
      <EnrollmentJourneyLink to={mineLink+'&tab=waitlist'}>{t(['查看我的候补','View my waitlist','Lihat daftar tunggu saya'])}</EnrollmentJourneyLink></>
    : hasNoSeat ? <form onSubmit={event=>{event.preventDefault();void join();}}>
      <h2>{joinText}</h2>
      <EnrollmentContactFields nameLabel={learnerLabel} nameInput={{value:name,onChange:event=>setName(event.target.value)}}
        phoneLabel={phoneLabel} PhoneInput={ContactPhoneInput} phoneField={phoneField}
        phoneInput={{language,value:phone,onValueChange:setPhone}}/>
      <p>{t(['有空位时可以自行申请。','Apply when a seat becomes available.','Daftar saat kursi tersedia.'])}</p>
      <button className="enrollment-action" type="submit" disabled={busy}>{t(['确认加入候补','Confirm waitlist entry','Konfirmasi daftar tunggu'])}</button>
    </form> : <form onSubmit={event=>{event.preventDefault();void apply();}}>
      <h2>{applyText}</h2>
      <EnrollmentContactFields nameLabel={learnerLabel} nameInput={{value:name,onChange:event=>setName(event.target.value)}}
        phoneLabel={phoneLabel} PhoneInput={ContactPhoneInput} phoneField={phoneField}
        phoneInput={{language,value:phone,onValueChange:setPhone}}/>
      <label><input type="checkbox" checked={priority} onChange={event=>setPriority(event.target.checked)}/> {t(['优先安排顺延或转班方案','Prioritize rescheduling or transfer options','Utamakan opsi penjadwalan ulang atau pindah kelas'])}</label>
      <p>{t(['财务核实足额到账后，报名才算成功。','Enrollment is confirmed after Finance verifies full payment.','Pendaftaran berhasil setelah pembayaran penuh diverifikasi.'])}</p>
      <button className="enrollment-action" type="submit" disabled={busy}>{t(['提交申请','Submit application','Kirim pendaftaran'])}</button>
    </form>}
  </section>;
}
