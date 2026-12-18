import type {ReactNode} from 'react';

/** Only use for a count that is a subset of its base. Missing data is not a zero. */
export function adminCountRate(count:number|null|undefined,base:number|null|undefined){
  if(count==null||base==null||!Number.isFinite(count)||!Number.isFinite(base)||base<=0||count<0||count>base)return '—';
  return (100*count/base).toFixed(1)+'%';
}

/** The column heading or table caption names the base. Children preserve existing count links. */
export function AdminCountRate({count,base,children}:{
  count:number|null|undefined;base:number|null|undefined;children?:ReactNode;
}){
  if(count==null||!Number.isFinite(count)||count<0)return <>—</>;
  return <span className="admin-count-rate">
    {children??count}{' '}<span className="admin-count-rate-share">{adminCountRate(count,base)}</span>
  </span>;
}
