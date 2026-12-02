import {lazy, type ComponentType} from 'react';
import {loadPageModule} from './moduleLoadRecovery';

/** React.lazy for page chunks, with retries and the guarded first-load reload. */
export function lazyWithRetry<T extends ComponentType<any>>(factory:()=>Promise<{default:T}>) {
  return lazy(()=>loadPageModule(factory));
}
