# Security policy

## Supported versions

Only the current release line is supported with fixes: the latest
`26.04.1-boss.<n>` release. Older builds should be replaced via the
online installer refresh or a fresh ISO.

## Reporting a vulnerability

Please report vulnerabilities privately through GitHub's private
vulnerability reporting on this repository ("Report a vulnerability"
under the Security tab), not as a public issue. Include the affected
component, the Bogdanov OS version (ISO SHA-256 or release version),
and reproduction steps or commands.

Bogdanov OS keeps the stock Ubuntu update path intact: Ubuntu
security updates and WineHQ updates install automatically (see the
unattended-upgrades drop-in in the image). There is no telemetry;
account registration stays optional (ADR-043).
