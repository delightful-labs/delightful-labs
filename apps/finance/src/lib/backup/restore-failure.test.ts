import { describe, expect, it, vi } from 'vitest'
import { createActor, createCallbackLogic, waitFor, type EventObject } from 'xstate'
import { payloadLimits } from 'delightful-local-first/backup/archive'
import { m } from '../paraglide/messages.js'
import { financeBackupFileBytes } from './limits.js'
import { workerWorkspaceRestoreView } from '../contracts/worker-backup.js'
import {
	createWorkspaceRestoreController,
	prepareWorkspaceRestoreFile,
	selectWorkspaceRestoreReport,
	workspaceRestoreFileAvailable,
	type WorkspaceRestoreFile
} from '../machines/workspaces/workspace-restore.js'
import {
	MAX_TRANSACTION_ATTACHMENT_BYTES,
	validateAttachmentSelection
} from '../domain/transaction-attachments.js'
import { classifyRestoreFailure, restoreFailureCode } from './restore-failure.js'
import { restoreFailureText } from './restore-feedback.js'

describe('backup capacity and attachment policy', () => {
	it('reserves room for a 512 MiB envelope and its live receipts and recovery copy', () => {
		const inputBytes = 512 * 1024 * 1024,
			payload = Math.ceil((inputBytes * 3) / 4),
			receipts = Math.ceil((payload * 3) / 4)
		expect(financeBackupFileBytes).toBeGreaterThanOrEqual(inputBytes)
		expect(payloadLimits.attachmentBytes).toBeGreaterThanOrEqual(payload)
		expect(payloadLimits.totalAttachmentBytes).toBeGreaterThan(payload + receipts)
		expect(payloadLimits.payloadBytes).toBeGreaterThan(
			payload + Math.ceil((payload * 4) / 3) + 16_384_000
		)
	})
	it('accepts 50 MiB receipts and rejects one byte over without allocating their contents', () => {
		const file = new File([], 'receipt.pdf', { type: 'application/pdf' })
		Object.defineProperty(file, 'size', { value: 50 * 1024 * 1024, configurable: true })
		expect(MAX_TRANSACTION_ATTACHMENT_BYTES).toBe(50 * 1024 * 1024)
		expect(validateAttachmentSelection([file], 0).kind).toBe('accepted')
		Object.defineProperty(file, 'size', { value: 50 * 1024 * 1024 + 1 })
		expect(validateAttachmentSelection([file], 0).kind).toBe('tooLarge')
	})
})

describe('restore failures', () => {
	it('formats the filename and exact size limit for the restore dialog', () => {
		expect(
			restoreFailureText({
				kind: 'attachmentTooLarge',
				name: 'receipt.pdf',
				size: 51 * 1024 * 1024,
				limit: 50 * 1024 * 1024
			})
		).toBe('Attachment “receipt.pdf” is 51 MiB; the maximum attachment size is 50 MiB.')
	})

	it.each([
		['invalidPassword', 'passwordRequired'],
		['authenticationFailed', 'integrityFailed'],
		['integrityMismatch', 'integrityFailed'],
		['invalidEnvelope', 'invalidFile'],
		['invalidPayload', 'invalidFile'],
		['limitExceeded', 'resourceLimitExceeded']
	])('preserves the meaning of %s', (code, kind) => {
		expect(restoreFailureCode(code)).toEqual({ kind })
		expect(classifyRestoreFailure(new Error('private source data'))).toBeUndefined()
	})
	it.each(['oversized', 'unreadable', 'invalid'])(
		'keeps %s file errors through cleanup and the worker boundary',
		async (kind) => {
			const file = new File(['not a backup'], 'test.dlf'),
				read = vi.spyOn(file, 'arrayBuffer')
			if (kind === 'oversized')
				Object.defineProperty(file, 'size', { value: financeBackupFileBytes + 1 })
			if (kind === 'unreadable') read.mockRejectedValue(new Error('private filesystem detail'))
			const request = prepareWorkspaceRestoreFile(file, ''),
				machine = createWorkspaceRestoreController().provide({
					actors: {
						observe: createCallbackLogic<EventObject, WorkspaceRestoreFile>(() => () => {})
					}
				}),
				actor = createActor(machine).start()
			try {
				actor.send({ type: 'SUBMIT', request })
				await waitFor(actor, (state) => state.matches('finished'))
				const { view } = selectWorkspaceRestoreReport(actor.getSnapshot()),
					transferred = workerWorkspaceRestoreView.parse(structuredClone(view))
				expect(transferred.failure?.kind).toBe(
					kind === 'oversized'
						? 'fileTooLarge'
						: kind === 'unreadable'
							? 'readFailed'
							: 'invalidFile'
				)
				expect(transferred.alert).toBe(true)
				expect(transferred.messageText).not.toBe('The operation failed. Try again.')
				if (kind === 'oversized')
					expect(transferred.messageText).toContain('the maximum file size is')
				expect(workspaceRestoreFileAvailable(request)).toBe(false)
				if (kind === 'oversized') expect(read).not.toHaveBeenCalled()
				actor.send({ type: 'DISMISS' })
				expect(selectWorkspaceRestoreReport(actor.getSnapshot()).view.failure).toBeUndefined()
			} finally {
				actor.stop()
				request.release()
			}
		}
	)
	it('renders the approved Swahili messages with the supplied sizes and filename', () => {
		expect(
			m['backup.attachment_too_large_name_size_limit'](
				{ name: 'receipt.pdf', size: '51 MiB', limit: '50 MiB' },
				{ locale: 'sw' }
			)
		).toBe(
			'Kiambatisho “receipt.pdf” kina ukubwa wa 51 MiB; ukubwa wa juu unaoruhusiwa wa kiambatisho ni 50 MiB.'
		)
		expect(m['backup.invalid_file']({}, { locale: 'sw' })).toBe(
			'Faili hii si nakala ya akiba ya Finance inayotumika.'
		)
		expect(m['attachments.max_file_size']({}, { locale: 'sw' })).toBe('Hadi MiB 50 kwa kila faili.')
		expect(m['backup.invalid_file']({}, { locale: 'en' })).toBe(
			'This file is not a supported Finance backup.'
		)
	})
})
