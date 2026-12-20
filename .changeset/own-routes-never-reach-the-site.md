---
'@cmokit/edge': patch
---

CMOKit's own routes, under `/_cmokit/`, answer 502 when the tool behind them fails, instead of passing the request to the site's host.
