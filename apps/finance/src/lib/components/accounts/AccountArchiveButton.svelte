<script lang="ts">
	import { Button, ButtonContent } from 'delightful-ui'
	import ArchiveIcon from 'tdesign-icons-svg/src/folder-minus.svg?component'
	let {
		view,
		onarchive
	}: {
		view: import('#lib/contracts/worker-accounts.js').WorkerAccountArchiveControl | undefined
		onarchive: () => void
	} = $props()
</script>

{#if view?.visible}<Button
		type="button"
		disabled={view.disabled}
		aria-busy={view.loading}
		onclick={onarchive}
	>
		<ButtonContent icon={ArchiveIcon} loading={view.loading} text={view.label} />
	</Button>{:else if view?.message}<p>{view.message}</p>{/if}
