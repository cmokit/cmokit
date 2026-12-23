---
'@cmokit/config': minor
'@cmokit/cli': minor
'@cmokit/astro': minor
'@cmokit/edge': minor
'@cmokit/lifecycle': minor
'create-cmokit': minor
---

A site's configuration is a package of its own, `@cmokit/config`, with no dependencies: it holds
`defineConfig`, `resolve`, the configuration's types, and the paths, names and checks the other
packages share. `@cmokit/astro`, `@cmokit/edge` and `@cmokit/lifecycle` depend on it in place of
`@cmokit/cli`, which is now the `cmokit` command and its MCP server and exports nothing. To upgrade,
add `@cmokit/config` to the site's dependencies and import `defineConfig` from it in
`cmokit.config.ts`; new sites from `create-cmokit` start that way. `@cmokit/edge/posthog` is no longer
exported, as nothing outside the edge used it.
