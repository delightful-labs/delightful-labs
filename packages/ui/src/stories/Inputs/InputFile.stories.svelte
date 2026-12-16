<script module lang="ts">
	import { defineMeta } from '@storybook/addon-svelte-csf'
	import { InputFile } from '#lib'

	const { Story } = defineMeta({
		title: 'Inputs/File',
		component: InputFile,
		tags: ['autodocs'],
		args: { label: 'File', name: 'file' }
	})
</script>

<script lang="ts">
	let value = $state<File | null>(null)
	let disabled = $state(false)
	let result = $state('No submission yet.')
</script>

<Story name="Default" />
<Story name="Disabled" args={{ disabled: true }} />
<Story name="Bound form">
	{#snippet template(args)}
		<form
			onsubmit={(event) => {
				event.preventDefault()
				const file = new FormData(event.currentTarget).get('file')
				result =
					file instanceof File
						? `${file.name}: ${file.size} bytes`
						: 'No file field'
			}}
		>
			<InputFile {...args} bind:value {disabled} required />
			<p role="status">{value?.name ?? 'No file'}</p>
			<button type="submit">Submit</button>
			<button type="reset">Reset</button>
			<button type="button" onclick={() => (value = null)}>Clear file</button>
			<button
				type="button"
				onclick={() => (value = new File(['parent'], 'parent.epub'))}
			>
				Set file
			</button>
			<button type="button" onclick={() => (disabled = !disabled)}
				>Toggle disabled</button
			>
			<pre aria-live="polite">{result}</pre>
		</form>
	{/snippet}
</Story>
