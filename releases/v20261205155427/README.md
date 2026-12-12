# Production Meta Dataset automatic data collection

This directory documents the previously authorized external-platform configuration adjustment for UPER-CRM-PRODUCT-DATASET (`1137126925705823`). It supplies the recorded before/after values for the [production Meta configuration checks](../v20261203071737/prod/config.md). Dev and test were not changed.

## Recorded scope

Disable automatic page/product details and keep only contact email and phone as automatic advanced matching fields. Existing Pixel, direct CRM CAPI, Meta-hosted CAPI, account associations and ad sets were preserved. No application code, database, environment variables or credentials were changed by that adjustment, and no test events were sent.

See [prod/config.md](prod/config.md) for the recorded values, verification boundary and rollback conditions. The [dev](dev/config.md) and [test](test/config.md) notes explicitly record no configuration change.

## Documentation status and verification boundary

These four Markdown files are the local-main documentation handoff for the recorded adjustment. This documentation update does not change Meta settings or indicate GitHub publication, application deployment or execution of SQL. GitHub synchronization and deployment require separate authorization.

The local private verification summary is dated `2026-12-05T22:54:52.560Z` and identifies this version directory. Its Dataset ID and recorded setting values agree with these notes. The production application revision observed in that historical check was `c022eec04d2beefc28d9e4bbec40f1a3853a6f73`; it is not a statement of the currently deployed revision.

This archival review checked the saved documentation against that existing evidence. It did not reopen Meta or recheck its current live settings. Customer records and detailed private evidence remain outside tracked source.

## Delivery and rollback

This directory has no SQL or environment-template changes. No restart, build or deployment is required to apply the documentation. Do not repeat the historical platform adjustment merely because this record is newly committed.

Before any future platform adjustment, obtain authorization and confirm the then-current values. Rollback changes only the previously changed settings described in [prod/config.md](prod/config.md); publishing or reverting this documentation does not apply or undo a Meta configuration change.
