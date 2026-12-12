import config from './vite.e2e.config.js'

// Synthetic Better Auth sessions are confined to the disposable sharing fixture build.
process.env.AUTH_BASE_URL = `http://127.0.0.1:${process.env.FINANCE_E2E_PORT ?? '5190'}`
process.env.AUTH_SECRET = 'finance-sharing-disposable-browser-fixture-secret'
export default config
