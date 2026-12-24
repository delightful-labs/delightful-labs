# Remembered workspace and account selections

Status: design accepted for implementation; the first storage batch has passed
its approved scoped behavioral tests. Selection actor integration remains pending. See
[implementation progress](implementation.md).

The user requested remembering account selections and the selected workspace
across browser closure, asked about native XState persistence, and authorized
planning a broader refactor to avoid duplicated logic. This directory records
that plan without changing the historical active-feature selector.

## Intended behavior

1. Opening a workspace-less Finance entry restores the last successfully
   activated, locally accessible workspace for the current identity. With no
   usable remembered preference, retain the existing profile-initial-workspace
   and stable-ID fallback. Preserve empty-workspace creation/restoration flows.
2. Explicit workspace URLs, including back/forward navigation, take precedence.
   Malformed or inaccessible explicitly scoped links keep their existing
   unavailable behavior. Never silently open another ledger for those links.
   Legacy transaction links still resolve their owning workspace first.
3. Restore the account filter independently for each identity and workspace.
   Switching A → B → A restores each workspace's selection within a session and
   after a browser-process restart.
4. Preserve the existing filter semantics: `null` includes all accessible active
   accounts, including accounts observed later; `[]` selects none; an explicit
   ID list selects that subset and does not automatically include new accounts.
5. Preserve persisted account ordering and existing order-editor behavior. Order
   editing and account filtering remain independent interactions.
6. Preferences are local to a browser origin/profile and backend namespace. They
   do not synchronize through Jazz or retarget another open tab. Concurrent tabs
   may use different workspace/filter states; the last committed change to a
   preference is the default for a subsequent visit.
7. A preference is a hint, never authorization. Use existing membership/grant
   observations. Do not erase saved IDs because a local query is empty, partial,
   temporarily unavailable, or still loading. Effective selection uses only
   currently readable, active accounts.
8. Storage failure leaves ordinary Finance use available with in-memory choices.
   Never show another identity's/workspace's preferences while loading a new
   scope. Do not present an all-accounts financial result as restored while the
   account preference is unresolved.
9. Navigation, sign-out, identity replacement, restoration, and shutdown preserve
   existing financial drains and discard unfinished form input as today. No
   transaction drafts, provider operations, credentials, or financial writes are
   persisted by this feature.

## Changes to existing requirements

This feature extends spec 006 FR-014's workspace-less default precedence with a
browser-local remembered workspace before the profile default. Its URL identity,
independent-tab behavior, access rules, and native navigation remain in force.
The profile's `initialWorkspaceId` continues to describe the initial/default
workspace; switching does not rewrite that Jazz record.

Worker application tests currently expect the filter to reset on scope/session
replacement. The revised contract withdraws the old selection immediately and
restores the newly bound scope's preference; a first visit still defaults to all.

## Acceptance scenarios

| Scenario                                                                     | Required outcome                                                                    |
| ---------------------------------------------------------------------------- | ----------------------------------------------------------------------------------- |
| Choose workspace B and a subset, close the browser, reopen an unscoped entry | B and its subset return after committed preference writes                           |
| Select no accounts, restart                                                  | No accounts remain selected                                                         |
| Select all, restart, observe a new readable account                          | New account is included                                                             |
| Alternate two workspaces                                                     | Each retains its own filter and order                                               |
| Open a direct link to A while B is remembered                                | A opens; no intermediate redirect to B                                              |
| Open a malformed or inaccessible explicit workspace link                     | Existing unavailable behavior; no remembered fallback                               |
| Remembered workspace becomes inaccessible                                    | Unscoped entry uses the existing accessible fallback; direct links remain unchanged |
| Change identity or backend namespace                                         | No previous scope's preferences leak into the view or writes                        |
| Delayed load arrives after a user choice or A → B → A                        | Stale result cannot replace the current choice                                      |
| Persisted filter names a missing or revoked account                          | No inaccessible data appears; partial observations do not destroy saved intent      |
| Two tabs change different preferences                                        | Changes do not overwrite unrelated fields or navigate the other tab                 |
| Storage is blocked, invalid, or fails                                        | App remains usable; no false durability claim                                       |
| Close after acknowledged local commit                                        | Reopen reads the committed choice                                                   |

Browser termination before an IndexedDB transaction commits cannot guarantee
retention. Normal close drains issued work where the host remains alive; tests
must distinguish committed durability from an interaction merely being rendered.

See [architecture and decisions](plan.md) and [implementation sequence](tasks.md).
