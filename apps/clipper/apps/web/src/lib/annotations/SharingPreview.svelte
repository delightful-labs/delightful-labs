<script lang="ts">
	import { untrack } from 'svelte'
	import { Button, Dialog, StatusMessage, Textarea } from 'delightful-ui'
	import type { LibraryClient } from '../runtime/worker/client.js'
	import type { prepareLibraryView } from '../localization/library.js'
	let {
		client,
		documentId,
		id,
		view,
		enabled
	}: {
		client: LibraryClient
		documentId: string
		id: string
		view: ReturnType<typeof prepareLibraryView>['annotations']['preview']
		enabled: boolean
	} = $props()
	// The parent keys this native dialog by client and request. Capture its original
	// binding eagerly: queued close events must never read a newer render's scope.
	const labels = $derived(view.labels)
	const binding = untrack(() => ({
		client,
		documentId,
		requestId: view.requestId,
		source: view.source
	}))
	function close() {
		binding.client.send({
			type: 'ANNOTATION',
			command: {
				type: 'CLOSE_PREVIEW',
				documentId: binding.documentId,
				requestId: binding.requestId
			}
		})
	}
	function publish() {
		binding.client.send({
			type: 'ANNOTATION',
			command: {
				type: 'PUBLISH_NOTE',
				documentId: binding.documentId,
				requestId: binding.requestId
			}
		})
	}
	function unpublish() {
		binding.client.send({
			type: 'ANNOTATION',
			command: {
				type: 'UNPUBLISH_NOTE',
				documentId: binding.documentId,
				requestId: binding.requestId
			}
		})
	}
	function retry() {
		if (binding.source)
			binding.client.send({
				type: 'ANNOTATION',
				command:
					'noteId' in binding.source
						? { type: 'PREVIEW_NOTE', documentId: binding.documentId, id: binding.source.noteId }
						: {
								type: 'PREVIEW_HIGHLIGHT',
								documentId: binding.documentId,
								id: binding.source.highlightId
							}
			})
	}
</script>

<Dialog
	{id}
	heading={labels.heading}
	open={view.open}
	closedby="any"
	onclose={(event) => {
		if (!event.currentTarget.open) close()
	}}
>
	<div class="preview-content" aria-busy={view.pending}>
		{#if view.quote}<blockquote>{view.quote}</blockquote>{/if}
		{#if view.message}<StatusMessage {...view.message} />{/if}
		{#if view.value}
			<dl>
				<dt>{labels.account}</dt>
				<dd><code>{view.value.publishingDid}</code></dd>
				{#if 'record' in view.value}<dt>{labels.url}</dt>
					<dd>
						<a href={view.value.record.target.source} target="_blank" rel="noreferrer"
							>{view.value.record.target.source}</a
						>
					</dd>{/if}
			</dl>
			{#if 'record' in view.value && view.value.record.motivation === 'commenting'}<Textarea
					readonly
					label={labels.note}
					defaultValue={view.value.record.body.value}
				/>{:else if view.noteText !== undefined}<Textarea
					readonly
					label={labels.note}
					defaultValue={view.noteText}
				/>{/if}
		{/if}
		{#if view.publication}<output><code>{view.publication.uri}</code></output>{/if}
		<div class="preview-actions">
			{#if view.canUnpublish}<Button disabled={!enabled} onclick={unpublish}
					>{labels.unpublish}</Button
				>{/if}
			{#if view.canPublish}<Button disabled={!enabled} onclick={publish}>{labels.publish}</Button
				>{/if}
			{#if view.authorize && view.value}<Button
					disabled={!enabled}
					onclick={() =>
						view.value && binding.client.authorizePublication(view.value.publishingDid)}
					>{labels.signIn}</Button
				>{/if}
			<Button onclick={close}>{labels.close}</Button>
			{#if view.retry && binding.source}<Button disabled={!enabled} onclick={retry}
					>{labels.retry}</Button
				>{/if}
		</div>
	</div>
</Dialog>

<style>
	.preview-content {
		display: grid;
		gap: var(--dui-space-sm);
		overflow-wrap: anywhere;
	}
	.preview-actions {
		display: flex;
		flex-wrap: wrap;
		gap: var(--dui-space-sm);
	}
</style>
