import path from 'node:path';

/** Infrastructure identity for an explicitly authorized, disposable local acceptance run.
 * It never grants access to a business database or a production deployment. */
export function localAcceptanceConfiguration(env=process.env){
  if(env.PORTAL_DEPLOYMENT!=='local-acceptance')return null;
  const port=Number(env.PORT),database=URL.parse(env.MYSQL_TRIAL_URL??'');
  if(env.PORTAL_ENV!=='test'||env.APP_ENV!=='local'||env.TRIAL_DATASET!=='synthetic'||
    env.PLATFORM_MODE!=='local'||env.PORTAL_DATABASE_DRIVER!=='mysql'||
    !Number.isInteger(port)||port<1024||port>65535||[3000,4000].includes(port)||
    env.APP_URL!==`http://localhost:${port}`||env.PORTAL_PUBLIC_ORIGIN!==env.APP_URL||
    database?.protocol!=='mysql:'||!['localhost','127.0.0.1','[::1]'].includes(database.hostname)||
    !/^uper_trial_(?:[a-z0-9]+_)?acceptance_\d{14}$/.test(database.pathname.slice(1))||
    env.PORTAL_ENROLLMENT_SIMULATION_DATABASE!==database.pathname.slice(1)||
    !env.PORTAL_ENROLLMENT_SIMULATION_MAILBOX||!path.isAbsolute(env.PORTAL_ENROLLMENT_SIMULATION_MAILBOX))
    throw Error('Local acceptance requires a dedicated loopback port, disposable synthetic database and private simulation mailbox');
  return {port,database:database.pathname.slice(1)};
}
