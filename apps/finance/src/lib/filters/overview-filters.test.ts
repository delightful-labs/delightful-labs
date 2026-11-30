import { afterEach, expect, it, vi } from 'vitest'
import {
	initialOverviewFilters,
	loadOverviewFilters,
	saveOverviewFilterChange
} from './overview-filters.js'
const values = new Map<string, string>()
const storage = {
	getItem: vi.fn((key: string) => values.get(key) ?? null),
	setItem: vi.fn((key: string, value: string) => {
		values.set(key, value)
	}),
	removeItem: vi.fn((key: string) => {
		values.delete(key)
	})
}
afterEach(() => {
	values.clear()
	vi.clearAllMocks()
	vi.unstubAllGlobals()
})
it('initializes stored bounds without writing defaults and leaves search transient', () => {
	vi.stubGlobal('sessionStorage', storage)
	const defaults = initialOverviewFilters(null, new Date(2026, 0, 2, 12))
	expect(defaults).toEqual({
		start: '2025-12-04',
		end: '2026-01-02',
		categoryId: '',
		currency: 'USD',
		query: ''
	})
	expect(storage.setItem).not.toHaveBeenCalled()
	const stored = { start: '2020-01-01', end: '2020-01-02', categoryId: 'category', currency: 'TZS' }
	expect(initialOverviewFilters(stored)).toEqual({ ...stored, query: '' })
	saveOverviewFilterChange('A', { query: 'rent' }, defaults)
	expect(storage.setItem).not.toHaveBeenCalled()
})
it('merges explicit independent edits against latest stored intent before a Worker round trip', () => {
	vi.stubGlobal('sessionStorage', storage)
	const accepted = initialOverviewFilters(null, new Date(2026, 10, 26, 12))
	saveOverviewFilterChange('A', { start: '2026-01-01', categoryId: 'food' }, accepted)
	saveOverviewFilterChange('A', { currency: 'TZS' }, accepted)
	expect(loadOverviewFilters('A')).toEqual({
		start: '2026-01-01',
		end: '2026-11-26',
		categoryId: 'food',
		currency: 'TZS'
	})
	saveOverviewFilterChange('B', { end: '2025-01-01' }, accepted)
	expect(loadOverviewFilters('A')?.currency).toBe('TZS')
	saveOverviewFilterChange('A', { categoryId: '' }, accepted)
	expect(loadOverviewFilters('A')?.categoryId).toBeNull()
})
it('ignores malformed saved shapes and removes unparseable JSON', () => {
	vi.stubGlobal('sessionStorage', storage)
	values.set('A', '{')
	expect(loadOverviewFilters('A')).toBeNull()
	expect(values.has('A')).toBe(false)
	values.set('A', JSON.stringify({ start: 1 }))
	expect(loadOverviewFilters('A')).toBeNull()
})
