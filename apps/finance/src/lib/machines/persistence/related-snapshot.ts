/** Observe all issued reads before the transaction owner may start cleanup. */
export function relatedRead<Value>(read: () => Value | PromiseLike<Value>): Promise<Value> {
	return Promise.resolve().then(read)
}

export function snapshotValue<Value>(result: PromiseSettledResult<Value>): Value {
	if (result.status === 'rejected') throw result.reason
	return result.value
}
