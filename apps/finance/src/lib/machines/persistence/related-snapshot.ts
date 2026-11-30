/** Issue each selected related read even if a peer throws synchronously. */
export function relatedRead<Value>(read: () => Value | PromiseLike<Value>): Promise<Value> {
	return Promise.resolve().then(read)
}
/** Unwrap only after the owning leaf has drained every selected related read. */
export function snapshotValue<Value>(result: PromiseSettledResult<Value>): Value {
	if (result.status === 'rejected') throw result.reason
	return result.value
}
