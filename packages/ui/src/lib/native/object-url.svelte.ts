/** A component owns these Blob URLs; supplied URLs remain caller-owned. */
export function objectUrl(file: () => Blob | null | undefined) {
	let value = $state<string>()
	$effect(() => {
		const source = file(),
			url = source ? URL.createObjectURL(source) : undefined
		value = url
		return () => {
			if (url) URL.revokeObjectURL(url)
		}
	})
	return () => value
}
