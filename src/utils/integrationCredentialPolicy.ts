export const usesDirectCredentialSetup = (kind: string) =>
  ['smtp', 'ai', 'lark-group', 'lark-app', 'ga', 'meta-ads', 'meta-capi'].includes(kind);

export const canReplaceCurrentCredential = (kind: string) => kind === 'lark-app'||kind==='meta-ads'||kind==='meta-capi';
