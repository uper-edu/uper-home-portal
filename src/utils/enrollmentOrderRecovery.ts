/** Payment links follow current server facts. A stale email can never imply a new payment is needed. */
export function enrollmentRecoveryDestination(id:string,language:string,order:{status?:string;payment?:{action?:string;awaitingVerification?:boolean}},preferPayment:boolean,view='',target=''){
 const payable=preferPayment&&['awaiting_payment','partial'].includes(order.status??'')&&['transfer','top_up'].includes(order.payment?.action??'')&&!order.payment?.awaitingVerification;
 const query=new URLSearchParams({lang:language,order:id});
 if(!payable&&['refund','invitation'].includes(view)){query.set('view',view);if(view==='invitation'&&/^[a-zA-Z0-9-]{1,64}$/.test(target))query.set('target',target);}
 return (payable?'/enrollment/payment':'/enrollment/mine')+'?'+query;
}
