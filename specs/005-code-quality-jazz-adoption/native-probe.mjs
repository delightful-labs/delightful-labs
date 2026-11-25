// Research harness, not an application or migration test. Run with Node 24.22.2:
// node native-probe.mjs /absolute/path/to/installed/jazz-tools/package.json
// Uses only the installed SDK, generated scratch bindings, and memory stores.
import { mkdtemp, readFile, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { createRequire } from 'node:module'
import { pathToFileURL } from 'node:url'
import { spawnSync } from 'node:child_process'

const manifest = process.argv[2]
if (!manifest) throw new Error('Pass the installed jazz-tools/package.json path')
const requireSdk = createRequire(manifest)
const entry = requireSdk.resolve('jazz-tools')
const backend = requireSdk.resolve('jazz-tools/backend')
const sdk = JSON.parse(await readFile(manifest, 'utf8'))
if (sdk.version !== '2.0.0-beta.1') throw new Error('This probe qualifies beta.1 only')
const cli = new URL(sdk.bin['jazz-tools'], pathToFileURL(manifest)).pathname
const directory = await mkdtemp(join(tmpdir(), 'delightful-schema-investigation-'))
const source = `import { schema as s } from ${JSON.stringify(pathToFileURL(entry).href)}
const columns = () => ({scope:s.uuid(),bookedOn:s.string(),parents:s.array(s.uuid()),observations:s.array(s.string()).merge('g-set'),favorite:s.boolean()})
export const schema = s.defineSchema({
 plain:s.table(columns()),
 indexed:s.table(columns()).indexOnly(['scope']).compositeIndex(['scope','bookedOn']),
 samples:s.table({progress:s.array(s.float()).merge('g-set'),resume:s.array(s.json({type:'object',properties:{offset:{type:'integer'},at:{type:'string'}},required:['offset','at'],additionalProperties:false})).merge('g-set')})
})
const policy = {read:true,insert:true,update:true,delete:true}
export const permissions = schema.definePermissions({plain:policy,indexed:policy,samples:policy})
`
await writeFile(join(directory, 'schema.ts'), source)
const generated = spawnSync(process.execPath, [cli, 'generate', '--schema-dir', directory], {
 cwd: directory, encoding: 'utf8'
})
if (generated.status !== 0) throw new Error(generated.stderr || generated.stdout)
// Resolve the generated public import without installing or linking node_modules.
// No schema content or production generated artifact is changed.
const bindings = await readFile(join(directory, 'jazz.generated.ts'), 'utf8')
await writeFile(join(directory, 'probe-bindings.ts'), bindings.replace(
 'from "jazz-tools"', `from ${JSON.stringify(pathToFileURL(entry).href)}`
))
const { createJazz, memory } = await import(pathToFileURL(backend).href)
const { app } = await import(pathToFileURL(join(directory, 'probe-bindings.ts')).href)
const permissions = JSON.parse(await readFile(join(directory, 'jazz.permissions.json'), 'utf8'))
const previousDirectory = process.cwd()
process.chdir(directory) // SDK checks bindings against this directory's app file.
const jazz = createJazz({ app, permissions, store: memory() })
const result = { sdk: sdk.version, node: process.version, scratchDirectory: directory,
 rowsPerTable: 5000, scopes: 100, warmQueries: 60 }
try {
 await jazz.ready()
 const db = jazz.db
 const scopes = Array.from({ length: 100 }, () => crypto.randomUUID())
 for (const [name, table] of [['plain', app.plain], ['indexed', app.indexed]]) {
  const started = performance.now()
  const tx = db.beginTransaction()
  for (let i = 0; i < 5000; i++) tx.insert(table, {
   scope: scopes[i % 100], bookedOn: `2026-11-${String(1 + i % 28).padStart(2, '0')}`,
   parents: [], observations: [], favorite: false
  })
  await tx.commit().wait({ tier: 'local' })
  const seedMs = performance.now() - started
  const query = table.where({ scope: scopes[0] }).orderBy('bookedOn', 'desc').limit(20)
  const firstStarted = performance.now()
  const first = await db.all(query)
  const firstMs = performance.now() - firstStarted
  const times = []
  for (let i = 0; i < 60; i++) {
   const started = performance.now()
   const rows = await db.all(query)
   if (rows.length !== 20) throw new Error('Unexpected query cardinality')
   times.push(performance.now() - started)
  }
  times.sort((a, b) => a - b)
  result[name] = { seedMs, firstMs, warmP50Ms: times[30], warmP95Ms: times[57],
   rows: first.length, sorted: first.every((row, i) => i === 0 || first[i - 1].bookedOn >= row.bookedOn) }
 }
 const row = (await db.all(app.plain.limit(1)))[0]
 await db.update(app.plain, row.id, { parents: [scopes[1]], observations: ['a'] }).wait({ tier: 'local' })
 await db.update(app.plain, row.id, { observations: ['b'] }).wait({ tier: 'local' })
 await db.update(app.plain, row.id, { observations: [] }).wait({ tier: 'local' })
 const read = await db.one(app.plain.where({ id: row.id }))
 const id = crypto.randomUUID()
 await db.insert(app.samples, { progress: [0.2], resume: [{ offset: 20, at: '2026-11-24T12:00:00Z' }] }, { id }).wait({ tier: 'local' })
 await db.update(app.samples, id, { progress: [0.7], resume: [{ offset: 5, at: '2026-11-24T13:00:00Z' }] }).wait({ tier: 'local' })
 result.representation = { uuidArrayRoundTrip: read.parents[0] === scopes[1],
  growOnlyAfterClear: read.observations, typedArrays: await db.one(app.samples.where({ id })) }
 console.log(JSON.stringify(result, null, 2))
} finally {
 await jazz.close()
 process.chdir(previousDirectory)
}
