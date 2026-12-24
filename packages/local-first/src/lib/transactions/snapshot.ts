/** Capture a selected native read's synchronous throw as a settled promise too. */
export function relatedRead<Value>(read: () => Value | PromiseLike<Value>): Promise<Value> {
	return Promise.resolve().then(read)
}

export function snapshotValue<Value>(result: PromiseSettledResult<Value>): Value {
	if (result.status === 'rejected') throw result.reason
	return result.value
}

/** Observe every issued read before reporting failure to its transaction owner.
 * Native Promise.all preserves the tuple's values/types after the drain. */
export async function settledReads<const Reads extends readonly unknown[]>(reads: Reads) {
	await Promise.allSettled(reads)
	return Promise.all(reads)
}
