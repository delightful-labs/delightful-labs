<script lang="ts">
	import { Icon, ScreenReaderText } from 'delightful-ui'
	import ManageIcon from 'tdesign-icons-svg/src/setting.svg?component'
	import EditIcon from 'tdesign-icons-svg/src/edit.svg?component'
	import SaveIcon from 'tdesign-icons-svg/src/save.svg?component'
	import CancelIcon from 'tdesign-icons-svg/src/close.svg?component'
	import ArchiveIcon from 'tdesign-icons-svg/src/folder-minus.svg?component'
	import RestoreIcon from 'tdesign-icons-svg/src/file-restore.svg?component'
	import DeleteIcon from 'tdesign-icons-svg/src/delete.svg?component'

	const icons = {
		manage: ManageIcon,
		edit: EditIcon,
		save: SaveIcon,
		cancel: CancelIcon,
		archive: ArchiveIcon,
		restore: RestoreIcon,
		delete: DeleteIcon
	}
	let { action, label }: { action: keyof typeof icons; label: string } = $props()
</script>

<Icon icon={icons[action]} />
{#if action === 'edit'}
	<span>{label}</span>
{:else}
	<ScreenReaderText>{label}</ScreenReaderText>
{/if}
