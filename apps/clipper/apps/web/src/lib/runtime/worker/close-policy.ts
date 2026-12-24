import {
	REALM_CLOSE_POLICY as sharedClosePolicy,
	type RealmCloseIssue
} from 'delightful-local-first/worker/realm-close'

export const REALM_CLOSE_POLICY = Object.freeze({ ...sharedClosePolicy, surfaceMs: 10_000 })
export type WorkerCloseIssue = RealmCloseIssue<'reader' | 'attachments'>
