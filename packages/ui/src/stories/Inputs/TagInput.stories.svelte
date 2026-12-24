<script module lang="ts">
	import { defineMeta } from '@storybook/addon-svelte-csf'
	import { newTag, tagComparisonKey } from 'delightful-tags'
	import { createTagInputFeedbackMachine } from '#lib/Components/Inputs/tag-input-feedback.js'
	import TagInput from '#lib/Components/Inputs/TagInput.svelte'
	import Button from '#lib/Components/Button.svelte'

	function feedback(invalid = 'Enter a tag') {
		return createTagInputFeedbackMachine({
			invalid: () => invalid,
			added: (tag: string) => `${tag} added`,
			removed: (tag: string) => `${tag} removed`,
			duplicate: (tag: string) => `${tag} is already added`
		})
	}

	const { Story } = defineMeta({
		title: 'Inputs/Tags',
		component: TagInput,
		tags: ['autodocs'],
		args: {
			name: 'tags',
			label: 'Tags',
			addLabel: 'Add tag',
			selectedTagsLabel: 'Selected tags',
			removeLabel: (tag: string) => `Remove ${tag}`,
			placeholder: 'Enter a tag'
		}
	})
</script>

<script lang="ts">
	const originalId = '00000000-0000-4000-8000-000000000001'
	let choices = $state([{ value: originalId, label: 'Work' }])
	let selectedIds = $state([originalId])
	let tags = $state<string[] | undefined>()
	let submitted = $state('No submission yet.')

	function submit(event: SubmitEvent) {
		event.preventDefault()
		if (!(event.currentTarget instanceof HTMLFormElement)) return
		submitted = JSON.stringify(new FormData(event.currentTarget).getAll('tags'))
	}
</script>

{#snippet template(
	args: Omit<import('svelte').ComponentProps<typeof TagInput>, 'feedback'>
)}
	<TagInput {...args} feedback={feedback()} />
{/snippet}

<Story {template} name="Default" />
<Story
	{template}
	name="Instructions"
	args={{
		instructions:
			'Press Enter to add a tag. Use Arrow keys to choose a suggestion.',
		suggestions: ['Work', 'Personal']
	}}
/>
<Story
	{template}
	name="Error"
	args={{ errorMessage: 'Add at least one tag before continuing.' }}
/>
<Story
	{template}
	name="Remove several tags"
	args={{ defaultValue: ['Work', 'Personal', 'Recipes'] }}
/>
<Story
	{template}
	name="Suggestions"
	args={{
		suggestions: [
			'Work',
			'Personal',
			'Recipes',
			'Reading',
			'Research',
			'Travel'
		],
		defaultValue: ['Work']
	}}
/>
<Story
	{template}
	name="Custom normalization"
	args={{
		// Example policy only; applications can supply their own Unicode implementation.
		normalizeTag: (tag: string) =>
			tag.normalize('NFC').toLowerCase().replaceAll('ß', 'ss'),
		defaultValue: ['Straße', 'Café'],
		suggestions: [
			'Straße',
			'STRASSE',
			'Café',
			'Cafe\u0301',
			'Fußball',
			'FUSSBALL',
			'Café Notes'
		]
	}}
/>
<Story
	{template}
	name="Disabled"
	args={{ disabled: true, defaultValue: ['Work'] }}
/>
<Story
	{template}
	name="Readonly"
	args={{ readonly: true, defaultValue: ['Personal'] }}
/>
<Story
	{template}
	name="Wrapping"
	args={{
		defaultValue: [
			'Work',
			'Personal',
			'A very long tag that wraps on narrow screens'
		]
	}}
/>

<Story name="Binding and form submission" args={{ defaultValue: ['Work'] }}>
	{#snippet template(args)}
		<form onsubmit={submit} onreset={() => (submitted = 'No submission yet.')}>
			<TagInput {...args} feedback={feedback()} bind:value={tags} />
			<div class="controls">
				<Button onclick={() => (tags = ['Personal'])}
					>Set tags from parent</Button
				>
				<Button type="submit">Submit</Button>
				<Button type="reset">Reset</Button>
			</div>
			<output aria-label="Current tags">{JSON.stringify(tags)}</output>
			<pre aria-live="polite">{submitted}</pre>
		</form>
	{/snippet}
</Story>

<Story name="Stable IDs">
	{#snippet template(args)}
		<form onsubmit={submit}>
			<TagInput
				{...args}
				feedback={feedback('Enter tag')}
				options={choices}
				bind:value={selectedIds}
				defaultValue={[originalId]}
				normalizeTag={tagComparisonKey}
				oncreate={(name) => {
					const tag = newTag(name)
					if (!tag) return
					const option = { value: tag.id, label: tag.name }
					choices = [...choices, option]
					return option
				}}
				onreset={() => {
					choices = choices.filter((option) => option.value === originalId)
				}}
			/>
			<Button
				type="button"
				onclick={() => {
					choices = choices.map((option) =>
						option.value === originalId
							? { ...option, label: 'Travel' }
							: option
					)
				}}>Rename Work</Button
			>
			<Button type="submit">Submit</Button><Button type="reset">Reset</Button>
			<output aria-label="Selected IDs">{JSON.stringify(selectedIds)}</output>
			<pre aria-live="polite">{submitted}</pre>
		</form>
	{/snippet}
</Story>

<style>
	form {
		display: grid;
		gap: var(--dui-space-sm, var(--dui-spacing-md, 1rem));
		max-inline-size: 32rem;
	}
	.controls {
		display: flex;
		flex-wrap: wrap;
		gap: var(--dui-space-sm, var(--dui-spacing-md, 1rem));
	}
</style>
