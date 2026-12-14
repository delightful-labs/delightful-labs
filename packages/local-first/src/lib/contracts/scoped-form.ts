/** SDK-, actor-, schema- and localization-free operation/view protocols.
 * Consumer localization bindings resolve state metadata before views reach rendering.
 */
export type FormIssue = { path: readonly PropertyKey[]; code: string; message?: string | undefined }
/** A validation leaf only; I/O/resource workflows belong in an invoked operation actor. */
export type FormSchema<Values> = {
	parseAsync: (value: unknown) => PromiseLike<Values>
}

export type FormSettlement =
	| 'notStarted'
	| 'locallyPersisted'
	| 'confirmed'
	| 'rejected'
	| 'unknown'
export type FormInterruption = 'scopeChanged' | 'cancelled' | 'closed'
export type FormReadiness<Reason> = { kind: 'ready' } | { kind: 'blocked'; reason: Reason }
/** Opaque domain-owned recovery data; consumers must validate it before reuse. */
export type FormRecovery = { checkpoint?: unknown }
export type FormOperationResult<Result, Reason> = FormRecovery &
	(
		| { outcome: 'succeeded'; value: Result; settlement: 'locallyPersisted' | 'confirmed' }
		| { outcome: 'denied' | 'unavailable'; reason: Reason; settlement: 'notStarted' }
		| { outcome: FormInterruption; settlement: FormSettlement }
		| {
				outcome: 'failed'
				code:
					| 'validationFailed'
					| 'operationFailed'
					| 'availabilityFailed'
					| 'unexpected'
					| 'completionFailed'
				settlement: FormSettlement
		  }
		| {
				outcome: 'partial'
				value: Result
				reason: Reason
				settlement: 'locallyPersisted' | 'confirmed' | 'unknown'
		  }
	)
export type FormResult<Result, Reason> =
	| FormOperationResult<Result, Reason>
	| (FormRecovery & { outcome: 'invalid'; issues: readonly FormIssue[]; settlement: 'notStarted' })
export type ScopedFormView<Result, Reason> = {
	feedbackDescriptors?: readonly FormFeedbackDescriptor[]
	feedbackMessages?: readonly (FeedbackMessage & { section: 'readiness' | 'result' })[] | undefined
	labels?: { retry: string; close: string; cancel: string } | undefined
	readiness: FormReadiness<Reason> | { kind: 'observing' | 'failed' | 'closed' }
	content: { kind: 'fields' } | { kind: 'success'; value: Result }
	activity:
		| { kind: 'idle' | 'validating' | 'operating' }
		| { kind: 'settling'; reason: FormInterruption }
	feedback: { kind: 'none' } | { kind: 'result'; result: FormResult<Result, Reason> }
	canSubmit: boolean
	canReset: boolean
	canOpen: boolean
	canCancel: boolean
	fieldsEditable: boolean
	canRetryReadiness: boolean
	draftRevision: number
}
/** Shared rendering surface for form components. */
export type FormPresentation = Pick<
	ScopedFormView<unknown, unknown>,
	| 'labels'
	| 'activity'
	| 'content'
	| 'canSubmit'
	| 'canReset'
	| 'canOpen'
	| 'fieldsEditable'
	| 'draftRevision'
>

/** Revision is assigned by the owner; domain availability must echo it. */
export type FormObservation<Observation> = { revision: number; facts: Observation }
export type FormCapability<Scope, Reason> = {
	revision: number
	scope: Scope
	readiness: FormReadiness<Reason>
}
/** Public adapter protocols; the actor binding is carried by the invocation recipient. */
export type FormCapabilityReportEvent<Scope, Reason> = {
	type: 'FORM_CAPABILITY_REPORTED'
	generation: number
	capability: FormCapability<Scope, Reason>
}
export type FormAssessmentToken = {
	requestId: number
	scopeRevision: number
	generation: number
}
export type FormReadinessResult<Scope, Reason> =
	| { kind: 'assessed'; token: FormAssessmentToken; capability: FormCapability<Scope, Reason> }
	| { kind: 'failed'; token?: FormAssessmentToken }
