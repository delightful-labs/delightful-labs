/** Narrow a required actor fact without rejecting a deliberately nullable value. */
export function required<Value>(value: Value | undefined): Value {
	if (value === undefined) throw new Error('invalid-machine-context')
	return value
}

/** Narrow a fact whose owning state also requires it to be non-null. */
export function requiredNonNull<Value>(value: Value | null | undefined): Value {
	if (value === null) throw new Error('invalid-machine-context')
	return required(value)
}
