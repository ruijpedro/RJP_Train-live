# CP direct source — laboratory 2.12.47

Production baseline: OTA 2.12.46, commit 26c629d3254678da8e397d5ac5e272f23857524c. No production source, alert, native module, deployment or OTA manifest is changed.

Goal: identify the source behind CP journey tracking, distinguish station coordinates from vehicle coordinates, establish timestamp, identity and provenance, and verify terms/permission before redistribution.

The initial diagnostic performs one unauthenticated GET per public candidate and records HTTP status and limited schema metadata only. It stops on non-success, including access denial or throttling. It does not retrieve app credentials, bypass access controls, or poll. Official app tracking is not evidence that GPS coordinates are exposed through a reusable public API.

Promotion gates: (1) legitimate access and reuse terms, (2) vehicle identity/date and coordinate provenance, (3) measured freshness and accuracy versus existing source and voluntary on-device GPS, (4) independent regression tests and comparison, (5) fallback to the current source, (6) separate OTA release after approval. Keep alert dispatch unchanged until expressly validated.

References: https://www.cp.pt/info/termos-app-cp ; https://www.cp.pt/info/w/tempo-real ; https://www2.cp.pt/info/pt/web/cp/aviso-legal
