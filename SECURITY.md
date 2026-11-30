# Security Policy

## Supported Versions

Security updates are applied to the latest `main` branch and recent releases of DataCanvas.

## Reporting a Vulnerability

Please **do not** report security vulnerabilities through public GitHub Issues or Discussions.

Instead, use **GitHub Private Vulnerability Reporting**:

1. Navigate to the **Security** tab of the repository: `https://github.com/guoxuedong2018/data-canvas/security/advisories/new`
2. Provide a clear description of the vulnerability, reproduction steps, and affected endpoints or components.

We aim to acknowledge reports within **72 hours** and will coordinate disclosure once a fix is verified.

## Deployment Security Checklist

- Always configure a strong random `JWT_SECRET` (at least 32 bytes) and keep it identical between the Next.js app and WebSocket server.
- Never run `prisma/init-data.sql` against staging or production databases.
- Keep `ENABLE_LEGACY_AUTH` unset (`false`) in production.
- Serve DataCanvas behind TLS/HTTPS in production.
