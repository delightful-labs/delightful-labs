import { jazz } from '#lib/server/jazz.js'
import { createFinanceSharingHttpHandler } from '#lib/server/account-sharing-http.js'
import type { RequestHandler } from './$types'

export const prerender = false
const handle = createFinanceSharingHttpHandler(jazz)
export const POST: RequestHandler = ({ request }) => handle(request)
