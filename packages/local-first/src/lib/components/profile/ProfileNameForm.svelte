<script lang="ts">
	import { Button, Heading, Text, InputText } from 'delightful-ui'
	import type { ProfileView } from '../../contracts/profile.js'
	import FormFeedback from '../forms/FormFeedback.svelte'
	import FormContent from '../forms/FormContent.svelte'
	const instanceId = $props.id()
	const nameId = `${instanceId}-display-name`
	let {
		labels,
		profileId,
		displayName,
		view,
		onsubmit,
		onreset,
		oninput,
		onRetryReadiness
	}: {
		labels: { profile: string; description: string; displayName: string; save: string; retry: string }
		profileId: string
		displayName: string | null | undefined
		view: ProfileView
		onsubmit: (event: SubmitEvent) => void
		onreset: (event: Event) => void
		oninput: (event: Event) => void
		onRetryReadiness: () => void
	} = $props()
</script>

<Heading level="h2">{labels.profile}</Heading>
<Text>{labels.description}</Text>
<FormFeedback {view} section="readiness" retryLabel={labels.retry} {onRetryReadiness} />
{#key profileId}
	<FormContent {view} {onsubmit} {onreset} {oninput}>
		{#snippet fields(view)}
			<InputText
				label={labels.displayName}
				id={nameId}
				name="displayName"
				value={displayName ?? ''}
				disabled={!view.fieldsEditable}
				autocomplete="nickname"
			/>
		{/snippet}
		{#snippet controls(view)}
			<Button type="submit" disabled={!view.canSubmit}>{labels.save}</Button>
		{/snippet}
		{#snippet feedback(view)}
			<FormFeedback {view} section="result" retryLabel={labels.retry} />
		{/snippet}
	</FormContent>
{/key}
