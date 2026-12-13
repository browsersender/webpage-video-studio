# Source provenance and independence

User-owned source reference: `browsersender/storyforge`, pinned revision `4c6e244f14d14005d6d375d94358b72243657702`. The selected cache in the parent workspace was read only. Adapted modules record their relevant source seams in their own documentation.

The app has no StoryForge imports, HTTP clients, database access or install dependency. Media adapters must own their implementation here and invoke independent tools directly. Scene Studio and Image Studio service calls from the earlier proposal were superseded by Jenn's instruction that this be its own thing.

SEO Universal Writer was imported from the private `browsersender/seo-universal-writer` repository at `7490569f739d451c463f3b1af558472f0ad12c2a`. Import commit `bbb8a76` preserves the full ancestry and its tree under `writer/`. Changes after that import belong here. Studio calls the local module in process. No Writer runtime service, private repository access, local database or API key from the original checkout is required.

Static-site adapters operate only on an explicitly configured owner source path after fingerprint qualification. Building this application does not authorize edits to the existing Wildlife Roofing project or any live website.
