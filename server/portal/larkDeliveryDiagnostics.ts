import {isolatedLarkRuntime,larkDeliveryEnabled} from './larkChannelModes.ts';
import {larkBusinessEnvironment} from './larkBusinessSettings.ts';
import type {LarkBusinessContext} from '../../src/utils/larkDeliveryDiagnostics.ts';
export {larkBusinessDelivery} from '../../src/utils/larkDeliveryDiagnostics.ts';
/** Read-only. Never creates the environment setting or changes a channel. */
export async function readLarkBusinessContext(db:{query:Function},env=process.env):Promise<LarkBusinessContext>{
 return {enabled:await larkDeliveryEnabled(db,env),isolated:isolatedLarkRuntime(env),environment:larkBusinessEnvironment(env)};
}
