# Earn emitter off (X47)

Repo: DigitalCurrensy/healthie. Platform id `healthie`. Display healthie.

Default off. `emitEarn` returns immediately when `DCI_EARN_ENABLED` is not `1`. It does not open a socket on that path.

Weights are FOUNDER_FILL. The distributor refuses to compute.

Ticker DCIINDX. Founder quote: "YES TO ALL THE ABOVE".

Call sites: NOT WIRED. This lane owns `dci-index-hooks/**` only.

Test: `node --test dci-index-hooks/emitter.test.mjs`

This repo is public. This folder has no private data, no keys, and no minors data.
It does not read names, dates of birth, health fields, or repair-order contents.
A subject_ref is an opaque id supplied by a future call site.
