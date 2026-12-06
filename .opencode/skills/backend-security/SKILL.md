---
description: 'Authentication, tokens, uploads and secret-redaction rules for resume-backend'
---

JWT_SECRET must be at least 32 bytes; access tokens live in memory only; refresh tokens are stored as SHA-256 hashes with family revocation on reuse; refresh cookies are httpOnly/Secure/SameSite. There is no public registration. Uploads use magic-byte detection, UUID names, 5MB cap and SafeSvg validation. Never log or print tokens, cookies, credentials or `.env` contents.
