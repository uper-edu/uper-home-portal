import {useEffect,useState,type ComponentProps} from 'react';
import {EnrollmentForm} from './EnrollmentApplication';
import {ContactPhoneInput} from './ContactPhoneInput';
import {EnrollmentDemandForm} from './EnrollmentInterests';
import {rememberVisitorContact} from '../services/rememberVisitorContact';
import * as phoneValidation from '../utils/contactPhone';
import {refreshOwnedContactPrefill} from '../services/contactPrefill';
import {visitorScope} from '../services/visitorScope';

const intakeTools = {ContactPhoneInput, EnrollmentDemandForm, rememberVisitorContact, phoneValidation};
export type EnrollmentIntakeTools = typeof intakeTools;

export function EnrollmentIntake(props: Omit<ComponentProps<typeof EnrollmentForm>, 'intakeTools' | 'payment'>) {
  const [ready,setReady]=useState(false),[owner]=useState(visitorScope);
  useEffect(()=>{const controller=new AbortController();
    void refreshOwnedContactPrefill(owner,AbortSignal.any([controller.signal,AbortSignal.timeout(5000)]))
      .catch(()=>undefined).finally(()=>{if(!controller.signal.aborted&&visitorScope()===owner)setReady(true);});
    return()=>controller.abort();
  },[owner]);
  if(!ready)return <p role="status" className="enrollment-loading">{({zh:'正在准备报名表…',en:'Preparing your form…',id:'Menyiapkan formulir…'})[props.language]}</p>;
  return <EnrollmentForm {...props} intakeTools={intakeTools}/>;
}
