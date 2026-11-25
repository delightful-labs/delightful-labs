# Immutable pre-preference native bindings

These three generated files are copied unchanged from commit `a5bcd96a`:
`apps/clipper/apps/web/src/lib/backend/jazz/{jazz.generated.ts,jazz.app.json,jazz.permissions.json}`.
They qualify an actual persistent store written by the prior application, rather
than a hand-written approximation or the migration's partial witness tables.

Do not regenerate them from the current schema. The fixture reuses only the
unchanged native progress transform implementation. Native tests open this
schema, close its store, reopen with the new application schema, and verify
local import, history preservation, old-schema writes and repeated disk reopen.

The organization upgrade test shares these same bindings: this exact baseline
predates both native-field migrations. No second approximate schema fixture is
needed to qualify organization history and document-state preservation.

The tag upgrade test also reuses this exact baseline to qualify old assignment
history, removed vocabulary and local-only edits through the additive native tag
tables. The three generated files remain unchanged.

The resume upgrade test uses these bindings for the original growing position
array. It qualifies effective local-only import, a backward native edit, queued
old-schema writes and repeated offline disk reopen without regenerating the fixture.
