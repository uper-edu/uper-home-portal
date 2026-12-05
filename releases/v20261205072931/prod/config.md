# prod: Guest enrollment V2

No new infrastructure or business environment variables. Preserve existing sender, Meta, Lark, payment, permission and worker configuration. Guest access reuses the existing HttpOnly visitor cookie, bound to one order with the original visitor expiry. No external send is enabled by this release.
