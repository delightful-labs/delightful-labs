import { constants } from 'node:fs'
import { open, realpath, stat, mkdir, link, unlink } from 'node:fs/promises'
import { dirname, resolve, relative, isAbsolute } from 'node:path'
import { fileURLToPath } from 'node:url'

export const repositoryRoot = fileURLToPath(new URL('../../../../../', import.meta.url))
export function inside(parent: string, path: string) {
	const child = relative(parent, path)
	return child === '' || (!child.startsWith('..') && !isAbsolute(child))
}
export async function privateRead(
	path: string,
	maximum: number,
	root?: string
): Promise<Uint8Array> {
	const actual = await realpath(path)
	if (root && !inside(root, actual)) throw new Error('outsideBundle')
	const handle = await open(path, constants.O_RDONLY | constants.O_NOFOLLOW)
	try {
		const info = await handle.stat()
		if (
			!info.isFile() ||
			info.uid !== process.getuid?.() ||
			info.mode & 0o077 ||
			info.size < 1 ||
			info.size > maximum
		)
			throw new Error('invalidPrivateFile')
		const bytes = new Uint8Array(info.size + 1)
		let offset = 0
		while (offset < bytes.length) {
			const read = await handle.read(bytes, offset, bytes.length - offset, null)
			if (!read.bytesRead) break
			offset += read.bytesRead
		}
		if (offset !== info.size) {
			bytes.fill(0)
			throw new Error('changedFile')
		}
		const result = bytes.slice(0, offset)
		bytes.fill(0)
		return result
	} finally {
		await handle.close()
	}
}
export async function privateRoot(path: string) {
	const root = await realpath(path),
		info = await stat(root)
	if (!info.isDirectory() || info.uid !== process.getuid?.() || info.mode & 0o077)
		throw new Error('invalidPrivateDirectory')
	return root
}
export async function outputPath(path: string, input: string) {
	const parent = await realpath(dirname(resolve(path))),
		result = resolve(parent, resolve(path).split('/').at(-1) ?? '')
	if (inside(repositoryRoot, result) || inside(input, result) || inside(result, input))
		throw new Error('invalidOutput')
	const info = await stat(parent)
	if (!info.isDirectory() || info.uid !== process.getuid?.() || info.mode & 0o022)
		throw new Error('invalidOutputParent')
	return result
}
/** Publish only a complete closed file; a concurrent existing target is never replaced. */
export async function writePrivateFile(path: string, bytes: Uint8Array) {
	const temporary = path + '.part',
		handle = await open(temporary, 'wx', 0o600)
	try {
		await handle.writeFile(bytes)
		await handle.sync()
	} catch (error) {
		await handle.close()
		await unlink(temporary)
		throw error
	}
	await handle.close()
	try {
		await link(temporary, path)
	} finally {
		await unlink(temporary)
	}
}
export async function createExtractionRoot(path: string) {
	await mkdir(path, { mode: 0o700 })
}
export async function writeExtracted(root: string, path: string, bytes: Uint8Array) {
	const target = resolve(root, path)
	if (!inside(root, target) || target === root) throw new Error('invalidMemberPath')
	await mkdir(dirname(target), { recursive: true, mode: 0o700 })
	await writePrivateFile(target, bytes)
}
export async function sha256(bytes: Uint8Array) {
	return [...new Uint8Array(await crypto.subtle.digest('SHA-256', new Uint8Array(bytes)))]
		.map((byte) => byte.toString(16).padStart(2, '0'))
		.join('')
}
