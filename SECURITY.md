# Security Policy

If you discover a security vulnerability in HireLens, please report it
responsibly rather than opening a public GitHub issue. Email
cppraja5722@gmail.com and include what you found, where it lives in the
codebase, and steps to reproduce it.

Never commit secrets. `.env` files are git-ignored; if a key is ever committed,
treat it as leaked and rotate it immediately. The security checklist lives in
`docs/security-checklist.md`.
