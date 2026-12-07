export const usesDirectCredentialSetup = (kind: string) =>
  ['smtp', 'ai', 'lark-group', 'lark-app', 'ga', 'meta-ads', 'meta-capi', 'whatsapp'].includes(kind);

export const canReplaceCurrentCredential = (kind: string) => kind === 'lark-app'||kind==='meta-ads'||kind==='meta-capi';
