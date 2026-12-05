import {registerHooks} from 'node:module';
/** Node server-render tests exercise markup; the browser/build validates real CSS. */
export function ignoreServerRenderStyles(){
 return registerHooks({load(url,context,next){return url.endsWith('.css')?{format:'module',source:'export {};',shortCircuit:true}:next(url,context);}});
}
