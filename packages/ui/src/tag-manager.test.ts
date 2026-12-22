import { createRawSnippet } from 'svelte'
import { render } from 'svelte/server'
import { expect, it } from 'vitest'
import TagManager from './lib/Components/TagManager.svelte'

const labels = {
	name: 'Tags',
	search: 'Search tags',
	filter: 'Archive status',
	actions: 'Actions',
	active: 'Active',
	archived: 'Archived',
	all: 'All',
	edit: (name: string) => `Edit ${name}`,
	archive: (name: string) => `Archive ${name}`,
	restore: (name: string) => `Restore ${name}`,
	delete: (name: string) => `Delete ${name}`,
	save: 'Save',
	cancel: 'Cancel'
}
const rows = [{ id: 'work', name: 'Work', archived: false }]

it('retains plain row names and visible action labels by default', () => {
	const html = render(TagManager, {
		props: { rows, labels, onchange: () => {} }
	}).body
	expect(html.replace(/<!--[\s\S]*?-->/g, '')).toMatch(
		/<th scope="row">Work<\/th>/
	)
	expect(html).toContain('Edit Work')
	expect(html).toContain('Archive Work')
	expect(html).toContain('Delete Work')
})

it('allows linked row headings and custom action contents without replacing native buttons or disabled states', () => {
	const rowName = createRawSnippet<[string, string]>((id, name) => ({
		render: () => `<a href="/transactions?tag=${id()}">${name()}</a>`
	}))
	const actionContent = createRawSnippet<
		['edit' | 'save' | 'cancel' | 'archive' | 'restore' | 'delete', string]
	>((action, label) => ({
		render: () => `<span data-action="${action()}">${label()}</span>`
	}))
	const html = render(TagManager, {
		props: {
			rows,
			labels,
			disabled: true,
			rowName,
			actionContent,
			onchange: () => {}
		}
	}).body
	expect(html).toContain('href="/transactions?tag=work"')
	expect(html).toMatch(
		/<button[^>]*disabled[^>]*>[\s\S]*?data-action="edit">Edit Work/
	)
	expect(html).toContain('data-action="archive">Archive Work')
})

it('keeps protected row headings linked without offering mutation actions', () => {
	const rowName = createRawSnippet(() => ({
		render: () => '<a href="/transactions?tag=work">Work</a>'
	}))
	const html = render(TagManager, {
		props: { rows, labels, readonly: true, rowName, onchange: () => {} }
	}).body
	expect(html).toContain('href="/transactions?tag=work"')
	expect(html).not.toContain('Edit Work')
	expect(html).not.toContain('Archive Work')
})
