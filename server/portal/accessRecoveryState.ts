import {reportHttpFailure} from '../failures.ts';
import { pool } from "./store.ts";
export {administratorPermissions,fullAdministrator} from "./accessAdministrator.ts";
export async function restoreState(c: any = pool) {
  return (
    (await c.query("SELECT value FROM access_state WHERE id='restore_review'"))
      .rows[0]?.value || null
  );
}
export async function saveRestoreState(c: any, value: any) {
  await c.query(
    "INSERT INTO access_state(id,value) VALUES('restore_review',:p1) ON DUPLICATE KEY UPDATE value=VALUES(value)",
    [JSON.stringify(value)],
  );
}
export async function accessRestoreGate(q: any, r: any, next: any) {
  if (!q.path.startsWith("/api/")) return next();
  try {
    const state = await restoreState();
    if(process.env.PORTAL_DEPLOYMENT==='company-trial' && state?.required && q.path==='/api/health' && q.method==='GET'){
      r.setHeader('Cache-Control','no-store');
      r.json({status:'ok',businessReady:false,reviewRequired:true});
      return;
    }
    if (
      state?.required &&
      !q.path.startsWith("/api/admin/access") &&
      !/^\/api\/crm\/auth\/(login|logout|me|password|operations(?:\/.*)?)$/.test(q.path)
    ) {
      r.status(423).json({ error: "access_restore_required" });
      return;
    }
    next();
  } catch(error){reportHttpFailure(error,'accessRecoveryState',503);
    r.status(503).json({ error: "access_unavailable" });
  }
}
