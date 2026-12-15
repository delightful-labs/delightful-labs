import { parseArgs } from 'node:util'
import { resolve } from 'node:path'
import { createActor, createAsyncLogic, setup, toPromise, types } from 'xstate'
import {
	prepareArchiveOpen,
	prepareArchiveSeal,
	type ArchiveEnvelopeRequest,
	type SealedArchive,
	type IntegrityCheckedArchive
} from 'delightful-local-first/backup/envelope'
import { createArchiveEnvelopeMachine } from 'delightful-local-first/backup/envelope/workflow'
import { encodeArchivePayload, type ArchivePayload } from 'delightful-local-first/backup/archive'
import {
	migrationBundleSchema,
	migrationReview,
	type MigrationBundle
} from '../validation/migration-bundle.js'
import { financeBackupLimits } from '../backup/limits.js'
import { financeBackupProfile } from '../backup/workspace.js'
import {
	createMigrationArchive,
	migrationArchiveFitsRestore,
	verifyMigrationPointers,
	type MigrationMember
} from './archive.js'
import { privateRead, privateRoot, outputPath, writePrivateFile, sha256 } from './files.js'

export type MigrationCommand = {
	command: 'pack'
	input: string
	output: string
	name?: string
	passwordStdin: boolean
}
type Report = {
	outcome: 'written' | 'failed'
	code: string
	accounts?: number
	transactions?: number
	categories?: number
	tags?: number
	deletedEntriesExcluded?: number
	tagCategoryNormalizations?: number
	attachments?: number
	outputBytes?: number
}
const required = <Value>(value: Value | undefined): Value => {
	if (value === undefined) throw new Error('missingResource')
	return value
}
const utf8 = new TextDecoder('utf-8', { fatal: true })
const leaf = <Input, Output>(run: (input: Input) => Output | Promise<Output>) =>
	createAsyncLogic<Output, Input>({ run: ({ input }) => Promise.resolve().then(() => run(input)) })

async function passwordFromStdin() {
	const chunks: Uint8Array[] = []
	let size = 0
	try {
		for await (const chunk of process.stdin) {
			if (!(chunk instanceof Uint8Array)) throw new Error('invalidPassword')
			size += chunk.length
			if (size > 1024) throw new Error('invalidPassword')
			chunks.push(chunk)
		}
		const bytes = new Uint8Array(size)
		let offset = 0
		for (const chunk of chunks) {
			bytes.set(chunk, offset)
			offset += chunk.length
		}
		try {
			const password = utf8.decode(bytes)
			if (!password) throw new Error('invalidPassword')
			return password
		} finally {
			bytes.fill(0)
		}
	} finally {
		for (const chunk of chunks) chunk.fill(0)
	}
}

