---
'@cmokit/cli': minor
'@cmokit/edge': minor
'@cmokit/lifecycle': minor
---

A lead's key is now an HMAC of their address under a secret the lifecycle makes and keeps, instead of a plain hash the edge made. The edge sends the lead without a key, takes the key from the lifecycle's answer, and keeps it in an `HttpOnly` cookie. `leadKey` is gone from `@cmokit/cli`. Deploy the edge and the lifecycle together.
