import { payloadCeilings } from 'delightful-local-first/backup/archive'
import { archiveEnvelopeByteLimit } from 'delightful-local-first/backup/envelope'

/** Explicit desktop migration capacity; shared defaults remain unchanged. */
export const financeBackupLimits = Object.freeze({ ...payloadCeilings })
export const financeBackupFileBytes = archiveEnvelopeByteLimit(financeBackupLimits)
