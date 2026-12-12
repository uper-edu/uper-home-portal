import{canReceiveConversations,receptionPresenceInput,changePresence,projectPresence}from'../../src/utils/receptionPresence.ts';
import{waEnvironment}from'./whatsappSettings.ts';
import type{Employee}from'./identity.ts';
async function clock(db:any){const row=(await db.query("SELECT DATE_FORMAT(UTC_TIMESTAMP(3),'%Y-%m-%dT%H:%i:%s.%fZ') AS clock")).rows[0];const n=typeof row?.clock==='string'&&/Z$/.test(row.clock)?Date.parse(row.clock):NaN;if(!Number.isFinite(n))throw Error('presence_clock_unavailable');return n;}
export async function readReceptionPresence(db:any,employees:Employee[],actor:Employee){const now=await clock(db);const rows=(await db.query('SELECT user_id,available,revision,data FROM crm_reception_presence WHERE environment=:p1 AND expires_at>:p2',[waEnvironment(),new Date(now)])).rows;return projectPresence(rows,employees,actor,now);}
/** Called inside the normal business-operation transaction; never during startup. */
export async function writeReceptionPresence(db:any,actor:Employee,value:unknown){
 if(!canReceiveConversations(actor))throw Object.assign(Error('reception_presence_forbidden'),{status:403});
 const input=receptionPresenceInput(value),env=waEnvironment();
 await db.query("INSERT INTO crm_reception_presence(environment,user_id,available,revision,expires_at,data) VALUES(:p1,:p2,0,0,UTC_TIMESTAMP(3),JSON_OBJECT('connections',JSON_OBJECT())) ON DUPLICATE KEY UPDATE user_id=user_id",[env,actor.id]);
 const row=(await db.query('SELECT user_id,available,revision,data FROM crm_reception_presence WHERE environment=:p1 AND user_id=:p2 FOR UPDATE',[env,actor.id])).rows[0];const now=await clock(db),result=changePresence(row,input,now);
 const active=Object.values(result.state.connections).filter(v=>!v.closed),expiresAt=Math.max(now,...active.map(v=>v.expiresAt));
 await db.query('UPDATE crm_reception_presence SET available=:p3,revision=:p4,expires_at=:p5,data=:p6 WHERE environment=:p1 AND user_id=:p2',[env,actor.id,result.state.available,result.state.revision,new Date(expiresAt),{connections:result.state.connections}]);
 if(result.availabilityChanged)await db.query('INSERT INTO portal_audit(actor,action,data) VALUES(:p1,:p2,:p3)',[actor.id,'reception.availability',{environment:env,available:result.state.available,revision:result.state.revision}]);
 return {changed:result.changed};
}
