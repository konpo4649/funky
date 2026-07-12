# CHANGELOG

## 2026-07-12

- Added operation-specific `tracking_set_probability` error logging while preserving scheduler failure containment.
- Added operation-specific `tracking_register_all_ethereum_tokens` error logging while preserving scheduler failure containment.
- Added a distributed advisory lock around scheduled token registration to prevent duplicate execution across scheduler instances.
- Added a distributed advisory lock around the weekly bonus scheduler to prevent duplicate reward processing across scheduler instances.
- Added a distributed advisory lock around six-hour token balance processing to prevent duplicate updates across scheduler instances.
- Added a distributed advisory lock around the daily holding-date fallback to prevent duplicate on-chain and contract updates across scheduler instances.
- Added a distributed advisory lock around hourly holding duration updates to prevent duplicate user updates and notifications across scheduler instances.
- Added a distributed advisory lock around admin wallet balance checks to prevent duplicate monitoring notifications across scheduler instances.
- Added a distributed advisory lock around eight-hour prize probability updates to prevent duplicate probability transactions across scheduler instances.
- Added a distributed advisory lock around daily ticket code expiration to prevent duplicate expiration updates across scheduler instances.
- Added a distributed advisory lock around daily scheduled tier cleanup to prevent duplicate cleanup runs across scheduler instances.
- Added a distributed advisory lock around hourly scheduled tier updates to prevent duplicate scheduler runs across instances while preserving row-level claims.
- Made daily snapshot cron startup idempotent while preserving restart behavior after cron shutdown.
