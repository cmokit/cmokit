# Changesets

A pull request that changes what a published package ships adds a changeset here: which packages
change, whether each change is a patch, minor or major, and one line for the release notes
(ADR-0070). `npx changeset` writes one; `npx changeset --empty` says a change needs no release.

CMOKit's packages are 0.x, so a breaking change is a minor and anything else a patch.
