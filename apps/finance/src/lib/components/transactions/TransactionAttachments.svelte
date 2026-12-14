<script module lang="ts">
	export type AttachmentImage = {
		id: string
		fileId: string
		name: string
		source: string
		previewLabel: string
		removeLabel: string
	}
</script>

<script lang="ts">
	import { AvatarImageTile, Button } from 'delightful-ui'
	let {
		copy,
		images,
		canEdit = false,
		removingIds = [],
		failedIds = [],
		onremove,
		onedit,
		editableIds = []
	}: {
		copy: Pick<
			import('#lib/contracts/worker-control-labels.js').FinanceControlLabels,
			'close' | 'editImage' | 'imageDetails' | 'imagesRemoveFailed' | 'removeImage'
		>

		images: readonly AttachmentImage[]
		canEdit?: boolean
		removingIds?: readonly string[]
		failedIds?: readonly string[]
		onremove?: ((id: string) => void) | undefined
		onedit?: (id: string) => void
		editableIds?: readonly string[]
	} = $props()
</script>

{#each images as image (image.id)}
	<div class="item">
		<AvatarImageTile
			name={image.name}
			preview={image.source}
			downloadUrl={image.source}
			alt={image.previewLabel}
			infoLabel={copy.imageDetails}
			closeLabel={copy.close}
			removeLabel={copy.removeImage}
			removeAccessibleLabel={image.removeLabel}
			disabled={removingIds.includes(image.id)}
			onremove={canEdit && onremove ? () => onremove?.(image.id) : undefined}
		>
			{#snippet actions(closePreview)}
				{#if canEdit && onedit}
					<Button
						type="button"
						disabled={!editableIds.includes(image.id)}
						onclick={() => {
							closePreview()
							onedit?.(image.id)
						}}
					>
						{copy.editImage}
					</Button>
				{/if}
			{/snippet}
		</AvatarImageTile>
		{#if canEdit && failedIds.includes(image.id)}
			<p role="status">{copy.imagesRemoveFailed}</p>
		{/if}
	</div>
{/each}

<style>
	.item {
		width: var(--dui-avatar-size, 8rem);
		max-width: 100%;
		min-width: 0;
	}
</style>
