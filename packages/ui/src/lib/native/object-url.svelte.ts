/** One component owns its Blob URL; externally provided URLs stay caller-owned. */
export function objectUrl(file: () => Blob | null | undefined) {
	let value = $state<string>()
	$effect(() => {
		const source = file(),
			current = source ? URL.createObjectURL(source) : undefined
		value = current
		return () => {
			if (current) URL.revokeObjectURL(current)
		}
	})
	return () => value
}
