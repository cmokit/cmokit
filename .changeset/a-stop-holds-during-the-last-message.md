---
'@cmokit/lifecycle': patch
---

A stop or unsubscribe that arrives while a lead's last message is being sent now ends the sequence: a failed send is not tried again, and a sent one does not end the sequence a second time.
