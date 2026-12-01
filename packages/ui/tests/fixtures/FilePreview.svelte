<script lang="ts">
	import { onMount } from 'svelte'
	import AvatarImageTile from '../../src/lib/Components/Inputs/AvatarImageTile.svelte'
	const bytes = () =>
		Uint8Array.from(
			atob(
				'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+aD1sAAAAASUVORK5CYII='
			),
			(character) => character.charCodeAt(0)
		)
	let preview = $state<string>(),
		file = $state<File>(),
		mounted = $state(true)
	onMount(() => {
		const url = URL.createObjectURL(new Blob([bytes()], { type: 'image/png' }))
		preview = url
		return () => URL.revokeObjectURL(url)
	})
</script>

{#if mounted}
	<AvatarImageTile {file} {preview} name="image.png" removeLabel="Remove" />
{/if}
<button
	type="button"
	onclick={() =>
		(file = new File([bytes()], 'parent.png', { type: 'image/png' }))}
	>Set image</button
>
<button type="button" onclick={() => (file = undefined)}>Clear image</button>
<button type="button" onclick={() => (mounted = !mounted)}
	>Toggle component</button
>
