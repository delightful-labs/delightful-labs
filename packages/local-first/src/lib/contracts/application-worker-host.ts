export type ApplicationHostPostReceipt = { kind: 'posted' | 'unknown' | 'refused' }
/** Native Window resources; application protocols and session policy remain local. */
export type ApplicationHostWorker = Pick<
	Worker,
	'postMessage' | 'terminate' | 'onmessage' | 'onerror' | 'onmessageerror'
>
export type ApplicationHostFailure =
	| 'acquisition'
	| 'initialization'
	| 'post'
	| 'worker'
	| 'message'
	| 'delivery'
	| 'protocol'
	| 'release'
export type ApplicationHostCustody = Readonly<{
	worker: ApplicationHostWorker | undefined
	ports: readonly MessagePort[]
	errors: readonly unknown[]
	/** Native cleanup capability only. The recipient must first establish closure. */
	disposeAfterClosure: () => boolean
}>
export type ApplicationHostAcquisition = Readonly<{
	/** Record the primary Worker before any adapter setup can throw. */
	worker: <Value extends ApplicationHostWorker>(worker: Value) => Value
	port: (port: MessagePort) => MessagePort
	own: (release: () => void) => void
}>
export type ApplicationHostResources<Request> = Readonly<{
	worker: ApplicationHostWorker
	/** Re-enter the chart so detached/faulted hosts refuse native observations too. */
	post: (message: Request) => void
	/** Register immediately after acquisition, before another fallible native call. */
	own: (release: () => void) => void
	channel: () => MessageChannel
}>
export type ApplicationHostClassification<Reply> =
	| { kind: 'closed' }
	| { kind: 'failed' }
	| { kind: 'message' | 'control'; data?: Reply; acceptedPorts?: readonly MessagePort[] }
export type ApplicationWorkerHostInput<Request, Reply> = Readonly<{
	open: (acquisition: ApplicationHostAcquisition) => {
		worker: ApplicationHostWorker
		/** Optional native post-close callback; acquisition cleanup uses own/port. */
		release?: () => void
	}
	configure: (resources: ApplicationHostResources<Request>) => {
		message: unknown
		transfers?: Transferable[]
	}
	classify: (event: MessageEvent<Reply>) => ApplicationHostClassification<Reply>
	message: (event: MessageEvent<Reply>) => void | { kind: 'closed' }
	postClose: (worker: ApplicationHostWorker) => void
	/** Total native observation callbacks, never domain operations. */
	failed: (reason: ApplicationHostFailure) => void
	/** Genuine domain closure plus successful native release; never a timeout. */
	closed: () => void
	/** Total transfer of exact native custody to the containing host lifetime. */
	retainDetached: (receipt: ApplicationHostCustody) => void
}>
