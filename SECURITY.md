# Security

HireLens is a private project. If you find a vulnerability, do not open a public
issue. Email cppraja5722@gmail.com and include what you found, where, and how to
reproduce it.

Never commit secrets. `.env` files are git-ignored; if a key is ever committed,
treat it as leaked and rotate it immediately. The security checklist lives in
`docs/security-checklist.md`.
