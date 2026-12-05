/** A purchase business fact is written in the financial transaction, before dispatch.
 * Delivery state is deliberately irrelevant. Mail receipts are never payment facts. */
export function enrollmentFirstPaidSql(orderAlias='o',environment=':p1'){
 if(!/^[a-z]+$/.test(orderAlias)||!/^:p\d+$/.test(environment))throw Error('Invalid financial SQL alias');
 return `(SELECT MIN(paid.occurred_at) FROM crm_payment_analytics paid WHERE paid.environment=${environment} AND paid.project_id=CONCAT('enrollment:',${orderAlias}.id) AND paid.kind='purchase')`;
}
