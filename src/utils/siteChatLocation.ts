import type {Location} from 'react-router-dom';

type SiteChatBackground = {location: Location; scrollY: number};

export function siteChatBackground(current: Location): SiteChatBackground | undefined {
  if (!['/chat','/chat/session'].includes(current.pathname)) return;
  const background = current.state?.siteChatBackground as SiteChatBackground | undefined;
  const path = background?.location?.pathname;
  if (!path?.startsWith('/') || path.startsWith('//') ||
    /^\/(?:chat|consult|link|enrollment|crm|inbox|monitor|system|cms)(?:\/|$)/i.test(path)) return;
  return background;
}
