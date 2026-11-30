# Clipper shared exports

The existing private `@delightful-clipper/web` workspace package owns the domain
implementation shared by the web application and extension. Its explicit package
exports are the supported boundary. Implementation files remain relative imports
inside that producer; consumers must not import `web/src` or unexported paths.
There is one schema, validator, localization and runtime implementation, with
coherent Jazz, XState and Svelte identities. No public package release is selected.

| Export family                                            | Ownership                                                                                                       |
| -------------------------------------------------------- | --------------------------------------------------------------------------------------------------------------- |
| `application`                                            | Framework-independent Svelte account/recovery composition; callers provide coordinates and their Worker factory |
| `contracts/*`, `capture/*`, `reader/text`                | Canonical domain validators, DTOs and extraction/identity helpers                                               |
| `jazz/account`, `jazz/account-store`                     | Native account integration and the common endpoint/environment selection binding                                |
| `workflow/*`                                             | Clipper readiness and library behavior, plus shared event types                                                 |
| `worker/client`, `worker/serve`, `worker/identity-scope` | Typed Window/Worker bindings; the host machine itself remains private                                           |
| `localization`, `diagnostics`                            | Existing bundled catalog integration and sanitized machine diagnostics                                          |

There are no wildcard exports. In particular, server handlers, SvelteKit routes,
framework-only components, test helpers and implementation paths are not shared
APIs. Package files contain source modules suitable for the existing Vite/Svelte
consumers; nested package exclusions omit server and test fixtures. Native worker
asset aliases are bound by each host's existing DLF build integration. The
extension no longer needs a SvelteKit public-environment shim.

The extension uses an ordinary first-party workspace link. Its explicit account
connection, trusted sign-in popup and capture continuation remain extension-owned.
Web first-use still opens a local library without signup. These product policies
are intentionally distinct from shared native session/host ownership.

Custom Worker factories receive DLF's acquisition capability. Register the Worker
before adapter setup and register private bootstrap ports immediately. The shared
host releases partial acquisition before initialization if setup fails, and runs
the adapter's post-close callback only after actual domain closure and successful
native release. App-specific connection confirmation remains on its private port.

`pnpm check:shared-exports` packs this package into an isolated consumer, checks
all 22 explicit exports and private-path refusal, excludes server/test/deploy
files, builds the packed browser/Svelte/native-worker graph, and executes canonical
URL/capture/localization checks from the packed contract bundle. It rejects a
fallback to original web source or web server modules. `pnpm verify` includes this
gate. Both app builds, type checks, worker and packaged-extension browser campaigns
qualify the actual producers and consumers; the combined monorepo review records
version-qualified results and known limits.
