import type {MetaSettings} from './metaConversions';

export type MetaCredentialStatus={source:string;context:string[];metaCapi?:{datasetId:string}};
export type MetaSetupBlock='save_target'|'save_test_code'|'save_connection'|'credential_loading'|'verify_token';

/** Readiness is for the saved target, never for an unsaved ID or an old credential. */
export function metaConversionSetup(saved:MetaSettings,draft:MetaSettings,credential:MetaCredentialStatus|null){
  const validTarget=/^\d{5,32}$/.test(saved.datasetId)&&saved.datasetId!=='1473811624874204';
  const connectionDirty=draft.datasetId!==saved.datasetId||draft.testEventCode!==saved.testEventCode;
  const tokenSetupBlock:MetaSetupBlock|undefined=!validTarget?'save_target':connectionDirty?'save_connection':
    !/^\w{1,100}$/.test(saved.testEventCode)?'save_test_code':undefined;
  const tokenReady=!!credential&&credential.source==='managed'&&credential.context[0]===saved.datasetId&&credential.metaCapi?.datasetId===saved.datasetId;
  const deliveryBlock:MetaSetupBlock|undefined=!validTarget?'save_target':draft.datasetId!==saved.datasetId?'save_connection':
    draft.mode==='test_events'&&!draft.testEventCode?'save_test_code':!credential?'credential_loading':!tokenReady?'verify_token':undefined;
  return {connectionDirty,tokenSetupBlock,tokenReady,
    // Simulation is useful before any Meta connection exists and sends nothing externally.
    deliveryBlock:draft.mode==='simulation'?undefined:deliveryBlock,
    targetLocked:saved.enabled||saved.pixelEnabled===true};
}
