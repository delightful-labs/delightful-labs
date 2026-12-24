<script lang="ts">
	import type { Snippet } from 'svelte'
	import { createAttachmentKey } from 'svelte/attachments'
	import Button from './Button.svelte'
	import InputText from './Inputs/InputText.svelte'
	import Dialog from './Dialog.svelte'
	import Table from './Table.svelte'
	import RadioGroup from './Inputs/RadioGroup.svelte'
	import RadioItem from './Inputs/RadioItem.svelte'

	type Row = {
		id: string
		name: string
		archived: boolean
		deletable?: boolean
		readonly?: boolean
		allowDelete?: boolean
	}
	let {
		rows,
		normalizeTag = (value: string) => value.toLowerCase(),
		labels,
		disabled = false,
		readonly = false,
		allowDelete = true,
		onchange,
		details,
		headers,
		actionContent,
		rowName,
		editPresentation = 'inline',
		onedit,
		feedback,
		scope
	}: {
		editPresentation?: 'inline' | 'dialog'
		onedit?: ((id: string) => void) | undefined
		feedback?: Snippet
		scope?: unknown
		rows: readonly Row[]
		normalizeTag?: (value: string) => string
		labels: {
			name: string
			search: string
			filter: string
			actions: string
			active: string
			archived: string
			all: string
			edit: (name: string) => string
			archive: (name: string) => string
			restore: (name: string) => string
			delete: (name: string) => string
			save: string
			cancel: string
		}
		disabled?: boolean
		readonly?: boolean
		allowDelete?: boolean
		onchange: (change: {
			id: string
			action: 'rename' | 'archive' | 'restore' | 'delete'
			name?: string
		}) => void
		details?: Snippet<[string]>
		rowName?: Snippet<[id: string, name: string]>
		headers?: Snippet
		actionContent?: Snippet<
			[
				action: 'edit' | 'save' | 'cancel' | 'archive' | 'restore' | 'delete',
				label: string
			]
		>
	} = $props()
	let search = $state('')
	let filter = $state('active')
	let editing = $state<string>()
	let name = $state('')
	let editOpen = $state(false)
	const editingRow = $derived(rows.find((row) => row.id === editing))
	let deletingId = $state<string>()
	const deleting = $derived(rows.find((row) => row.id === deletingId))
	let confirmationOpen = $state(false)
	function canDelete(row: Row) {
		return (
			allowDelete &&
			!disabled &&
			!readonly &&
			!row.readonly &&
			row.deletable !== false
		)
	}
	const visible = $derived(
		rows.filter(
			(row) =>
				(filter === 'all' || row.archived === (filter === 'archived')) &&
				normalizeTag(row.name).includes(normalizeTag(search))
		)
	)
	let searchInput = $state<HTMLInputElement>()
	let removalFocus = $state<string>()
	const searchAttachment = {
		[createAttachmentKey()]: (element: Element) => {
			if (element instanceof HTMLInputElement) searchInput = element
			return () => {
				searchInput = undefined
			}
		}
	}
	$effect(() => {
		if (
			!removalFocus ||
			confirmationOpen ||
			deleting ||
			visible.some((row) => row.id === removalFocus)
		)
			return
		removalFocus = undefined
		queueMicrotask(() => {
			if (searchInput?.isConnected && document.activeElement === document.body)
				searchInput.focus()
		})
	})
	$effect(() => {
		void scope
		editing = undefined
		editOpen = false
	})
	$effect(() => {
		if (editOpen && (!editingRow || readonly || editingRow.readonly))
			editOpen = false
	})
	function restoreSearchFocus() {
		queueMicrotask(() => {
			if (searchInput?.isConnected && document.activeElement === document.body)
				searchInput.focus()
		})
	}
</script>

