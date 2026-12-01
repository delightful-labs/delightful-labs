# Clipper shared exports

The existing private `@delightful-clipper/web` workspace package owns the shared
domain implementation. Extension production code consumes its 21 explicit
exports instead of private `web/src` paths. There are no wildcard exports or new
packages. Test helpers remain private. The package is not selected for publication.

The exports cover the existing application component, domain contracts, capture/
reader helpers, localization, diagnostics, account/store integration, application/
library workflows and typed Worker bindings. The identity-scope entry re-exports
only the existing selector; the host machine is not a supported export.

These are TypeScript/Svelte source entry points for the existing Vite consumers.
Internal producer imports remain relative. Routes, server handlers, fixtures,
test support and environment/deployment artifacts are excluded from the pack.
Hosts retain their DLF native Worker-asset bindings and app-specific coordinates.
Extension account confirmation/capture and web local-first startup keep their
existing, distinct policies; this boundary does not change their owners.

`pnpm check:shared-exports` checks production import boundaries, packs the producer,
resolves every export and rejects private imports in an isolated consumer, then
builds the packed browser/Svelte/Worker graph and executes canonical URL, capture
and localization contracts. The graph must not fall back to original web source
or include server modules. `pnpm verify` includes this check. Both application
builds and native browser campaigns qualify the actual shared consumers.
