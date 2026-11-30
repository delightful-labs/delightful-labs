export const ACCOUNT_ACCESS = Object.freeze({
	ALL: 'all',
	SELECTED: 'selected'
})

export type AccountAccessMode = (typeof ACCOUNT_ACCESS)[keyof typeof ACCOUNT_ACCESS]

export const ACCOUNT_MEMBERSHIP_ACCESS = Object.freeze({ READ: 'read', WRITE: 'write' })
