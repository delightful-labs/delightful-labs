import { untrack } from 'svelte'

/** Component-owned native files and reset subscription; no synthetic input events. */
export function fileInput(binding: {
	input: () => HTMLInputElement | undefined
	files: () => readonly File[]
	reset: () => void
}) {
	$effect(() => {
		const node = binding.input(),
			selected = binding.files()
		if (!node) return
		untrack(() => {
			if (
				node.files?.length === selected.length &&
				selected.every((file, index) => node.files?.[index] === file)
			)
				return
			if (!selected.length) {
				node.value = ''
				return
			}
			const transfer = new DataTransfer()
			for (const file of selected) transfer.items.add(file)
			node.files = transfer.files
		})
	})
	$effect(() => {
		const node = binding.input()
		if (!node) return
		const root = node.getRootNode()
		let pending: ReturnType<typeof setTimeout>[] = []
		let attached = true
		const reset = (event: Event) => {
			if (event.target !== node.form) return
			// A microtask checkpoint can precede later native/delegated reset listeners.
			const task = setTimeout(() => {
				pending = pending.filter((item) => item !== task)
				if (attached && !event.defaultPrevented && event.target === node.form)
					binding.reset()
			}, 0)
			pending.push(task)
		}
		// Native association is read at dispatch, including form-attribute changes.
		root.addEventListener('reset', reset, true)
		return () => {
			attached = false
			for (const task of pending) clearTimeout(task)
			pending = []
			root.removeEventListener('reset', reset, true)
		}
	})
}
