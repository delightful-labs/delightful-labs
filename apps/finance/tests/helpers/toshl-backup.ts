import { mkdtemp } from 'node:fs/promises'
import { execFileSync } from 'node:child_process'
import { resolve } from 'node:path'
import { tmpdir } from 'node:os'
import { fileURLToPath } from 'node:url'

export async function toshlBackupFixture() {
	const root = await mkdtemp(resolve(tmpdir(), 'finance-toshl-backup-')),
		file = resolve(root, 'import.dlfbackup')
	execFileSync(
		'python3',
		[
			'-B',
			'-c',
			'import sys,test_convert; test_convert.write_synthetic_backup(sys.argv[1])',
			file
		],
		{
			cwd: fileURLToPath(new URL('../../../../tools/finance-migration/', import.meta.url)),
			stdio: 'pipe'
		}
	)
	return { root, file }
}