{#snippet renderAction(
	action: 'edit' | 'save' | 'cancel' | 'archive' | 'restore' | 'delete',
	label: string
)}
	{#if actionContent}
		{@render actionContent(action, label)}
	{:else}
		{label}
	{/if}
{/snippet}

{#snippet renameForm(row: Row, modal: boolean)}
	<form
		onsubmit={(event) => {
			event.preventDefault()
			onchange({ id: row.id, action: 'rename', name })
		}}
	>
		<InputText label={labels.name} required bind:value={name} {disabled} />
		<Button type="submit" {disabled}
			>{#if modal}{labels.save}{:else}{@render renderAction(
					'save',
					labels.save
				)}{/if}</Button
		>
		<Button
			type="button"
			onclick={() => {
				if (modal) editOpen = false
				else editing = undefined
			}}
			>{#if modal}{labels.cancel}{:else}{@render renderAction(
					'cancel',
					labels.cancel
				)}{/if}</Button
		>
		{#if modal}{@render feedback?.()}{/if}
	</form>
{/snippet}

{#if !editOpen}{@render feedback?.()}{/if}
<InputText
	{...searchAttachment}
	label={labels.search}
	type="search"
	bind:value={search}
/>
{#if rows.length}
	<RadioGroup label={labels.filter} bind:value={filter}>
		<RadioItem value="active">{labels.active}</RadioItem>
		<RadioItem value="archived">{labels.archived}</RadioItem>
		<RadioItem value="all">{labels.all}</RadioItem>
	</RadioGroup>
	<Table caption={labels.name}>
		<thead
			><tr
				><th scope="col">{labels.name}</th
				>{#if headers}{@render headers()}{/if}<th scope="col"
					>{labels.actions}</th
				></tr
			></thead
		>
		<tbody>
			{#each visible as row (row.id)}
				<tr>
					<th scope="row"
						>{#if rowName}{@render rowName(
								row.id,
								row.name
							)}{:else}{row.name}{/if}</th
					>
					{#if details}{@render details(row.id)}{/if}
					<td>
						{#if !readonly && !row.readonly}
							{#if editing === row.id && editPresentation === 'inline'}
								{@render renameForm(row, false)}
							{:else}
								<Button
									type="button"
									{disabled}
									onclick={() => {
										editing = row.id
										name = row.name
										if (editPresentation === 'dialog') editOpen = true
										onedit?.(row.id)
									}}
									>{@render renderAction('edit', labels.edit(row.name))}</Button
								>
							{/if}
							<Button
								type="button"
								{disabled}
								onclick={() => {
									removalFocus = row.id
									onchange({
										id: row.id,
										action: row.archived ? 'restore' : 'archive'
									})
								}}
							>
								{@render renderAction(
									row.archived ? 'restore' : 'archive',
									row.archived
										? labels.restore(row.name)
										: labels.archive(row.name)
								)}
							</Button>
							{#if allowDelete}
								<Button
									type="button"
									disabled={!canDelete(row)}
									onclick={() => {
										deletingId = row.id
										confirmationOpen = true
									}}
									>{@render renderAction(
										'delete',
										labels.delete(row.name)
									)}</Button
								>
							{/if}
						{/if}
					</td>
				</tr>
			{/each}
		</tbody>
	</Table>
{/if}
{#if editPresentation === 'dialog'}
	<Dialog
		heading={editingRow ? labels.edit(editingRow.name) : labels.name}
		bind:open={editOpen}
		closedby="any"
		onclose={(event) => {
			if (!event.currentTarget.open) {
				editing = undefined
				restoreSearchFocus()
			}
		}}
	>
		{#if editingRow}{@render renameForm(editingRow, true)}{/if}
	</Dialog>
{/if}
<Dialog
	heading={deleting ? labels.delete(deleting.name) : labels.name}
	bind:open={confirmationOpen}
	onclose={(event) => {
		// Native return-focus completes before close. Ignore an old close event
		// if the user has already opened another confirmation.
		if (!event.currentTarget.open) deletingId = undefined
	}}
>
	{#if deleting}
		<Button
			type="button"
			disabled={!canDelete(deleting)}
			onclick={() => {
				if (deleting && canDelete(deleting)) {
					removalFocus = deleting.id
					onchange({ id: deleting.id, action: 'delete' })
				}
				confirmationOpen = false
			}}>{labels.delete(deleting.name)}</Button
		>
	{/if}
	<Button type="button" onclick={() => (confirmationOpen = false)}
		>{labels.cancel}</Button
	>
</Dialog>
