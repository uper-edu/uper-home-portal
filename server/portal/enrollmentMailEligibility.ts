type Client={query:(sql:string,args?:unknown[])=>Promise<{rows:any[]}>};
/** Re-check only the newly queued notice. Never regenerates history or changes
 * the underlying order, proof or finance facts. */
export async function enrollmentMailStillCurrent(db:Client,notice:any,clock=Date.now()){
 const kind=notice?.kind;
 if(kind==='assistance_confirmation'){
  const {rows}=await db.query(`SELECT a.id FROM enrollment_assisted_applications a
   JOIN enrollment_classes b ON b.id=a.class_id AND b.revision=a.class_revision
   JOIN crm_courses course ON course.id=b.course_id AND JSON_EXTRACT(course.value,'$.active')=true
   WHERE a.id=:p1 AND a.order_id IS NULL AND a.expires_at>UTC_TIMESTAMP(6)
    AND b.state='published' AND b.data->>'$.recruitmentPausedAt' IS NULL`,[notice.subject_id]);
  return rows.length===1;
 }
 if(!['seat_reserved','proof_received','payment_confirmed','class_cancelled','refund_accepted','refund_recorded','payment_partial','order_cancelled'].includes(kind))return true;
 const row=(await db.query(`SELECT o.state,o.price,o.received,o.payment_due_at,b.state AS class_state FROM enrollment_orders o
  JOIN enrollment_classes b ON b.id=o.class_id WHERE o.id=:p1`,[notice.subject_id])).rows[0];
 if(!row)return false;
 const state=row.state,remaining=Math.max(0,Number(row.price)-Number(row.received));
 if(kind==='seat_reserved'){
  const raw=String(row.payment_due_at),deadline=row.payment_due_at instanceof Date?row.payment_due_at:new Date(raw.replace(' ','T')+(/(?:Z|[+-]\d\d:\d\d)$/.test(raw)?'':'Z'));
  return (['awaiting_payment','partial'].includes(state)||state==='proof_review'&&notice.payload?.explicitOrderResend===true)&&row.class_state!=='cancelled'&&remaining>0&&Number.isFinite(deadline.getTime())&&deadline.getTime()>clock&&
   (notice.payload?.price===undefined||Number(notice.payload.price)===remaining);
 }
 if(kind==='payment_confirmed')return ['paid','recovered'].includes(state)&&Number(row.received)>=Number(row.price)&&row.class_state!=='cancelled';
 if(kind==='proof_received')return ['proof_review','partial','expired'].includes(state);
 if(kind==='payment_partial')return state==='partial'&&remaining>0&&(notice.payload?.received===undefined||Number(notice.payload.received)===Number(row.received));
 if(kind==='class_cancelled')return row.class_state==='cancelled';
 if(kind==='refund_accepted')return state==='refunding'||notice.payload?.expected===0&&['ended','refunded'].includes(state);
 if(kind==='refund_recorded')return ['refunding','refunded'].includes(state);
 return ['ended','cancelled'].includes(state);
}
