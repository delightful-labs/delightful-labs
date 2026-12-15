import { payloadLimits } from 'delightful-local-first/backup/archive'
import { archiveEnvelopeByteLimit } from 'delightful-local-first/backup/envelope'

export const financeBackupLimits = payloadLimits
export const financeBackupFileBytes = archiveEnvelopeByteLimit(financeBackupLimits)
