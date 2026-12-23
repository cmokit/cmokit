---
'@cmokit/cli': minor
'@cmokit/lifecycle': minor
---

The published types contract now holds only what each package's exports reach, so the declarations
of modules no user can import leave it, and the exports they alone kept are no longer exported.
Nothing a user can import changes.
