export const usesDirectCredentialSetup = (kind: string) =>
  ['smtp', 'ai', 'lark-group', 'lark-app', 'ga', 'meta-ads', 'meta-capi', 'whatsapp'].includes(kind);

export const canReplaceCurrentCredential = (kind: string) => ['lark-app','meta-ads','meta-capi','whatsapp'].includes(kind);