/** Node host operation. Custody below retains bytes/handles, never lifecycle or policy. */
export function createMigrationCommand(options: MigrationCommand) {
	const custody: {
		root?: string
		output?: string
		password?: string
		raw?: Uint8Array
		current?: Uint8Array
		bundle?: MigrationBundle
		payload?: ArchivePayload
		sealRequest?: ArchiveEnvelopeRequest
		openRequest?: ArchiveEnvelopeRequest
		sealed?: SealedArchive
		checked?: IntegrityCheckedArchive
		members: Map<string, MigrationMember>
	} = { members: new Map() }
	const release = () => {
		custody.checked?.release()
		custody.sealed?.release()
		custody.openRequest?.release()
		custody.sealRequest?.release()
		custody.raw?.fill(0)
		custody.current?.fill(0)
		for (const value of custody.members.values()) value.bytes.fill(0)
		custody.members.clear()
		delete custody.password
		delete custody.raw
		delete custody.current
		delete custody.bundle
		delete custody.payload
		delete custody.checked
		delete custody.sealed
		delete custody.openRequest
		delete custody.sealRequest
	}
	type Context = { index: number; total: number; report: Report }
	const actors = {
		read: leaf<void, number>(async () => {
			custody.root = await privateRoot(options.input)
			custody.output = await outputPath(options.output, custody.root)
			custody.raw = await privateRead(resolve(custody.root, 'bundle.json'), 32 * 1024 * 1024)
			custody.bundle = migrationBundleSchema.parse(JSON.parse(utf8.decode(custody.raw)))
			const review = migrationReview(custody.bundle)
			if (review.pendingAccountKinds.length) throw new Error('accountKindRequired')
			if (review.nonzeroOpeningBalances.length) throw new Error('unsupportedOpeningBalance')
			return custody.bundle.files.length
		}),
		readMember: leaf<number, void>(async (index) => {
			const file = required(custody.bundle?.files[index])
			custody.current = await privateRead(
				resolve(required(custody.root), file.path),
				file.sizeBytes,
				required(custody.root)
			)
		}),
		verifyMember: leaf<number, void>(async (index) => {
			const file = required(custody.bundle?.files[index]),
				bytes = required(custody.current),
				digest = await sha256(bytes)
			if (bytes.length !== file.sizeBytes || digest !== file.sha256)
				throw new Error('changedMember')
			const pdf =
				bytes[0] === 37 && bytes[1] === 80 && bytes[2] === 68 && bytes[3] === 70 && bytes[4] === 45
			const png =
				bytes[0] === 137 &&
				bytes[1] === 80 &&
				bytes[2] === 78 &&
				bytes[3] === 71 &&
				bytes[4] === 13 &&
				bytes[5] === 10 &&
				bytes[6] === 26 &&
				bytes[7] === 10
			const jpeg = bytes[0] === 255 && bytes[1] === 216 && bytes[2] === 255
			const webp =
				String.fromCharCode(...bytes.subarray(0, 4)) === 'RIFF' &&
				String.fromCharCode(...bytes.subarray(8, 12)) === 'WEBP'
			if (
				file.mediaType !== 'application/json' &&
				!(file.mediaType === 'application/pdf'
					? pdf
					: file.mediaType === 'image/png'
						? png
						: file.mediaType === 'image/jpeg'
							? jpeg
							: webp)
			)
				throw new Error('invalidMedia')
			custody.members.set(file.path, { bytes, sha256: digest })
			delete custody.current
		}),
		pointers: leaf<void, void>(() =>
			verifyMigrationPointers(required(custody.bundle), custody.members)
		),
		project: leaf<void, void>(() => {
			custody.payload = createMigrationArchive({
				bundle: required(custody.bundle),
				members: custody.members,
				workspaceName: required(options.name),
				newId: () => crypto.randomUUID(),
				capturedAt: new Date().toISOString()
			})
			const bytes = encodeArchivePayload(custody.payload, financeBackupLimits)
			try {
				if (!migrationArchiveFitsRestore(custody.payload, bytes.length))
					throw new Error('restoreCapacity')
			} finally {
				bytes.fill(0)
			}
		}),
		password: leaf<void, void>(async () => {
			if (options.passwordStdin) custody.password = await passwordFromStdin()
		}),
		prepareSeal: leaf<void, void>(() => {
			custody.sealRequest = prepareArchiveSeal(
				required(custody.payload),
				custody.password === undefined
					? { kind: 'none' }
					: { kind: 'password', password: custody.password },
				financeBackupLimits
			)
		}),
		prepareOpen: leaf<void, void>(() => {
			const bytes = required(custody.sealed).copyBytes()
			try {
				custody.openRequest = prepareArchiveOpen(bytes, custody.password, financeBackupLimits)
			} finally {
				bytes.fill(0)
			}
		}),
		envelope: createArchiveEnvelopeMachine(),
		verifyArchive: leaf<void, void>(() => {
			const payload = required(custody.checked).readPayload()
			if (
				!financeBackupProfile.validate(payload) ||
				payload.archiveId !== custody.payload?.archiveId
			)
				throw new Error('invalidArchive')
		}),
		write: leaf<void, Report>(async () => {
			const bytes = required(custody.sealed).copyBytes()
			try {
				await writePrivateFile(required(custody.output), bytes)
				const review = migrationReview(required(custody.bundle))
				return {
					outcome: 'written',
					code: 'ok',
					accounts: review.accounts,
					transactions: review.transactions,
					categories: review.categories,
					tags: review.tags,
					deletedEntriesExcluded: review.deletedEntriesPreserved,
					tagCategoryNormalizations: review.tagCategoryNormalizations,
					attachments: review.attachments,
					outputBytes: bytes.length
				}
			} finally {
				bytes.fill(0)
			}
		}),
		cleanup: leaf<void, void>(release)
	}
	const model = setup({
		schemas: { context: types<Context>(), input: types<{}>(), output: types<Report>() },
		actors
	})
	const failure = { target: 'cleanupFailure' }
	const machine = model.createMachine({
		id: 'finance-offline-migration',
		initial: 'reading',
		context: () => ({ index: 0, total: 0, report: { outcome: 'failed', code: 'migrationFailed' } }),
		output: ({ context }) => context.report,
		states: {
			reading: {
				invoke: {
					src: 'read',
					input: () => undefined,
					onDone: ({ event }) => ({
						target: 'readingMember',
						context: { total: event.output }
					}),
					onError: ({ event }) => ({
						target: 'cleanupFailure',
						context: {
							report: {
								outcome: 'failed',
								code:
									event.error instanceof Error &&
									[
										'accountKindRequired',
										'unsupportedOpeningBalance',
										'invalidPrivateFile',
										'invalidPrivateDirectory',
										'invalidOutput',
										'outsideBundle'
									].includes(event.error.message)
										? event.error.message
										: 'invalidInputOrMapping'
							}
						}
					})
				}
			},
			readingMember: {
				invoke: {
					src: 'readMember',
					input: ({ context }) => context.index,
					onDone: { target: 'verifyingMember' },
					onError: {
						target: 'cleanupFailure',
						context: { report: { outcome: 'failed', code: 'unreadableMember' } }
					}
				}
			},
			verifyingMember: {
				invoke: {
					src: 'verifyMember',
					input: ({ context }) => context.index,
					onDone: ({ context }) =>
						context.index + 1 < context.total
							? { target: 'readingMember', context: { index: context.index + 1 } }
							: { target: 'pointers' },
					onError: {
						target: 'cleanupFailure',
						context: { report: { outcome: 'failed', code: 'changedMemberOrMediaType' } }
					}
				}
			},
			pointers: {
				invoke: {
					src: 'pointers',
					input: () => undefined,
					onDone: { target: 'projecting' },
					onError: {
						target: 'cleanupFailure',
						context: { report: { outcome: 'failed', code: 'invalidSourcePointer' } }
					}
				}
			},
			projecting: {
				invoke: {
					src: 'project',
					input: () => undefined,
					onDone: { target: 'password' },
					onError: {
						target: 'cleanupFailure',
						context: { report: { outcome: 'failed', code: 'invalidProjection' } }
					}
				}
			},
			password: {
				invoke: {
					src: 'password',
					input: () => undefined,
					onDone: { target: 'preparingSeal' },
					onError: failure
				}
			},
			preparingSeal: {
				invoke: {
					src: 'prepareSeal',
					input: () => undefined,
					onDone: { target: 'sealing' },
					onError: failure
				}
			},
			sealing: {
				invoke: {
					src: 'envelope',
					input: () => ({ request: required(custody.sealRequest) }),
					onDone: ({ event }, enq) => {
						const result = event.output
						if (result.outcome !== 'sealed') return { target: 'cleanupFailure' }
						enq(() => {
							custody.sealed = result.archive
						})
						return { target: 'preparingOpen' }
					},
					onError: failure
				}
			},
			preparingOpen: {
				invoke: {
					src: 'prepareOpen',
					input: () => undefined,
					onDone: { target: 'opening' },
					onError: failure
				}
			},
			opening: {
				invoke: {
					src: 'envelope',
					input: () => ({ request: required(custody.openRequest) }),
					onDone: ({ event }, enq) => {
						const result = event.output
						if (result.outcome !== 'integrityChecked') return { target: 'cleanupFailure' }
						enq(() => {
							custody.checked = result.archive
						})
						return { target: 'verifyingArchive' }
					},
					onError: failure
				}
			},
			verifyingArchive: {
				invoke: {
					src: 'verifyArchive',
					input: () => undefined,
					onDone: { target: 'writing' },
					onError: failure
				}
			},
			writing: {
				invoke: {
					src: 'write',
					input: () => undefined,
					onDone: ({ event }) => ({ target: 'cleanupSuccess', context: { report: event.output } }),
					onError: {
						target: 'cleanupFailure',
						context: { report: { outcome: 'failed', code: 'outputNotWritten' } }
					}
				}
			},
			cleanupSuccess: {
				invoke: {
					src: 'cleanup',
					input: () => undefined,
					onDone: { target: 'done' },
					onError: {
						target: 'failed',
						context: { report: { outcome: 'failed', code: 'cleanupFailed' } }
					}
				}
			},
			cleanupFailure: {
				invoke: {
					src: 'cleanup',
					input: () => undefined,
					onDone: { target: 'failed' },
					onError: {
						target: 'failed',
						context: { report: { outcome: 'failed', code: 'cleanupFailed' } }
					}
				}
			},
			done: { type: 'final' },
			failed: { type: 'final' }
		}
	})
	return { machine, release }
}

export async function main(args: string[]) {
	try {
		const command = args[0]
		if (command !== 'pack') throw new Error('usage')
		const { values, positionals } = parseArgs({
			args: args.slice(1),
			strict: true,
			allowPositionals: true,
			options: {
				input: { type: 'string' },
				output: { type: 'string' },
				name: { type: 'string' },
				'password-stdin': { type: 'boolean' }
			}
		})
		if (!values.input || !values.output || positionals.length || !values.name)
			throw new Error('usage')
		const job = createMigrationCommand({
			command,
			input: values.input,
			output: values.output,
			...(values.name ? { name: values.name } : {}),
			passwordStdin: values['password-stdin'] === true
		})
		try {
			const result = await toPromise(createActor(job.machine, { input: {} }).start())
			process.stdout.write(JSON.stringify(result) + '\n')
			return result.outcome === 'failed' ? 1 : 0
		} finally {
			job.release()
		}
	} catch {
		process.stdout.write(
			JSON.stringify({ outcome: 'failed', code: 'invalidArgumentsOrOperation' }) + '\n'
		)
		return 1
	}
}