export type FormRequest<Scope> = FormRecovery & {
	id: number
	scope: Scope
	scopeRevision: number
	values: unknown
}
/** Submission-owned progress, scoped to one request and its original scope lifetime. */
export type FormSubmissionProgressEvent = {
	type: 'FORM_SUBMISSION_PROGRESS'
	requestId: number
	scopeRevision: number
	progress: 'validating' | 'operating'
}
export type FormChildEvent<Observation> =
	| { type: 'OBSERVE'; observation: FormObservation<Observation> }
	| { type: 'INVALIDATE' | 'CANCEL' | 'SHUTDOWN' }
export type FormOperationInput<Values, Scope, Observation> = {
	request: Omit<FormRequest<Scope>, 'values'> & { values: Values }
	observation: FormObservation<Observation>
}

/** Creation accepts drafts as before; editing requires a domain baseline comparison. */
export type FormMode<Values, Observation> =
	| { mode?: 'create' }
	| {
			mode: 'edit'
			initialValues: (observation: Observation) => Values
			valuesEqual: (draft: unknown, initialValues: Values) => boolean
	  }

/** Interruption changes the outcome without discarding domain recovery data. */
export function formInterruptionResult<Result, Reason>(
	outcome: FormInterruption,
	result: FormResult<Result, Reason> | undefined
): FormOperationResult<Result, Reason> {
	return {
		outcome,
		settlement: result?.settlement ?? 'unknown',
		...(result?.checkpoint === undefined ? {} : { checkpoint: result.checkpoint })
	}
}

export type FeedbackMessage =
	| { text: string; role: 'status' | 'alert' }
	| { paragraphs: readonly string[]; role: 'alert' }
export type FormFeedbackInput<Result, Reason> = {
	view: Omit<ScopedFormView<Result, Reason>, 'feedbackDescriptors'>
	subject: string
	reasonText: (reason: Reason) => string
	validationMessages: readonly string[]
	successMessage: { invoke(value: Result): string }['invoke'] | undefined
	action: 'save' | 'archive'
	messages: {
		sessionUnavailable?: string
		settling?: string
		scopeChanged?: string
		cancelled?: string
		closed?: string
		interruptedSaved?: string
		unknown?: string
	}
	blockedRole: (reason: Reason) => 'alert' | 'status'
}

/** Internal state-selected identifiers; worker rendering receives resolved feedback text. */
export const FORM_FEEDBACK = Object.freeze({
	loading: 'loading',
	readinessBlocked: 'readinessBlocked',
	loadFailed: 'loadFailed',
	saved: 'saved',
	completionFailed: 'completionFailed',
	invalid: 'invalid',
	blocked: 'blocked',
	interruptedSaved: 'interruptedSaved',
	unknown: 'unknown',
	operationFailed: 'operationFailed',
	settling: 'settling'
})
export type FormFeedbackKind = (typeof FORM_FEEDBACK)[keyof typeof FORM_FEEDBACK]
export type FormFeedbackDescriptor = {
	section: 'readiness' | 'result'
	message: FormFeedbackKind
}
/** Consumer localization bindings stay private to machine construction/selectors. */
export type FormFeedbackMessages = {
	unknown: () => string
	loading: (input: { subject: string }) => string
	loadFailed: (input: { subject: string }) => string
	saved: (input: { subject: string }) => string
	completionFailed: () => string
	interruptedSaved: () => string
	archiveFailed: (input: { subject: string }) => string
	saveFailed: (input: { subject: string }) => string
	settling: () => string
}

export type FormFeedbackBinding<Result, Reason> = {
	subject: () => string
	reasonText: (reason: Reason) => string
	defaults: FormFeedbackMessages
	retry: () => string
	close: () => string
	cancel: () => string
	invalidMessages?: (issues: readonly FormIssue[]) => readonly string[]
	successMessage?: (value: Result) => string
	action?: 'save' | 'archive'
	blockedRole?: (reason: Reason) => 'alert' | 'status'
}
