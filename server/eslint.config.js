// server/ is linted by the client's ESLint (`bun run lint` here runs it) with the
// rules in client/eslint.server.config.js — typescript-eslint can't load TS 7.
export { default } from '../client/eslint.server.config.js'
