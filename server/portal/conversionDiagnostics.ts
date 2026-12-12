import {reportFailure} from '../failures.ts';
import {openMetaData} from './metaConversions.ts';
import {conversionMatchingCoverage} from '../../src/utils/conversionDiagnostics.ts';
/** Called only behind integration-admin authorization. Matching values never leave this function. */
export function conversionSourceDiagnostic(environment:string,row:any,clock=Date.now()){
 const {payload,...publicRow}=row;
 let matching:Record<string,string>|undefined;try{if(payload)matching=openMetaData(environment,row.id,payload);}catch(error){reportFailure('meta.diagnostic_unreadable',error,'warn');/* report unavailable */}
 const status=row.last_source?.matchingStatus;
 return {...publicRow,coverage:conversionMatchingCoverage(matching,['known_child','identity_conflict','identity_unconfirmed'].includes(status),clock),
  matchingStatus:status??(matching?.unresolvedIdentity==='true'?'identity_unconfirmed':row.lead_id?'recorded_contact':'anonymous_browser'),
  matchingCapturedAt:matching?.capturedAt??null,coverageBasis:'stored_contact',
 };
}
