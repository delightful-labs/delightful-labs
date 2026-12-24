<script lang="ts">
	import { m } from '#lib/paraglide/messages.js'
	import type { Tag } from '#lib/queries.js'
	import { tick } from 'svelte'
	import { TagInput } from 'delightful-ui'
	import { tagComparisonKey, newTag, type NewTag } from 'delightful-tags'
	import { createTransactionTagFeedback } from '#lib/integrations/tag-input.js'
	let {
		organizationId,
		suggestions,
		initialTags = [],
		initialOptions = [],
		disabled = false
	}: {
		organizationId: Tag['organizationId']
		suggestions: readonly Pick<Tag, 'id' | 'name'>[]
		initialTags?: readonly string[]
		initialOptions?: readonly Pick<Tag, 'id' | 'name'>[]
		disabled?: boolean
	} = $props()
	let creations = $state<NewTag[]>([])
	let editedTags = $state<string[]>()
	const selectedTags = $derived(editedTags ?? initialTags)
	let inputHost: HTMLDivElement | undefined = $state()
	$effect(() => {
		if (editedTags === undefined) return
		let active = true
		// Only a user edit changes the form. Fresh worker DTOs also replace
		// initialTags, which must not clear save or validation feedback.
		void tick().then(() => {
			if (active) inputHost?.dispatchEvent(new Event('input', { bubbles: true }))
		})
		return () => {
			active = false
		}
	})
</script>

{#key organizationId}
	<div bind:this={inputHost}>
		<input
			type="hidden"
			name="newTags"
			value={JSON.stringify(creations.filter((tag) => selectedTags.includes(tag.id)))}
		/>
		<TagInput
			label={m['nouns.tag']({ count: 2 })}
			addLabel={m['actions.add_subject']({ subject: m['nouns.tag']({ count: 1 }) })}
			selectedTagsLabel={m['labels.selected_subjects']({ subjects: m['nouns.tag']({ count: 2 }) })}
			removeLabel={(name) => m['actions.remove_name']({ name })}
			normalizeTag={tagComparisonKey}
			feedback={createTransactionTagFeedback()}
			defaultValue={[...initialTags]}
			onreset={() => {
				creations = []
				editedTags = undefined
			}}
			name="tags"
			selectedOptions={initialOptions.map((tag) => ({ value: tag.id, label: tag.name }))}
			options={[...suggestions, ...creations].map((tag) => ({
				value: tag.id,
				label: tag.name
			}))}
			oncreate={(name) => {
				const tag = newTag(name)
				if (!tag) return
				creations = [...creations, tag]
				return { value: tag.id, label: tag.name }
			}}
			bind:value={() => [...selectedTags], (value) => (editedTags = value)}
			{disabled}
		/>
	</div>
{/key}
