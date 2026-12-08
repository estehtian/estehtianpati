# Security Policy

## Supported versions

Security fixes are developed on the `development` branch and are considered for release only after review and testing. The `main` branch represents the approved release line.

| Version / branch | Security support |
| --- | --- |
| Current approved release on `main` | Supported |
| Active `development` branch | Security fixes under development |
| Older releases | No guarantee of support |

## Reporting a vulnerability

Please do not publish credentials, access tokens, personal data, or exploit details in a public issue.

Use GitHub's private vulnerability reporting / Security Advisories feature for this repository if it is enabled. Otherwise, contact the repository owner through GitHub and request a private channel before sharing technical details.

Please include:
- A concise description and affected component.
- Steps to reproduce in a non-production environment.
- Potential impact and any safe proof of concept.
- A suggested mitigation, if known.

## Response expectations

The maintainers aim to acknowledge a report within five business days and provide status updates while it is being investigated. Timelines for fixes and disclosure depend on severity, reproducibility, and release risk.

Please allow a reasonable period for remediation before public disclosure. Do not test against other users' data or services without explicit authorization.

## Secret handling

Never commit API keys, OAuth client secrets, access tokens, refresh tokens, service-account keys, or production environment files. If a secret is exposed, revoke or rotate it immediately; deleting the value from the latest commit is not sufficient because Git history may retain it.
