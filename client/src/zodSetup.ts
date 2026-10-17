// Imported FIRST by main.tsx (imports run in order, before main's own code).
// Zod 4 tests `new Function` while schemas are built, to compile fast
// validators; the strict Content-Security-Policy (no 'unsafe-eval', B19 step 8)
// forbids that, so switch it to its plain mode before any schema exists.
import { z } from 'zod'

z.config({ jitless: true })
