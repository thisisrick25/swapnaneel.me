# Project Metadata Cache Design

## Intent
Project cards should show repository descriptions and topics when GitHub provides them, without repeatedly requesting the same public repository metadata.

## Goals and constraints
- Fetch metadata on the server using the existing GitHub repository API integration.
- Cache successful responses for one month (2,592,000 seconds) through Next.js persistent fetch caching on Vercel.
- Render only metadata returned by GitHub. Do not add local descriptions or topics, including for `blocky`; omit absent fields and keep the existing repository-name title behavior.
- Keep the current project list, project links, live links, and card styling otherwise unchanged.

## Approaches considered
- Fetch on every request: fresh but repeatedly hits GitHub and can trigger rate limits.
- Maintain only local metadata: avoids API limits but does not reflect repository metadata.
- **Chosen:** server-side GitHub fetch with a 30-day cache; display the remote fields when available and omit them when missing or the request fails.

## Implementation notes
Use the existing `fetchFromGitHub` path and set a statically analyzable 30-day `next.revalidate` value on the GitHub metadata request. Next.js only persistently caches successful HTTP 200 responses, so failed requests remain uncached. Do not introduce client-side fetching or fallback descriptions/topics.
