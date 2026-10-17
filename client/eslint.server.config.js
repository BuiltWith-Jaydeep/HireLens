// The server's lint rules, kept here because they run on the client's ESLint
// install: typescript-eslint can't load the server's TypeScript 7 (it needs the
// TS 6 API, which only the client has). server/eslint.config.js re-exports this;
// run it with `cd server && bun run lint`. Same rules as the client, minus React,
// with Node globals.
import js from '@eslint/js'
import globals from 'globals'
import tseslint from 'typescript-eslint'
import { defineConfig, globalIgnores } from 'eslint/config'

export default defineConfig([
  // Prisma's generated client, and the email previews `bun run email:preview` writes.
  globalIgnores(['src/generated', 'email-preview']),
  {
    files: ['**/*.{ts,js,mjs}'],
    extends: [js.configs.recommended, tseslint.configs.recommended],
    languageOptions: {
      globals: globals.node,
    },
    rules: {
      // `const { secret: _secret, ...rest } = row` is how the server leaves a field out.
      '@typescript-eslint/no-unused-vars': ['error', { ignoreRestSiblings: true }],
    },
  },
])
