import { afterEach, beforeEach, expect, it, vi } from 'vitest'
import {
	initialOverviewFilters,
	loadOverviewFilters,
	saveOverviewFilterChange
} from './overview-filters.js'
import { dateOnlyRange } from '../domain/date-only.js'
import { financeWorkerCommand } from '../contracts/worker-application.js'

const accepted = {
	start: '2026-10-30',
	end: '2026-11-05',
	categoryId: '',
	currency: 'USD',
	query: ''
}
let storage: Map<string, string>
const write = vi.fn((key: string, value: string) => storage.set(key, value))
beforeEach(() => {
	storage = new Map()
	write.mockClear()
	vi.stubGlobal('sessionStorage', {
		getItem: (key: string) => storage.get(key) ?? null,
		setItem: write,
		removeItem: (key: string) => storage.delete(key)
	})
})
afterEach(() => {
	vi.unstubAllGlobals()
	vi.unstubAllEnvs()
})

it('initializes stored fields without persisting or restoring a search query', () => {
	storage.set('a', JSON.stringify({ ...accepted, categoryId: 'food', query: 'obsolete' }))
	expect(initialOverviewFilters(loadOverviewFilters('a'))).toEqual({
		...accepted,
		categoryId: 'food'
	})
	expect(write).not.toHaveBeenCalled()
})

it.each([null, '{broken', '{}', '{"start":1}'])(
	'uses inclusive defaults for absent/invalid storage %s without writing',
	(value) => {
		if (value !== null) storage.set('a', value)
		expect(initialOverviewFilters(loadOverviewFilters('a'), new Date(2026, 10, 5, 12))).toEqual({
			start: '2026-10-07',
			end: '2026-11-05',
			categoryId: '',
			currency: 'USD',
			query: ''
		})
		expect(write).not.toHaveBeenCalled()
	}
)

it('merges rapid preference patches and clears categories without persisting search or another workspace', () => {
	saveOverviewFilterChange('a', { start: '2000-01-01', categoryId: 'food' }, accepted)
	saveOverviewFilterChange('a', { end: '2000-01-02', currency: 'TZS' }, accepted)
	saveOverviewFilterChange('a', { categoryId: '' }, accepted)
	const stored = storage.get('a')
	saveOverviewFilterChange('a', { query: 'temporary' }, accepted)
	expect(storage.get('a')).toBe(stored)
	expect(loadOverviewFilters('a')).toEqual({
		start: '2000-01-01',
		end: '2000-01-02',
		categoryId: null,
		currency: 'TZS'
	})
	expect(loadOverviewFilters('b')).toBeNull()
	expect(write).toHaveBeenCalledTimes(3)
})

it.each([
	{ days: 2, start: '2024-02-29', end: '2024-03-01' },
	{ days: 7, start: '2025-12-27', end: '2026-01-02' },
	{ days: 7, start: '2026-03-03', end: '2026-03-09' },
	{ days: 7, start: '2026-10-27', end: '2026-11-02' }
])(
	'uses local calendar days across month/year/leap/DST boundaries: $end',
	({ days, start, end }) => {
		vi.stubEnv('TZ', 'America/New_York')
		expect(dateOnlyRange(days, new Date(`${end}T00:30:00`))).toEqual({ start, end })
	}
)

it('normalizes omitted patch fields before worker consumption', () => {
	const command = financeWorkerCommand.parse({
		type: 'SET_OVERVIEW_FILTERS',
		filters: { query: 'meal', start: undefined },
		sessionRevision: 1,
		selection: { workspaceId: '20000000-0000-4000-8000-000000000001', revision: 1 }
	})
	if (command.type !== 'SET_OVERVIEW_FILTERS') throw new Error('Unexpected command')
	expect(command.filters).toStrictEqual({ query: 'meal' })
})
