# Star Partners v1.12.8 — Custom website discovery
Replace your GitHub project files and redeploy the existing Railway bot service. No new secrets, environment variables or database migration are required. Existing Scout, AutoReview and server settings remain unchanged.

## Using custom sources
Active Premium and configured private Scout channels are required. An Administrator or configured Partnership Manager can run:
- /source website url:https://example.com/minecraft/servers — register a public HTTPS listing page and test discovery.
- /source list — show the server's custom website sources.
- /source test url:https://example.com/minecraft/servers — test a registered source.
- /source remove url:https://example.com/minecraft/servers — stop using a source.

Up to five website sources can be registered per Discord server. Sources participate in the existing automatic 5–60-minute scans and /scout search (five-minute manual cooldown). Use /scout filters to select SMP type, keyword and member count. Existing built-in sources and operator JSON feed remain supported. No website hosting is required to use public websites that permit this type of discovery.

## What is supported
Public, server-rendered HTML, text and JSON arrays with title, description, category and invite fields. The crawler checks the registered page and up to three same-origin server/listing detail links, extracts public Discord invitations near Minecraft listing text, and uses the existing Discord invite verification, member-count ranking, deduplication and private staff lead workflow. Candidate counts shown by /source are before invite validation and guild filters. It is not a search engine or a full-site crawler; pages with only JavaScript-generated listings, login walls, no Discord invitations, anti-bot rules, redirects or unsupported formats may return no results or an error. Staff should verify every candidate. Use only sources allowing automated access.

## Safety and reliability
HTTPS with a public domain and standard port only; no credentials, IP literals, private/reserved DNS answers, redirects, browser execution, authentication, or arbitrary cross-origin crawling. DNS results are validated and pinned to a public IPv4 address for each request, with TLS verification; robots.txt is respected. Responses are capped at 1 MB, requests have timeouts, and shared results are cached for five minutes. Website-specific errors do not stop other Scout providers. No joining communities, sending direct messages, or auto-publishing partnerships occurs through website discovery.

All local unit tests and syntax checks pass. Live deployment, third-party website accessibility and Discord integration still require testing.
