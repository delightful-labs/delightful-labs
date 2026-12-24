import { resolve } from 'node:path'
import { pathToFileURL } from 'node:url'

const [modulePath, ...keys] = process.argv.slice(2)
if (!modulePath || keys.length === 0)
	throw new Error('Expected a generated message module and required keys.')

// Paraglide can report success after a plugin download fails and emit an empty catalog.
const { m } = await import(pathToFileURL(resolve(modulePath)).href)
const missing = keys.filter((key) => typeof m?.[key] !== 'function')
if (missing.length) {
	throw new Error(
		`Missing generated messages: ${missing.join(', ')}. Check the translation compiler's plugin downloads before rebuilding.`
	)
}
