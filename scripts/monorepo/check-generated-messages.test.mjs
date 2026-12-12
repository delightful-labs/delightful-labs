import assert from 'node:assert/strict'
import { spawnSync } from 'node:child_process'
import { mkdtempSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import test from 'node:test'
import { fileURLToPath } from 'node:url'

const script = fileURLToPath(new URL('./check-generated-messages.mjs', import.meta.url))

function check(source) {
	const directory = mkdtempSync(join(tmpdir(), 'delightful-generated-messages-'))
	try {
		writeFileSync(join(directory, 'messages.mjs'), source)
		return spawnSync(process.execPath, [script, './messages.mjs', 'actions.share_subject'], {
			cwd: directory,
			encoding: 'utf8'
		})
	} finally {
		rmSync(directory, { recursive: true, force: true })
	}
}

test('accepts the compiled message namespace through the caller-relative module path', () => {
	const result = check("export const m = { 'actions.share_subject': () => 'Share' }\n")
	assert.equal(result.status, 0, result.stderr)
})

test('rejects the empty generated namespace left after a compiler plugin download failure', () => {
	const result = check('export const m = {}\n')
	assert.equal(result.status, 1)
	assert.match(result.stderr, /Missing generated messages: actions.share_subject/)
})
