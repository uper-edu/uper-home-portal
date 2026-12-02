import { createContext, useContext, useEffect, useState, type ReactNode } from 'react';
import { usePublicDiscovery } from '../utils/publicDiscoveryData';
import { emptyPublicHomeContent, type PublicHomeContent } from '../utils/publicHomeContent';
import { beginContentRead } from './CmsContentStatus';

const HomeContentContext = createContext<PublicHomeContent>(emptyPublicHomeContent());
export const usePublicHomeContent = () => useContext(HomeContentContext);
// A server snapshot belongs to the initial document, never to a later SPA visit.
const consumedSnapshots = new WeakSet<PublicHomeContent>();
export function PublicHomeContentProvider({ children }: { children: ReactNode }) {
  const discovery = usePublicDiscovery();
  const seed = discovery?.path === '/' ? discovery.home : undefined;
  const [content, setContent] = useState(() => seed && !consumedSnapshots.has(seed) ? seed : emptyPublicHomeContent());
  useEffect(() => {
    if (seed) consumedSnapshots.add(seed);
    let disposed = false;
    let pending = false;
    let controller: AbortController | undefined;
    const refresh = async () => {
      if (pending || document.visibilityState === 'hidden') return;
      pending = true;
      controller = new AbortController();
      const finish = beginContentRead('public-home');
      const timeout = window.setTimeout(() => controller?.abort(), 15000);
      try {
        const response = await fetch('/api/public/home', { cache: 'no-store', signal: controller.signal });
        const data = await response.json();
        if (!response.ok || !data || !['campaigns','news','stories','programs','classes'].every(key => Array.isArray(data[key]))) throw Error('Public content unavailable');
        if (!disposed) { setContent(data); finish(false); }
      } catch {
        if (!disposed) { setContent(emptyPublicHomeContent()); finish(true); }
      } finally { window.clearTimeout(timeout); pending = false; }
    };
    void refresh();
    const timer = window.setInterval(() => void refresh(), 30000);
    const onVisible = () => void refresh();
    window.addEventListener('focus', onVisible);
    document.addEventListener('visibilitychange', onVisible);
    return () => { disposed = true; controller?.abort(); window.clearInterval(timer); window.removeEventListener('focus', onVisible); document.removeEventListener('visibilitychange', onVisible); };
  }, [seed]);
  return <HomeContentContext.Provider value={content}>{children}</HomeContentContext.Provider>;
}
