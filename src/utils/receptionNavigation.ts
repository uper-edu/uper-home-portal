/** Same authenticated workspace, with a stable standalone URL. No identity or source inference. */
export function isInboxPath(pathname:string){return /^\/inbox\/?$/i.test(pathname);}
export function receptionWorkspaceUrl(href:string,standalone:boolean){
 const current=new URL(href,'https://navigation.invalid'),params=new URLSearchParams();
 if(!standalone)params.set('tab','whatsapp');
 for(const key of ['lang','thread']){const value=current.searchParams.get(key);if(value)params.set(key,value);}
 return (standalone?'/inbox':'/crm')+(params.size?'?'+params:'');
}
