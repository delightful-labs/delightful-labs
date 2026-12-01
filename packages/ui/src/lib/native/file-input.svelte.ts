import { untrack } from 'svelte'
import type { Attachment } from 'svelte/attachments'

/** Own only native synchronization and post-dispatch reset delivery. */
export function fileInput(
	files: () => readonly File[],
	reset: () => void
): Attachment<HTMLInputElement> {
	return (node) => {
		$effect(() => {
			const selected = files()
			untrack(() => {
				if (
					node.files?.length === selected.length &&
					selected.every((file, index) => node.files?.[index] === file)
				)
					return
				if (!selected.length) node.value = ''
				else {
					const transfer = new DataTransfer()
					for (const file of selected) transfer.items.add(file)
					node.files = transfer.files
				}
			})
		})
		const root = node.getRootNode()
		let pending: ReturnType<typeof setTimeout>[] = []
		const onreset = (event: Event) => {
			if (event.target !== node.form) return
			const task = setTimeout(() => {
				pending = pending.filter((item) => item !== task)
				if (!event.defaultPrevented && event.target === node.form) reset()
			}, 0)
			pending.push(task)
		}
		root.addEventListener('reset', onreset, true)
		return () => {
			root.removeEventListener('reset', onreset, true)
			for (const task of pending) clearTimeout(task)
		}
	}
}
