/** Versioned JSON domains share the existing truncated SHA-256 UUIDv8 format. */
export async function scopedId(parts: readonly string[]) {
	const bytes = new Uint8Array(
		await crypto.subtle.digest('SHA-256', new TextEncoder().encode(JSON.stringify(parts)))
	)
	bytes[6] = ((bytes[6] ?? 0) & 15) | 128
	bytes[8] = ((bytes[8] ?? 0) & 63) | 128
	const hex = Array.from(bytes.slice(0, 16), (byte) => byte.toString(16).padStart(2, '0')).join('')
	return `${hex.slice(0, 8)}-${hex.slice(8, 12)}-${hex.slice(12, 16)}-${hex.slice(16, 20)}-${hex.slice(20)}`
}
