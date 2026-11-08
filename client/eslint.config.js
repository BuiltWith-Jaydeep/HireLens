import js from '@eslint/js'
import globals from 'globals'
import reactHooks from 'eslint-plugin-react-hooks'
import reactRefresh from 'eslint-plugin-react-refresh'
import tseslint from 'typescript-eslint'
import { defineConfig, globalIgnores } from 'eslint/config'

export default defineConfig([
  globalIgnores(['dist']),
  {
    files: ['**/*.{ts,tsx}'],
    extends: [
      js.configs.recommended,
      tseslint.configs.recommended,
      reactHooks.configs.flat.recommended,
      reactRefresh.configs.vite,
    ],
    languageOptions: {
      globals: globals.browser,
    },
  },
  // Rule 22: icons come from components/ui/icons.tsx (Lucide, stroke 1.75, sizes 16/20/24).
  {
    files: ["**/*.{ts,tsx}"],
    ignores: ["src/components/ui/icons.tsx"],
    rules: {
      "no-restricted-imports": [
        "error",
        {
          paths: [
            {
              name: "lucide-react",
              message: "Import icons from components/ui/icons.tsx so every icon shares one stroke and the 16/20/24 sizes.",
            },
          ],
          patterns: [{ group: ["lucide-react/*"], message: "Import icons from components/ui/icons.tsx." }],
        },
      ],
    },
  },
])
