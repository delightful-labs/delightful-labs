import { mkdtemp } from 'node:fs/promises'
import { execFileSync } from 'node:child_process'
import { resolve } from 'node:path'
import { tmpdir } from 'node:os'
import { fileURLToPath } from 'node:url'

export async function migrationBundleFixture() {
	const root = await mkdtemp(resolve(tmpdir(), 'finance-migration-contract-')),
		bundle = resolve(root, 'bundle')
	execFileSync(
		'python3',
		[
			'-B',
			'-c',
			'import sys,test_convert; test_convert.write_synthetic_bundle(sys.argv[1])',
			bundle
		],
		{
			cwd: fileURLToPath(new URL('../../../../tools/finance-migration/', import.meta.url)),
			stdio: 'pipe'
		}
	)
	return { root, bundle, file: resolve(root, 'import.dlfbackup') }
}
