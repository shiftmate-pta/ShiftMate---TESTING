# B-SIDE Labs development standards

These mandatory instructions apply to all work in this repository. Read and apply them at the start of every task and carry them through design, implementation, review, testing, deployment, and maintenance. Include relevant decisions and evidence in the change review.

## Privacy and security

- Apply privacy by design. Define the purpose and data flows before introducing a feature that processes data. Collect, access, retain, and share only what the feature needs. Use synthetic or appropriately de-identified data in development and testing.
- Assess security and privacy at every development stage. Revisit the assessment when data flows, permissions, integrations, or exposure change. Choose controls proportionate to the sensitivity of the data, the likelihood of harm, and the impact of a failure.
- Use appropriate encryption in transit and at rest. Use HTTPS/TLS for network traffic that carries B-SIDE or user data and use approved encrypted storage for sensitive data, credentials, and backups.
- Require MFA (including 2FA) for B-SIDE-managed online accounts and human access to external account integrations. Verify enforcement before granting access and during integration review.
- Explicitly record and review any integration where MFA cannot be enforced or verified, including non-interactive machine identities. Record the reason, access and data scope, accountable owner, compensating controls, and review date. Obtain explicit B-SIDE Labs approval before use.
- Use official provider authentication methods and least-privilege permissions. Scope credentials to the environment and task, keep tokens in an approved secret store, prefer short-lived credentials where supported, and rotate or revoke tokens when needed. Keep credentials out of logs and shared artifacts.
- Never commit secrets, credentials, or private user data, including in fixtures, examples, generated files, and Git history.
- Avoid unnecessary tracking, analytics, cookies, and external services. Document the need and assess the privacy impact before introducing any of them.

## Development and releases

- Keep development and production environments, credentials, and data separate. Work on a feature branch and review changes before merging.
- Run relevant regression tests before each deployment. Record the checks and results in the release review and resolve release-blocking failures before proceeding.
- Obtain explicit B-SIDE Labs approval for every production release. Treat a merge, push, dashboard action, or configuration change that triggers a production deployment as a release action.
- Obtain explicit approval before adding or changing production domains, routes, or DNS records.

- Verify GitHub App access to the intended repository and the minimum supported token permissions and resource scope. Record expiry and review dates for machine credentials. Compare any token warning with the configured association, inventory, and build evidence before rotating a credential.
- Separate version creation from production activation. Before pushing or changing build settings, confirm the configured command, target environment, and public and preview exposure. Verify a candidate upload leaves the active version and traffic allocation intact.
- Record technical enforcement and procedural approvals separately. Identify who or what can bypass the normal path and which Free plan limits apply. Scope approval to the commit and version, record regression evidence, and identify a known-good rollback target before promotion.
- Review DNSSEC, certificate coverage, HTTPS redirects, and endpoint exposure before connecting a hostname. Verify live HTTPS before enabling HSTS. Where a domain sends and receives no email, maintain its explicit no-mail DNS policy and reassess it before introducing mail service.

## ShiftMate requirements

- Apply these standards to every ShiftMate task. The B-SIDE section above was imported from the authorised private standards repository at commit 83c7664dd3cd000be7101451f2824ee7c2ed7839. Review updates to the authoritative document through authorised access when available. Never publish private implementation details or credentials from that repository.
- Keep TEST and LIVE in separate repositories and releases. Preserve TEST-only scanner functionality and scope TEST calendar operations to ShiftMate TEST. LIVE releases require explicit authorisation.
- Preserve approved payroll calculation, roster prediction, form generation, existing backup compatibility and offline use unless explicitly requested. Keep calendar execution independent of pay-cycle persistence.
