/** Component fixtures have no router; real navigation is exercised in Playwright. */
import { vi } from 'vitest'

export const goto = vi.fn<typeof import('$app/navigation').goto>(async () => {})

export function beforeNavigate(
	_callback: Parameters<typeof import('$app/navigation').beforeNavigate>[0]
) {}
