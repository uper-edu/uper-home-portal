import {useEffect,useState} from 'react';
import {enrollmentCopy} from '../utils/enrollmentCatalog';
import type {InterestLanguage} from '../utils/enrollmentInterestCopy';

export function useEnrollmentCodeResend(resendAt:number|undefined,language:InterestLanguage) {
  const [,setClock]=useState(0);
  const seconds=Math.max(0,Math.ceil(((resendAt??0)-Date.now())/1000));

  useEffect(()=>{
    if(!resendAt||resendAt<=Date.now())return;
    let timer:number;
    const tick=()=>{
      window.clearTimeout(timer);
      const remaining=resendAt-Date.now();
      setClock(Date.now());
      if(remaining>0)timer=window.setTimeout(tick,remaining%1000||1000);
    };
    tick();
    window.addEventListener('focus',tick);
    document.addEventListener('visibilitychange',tick);
    return ()=>{
      window.clearTimeout(timer);
      window.removeEventListener('focus',tick);
      document.removeEventListener('visibilitychange',tick);
    };
  },[resendAt]);

  const label=enrollmentCopy(language,[`${seconds} 秒后可重发`,`Resend in ${seconds}s`,`Kirim ulang dalam ${seconds} dtk`]);
  return {waiting:seconds>0,label};
}
