# Contracts

CMOKit's published interfaces, written by `scripts/write-contracts.ts` (ADR-0071): `mcp-tools.json` holds
the content server's MCP tools as their names, input shapes and hints, and each `<package>.d.ts` holds
a published package's types, with comments left out. Do not edit them by hand. After a change, run
`npm run build && npm run contracts` and commit the result, which a code owner reviews.
