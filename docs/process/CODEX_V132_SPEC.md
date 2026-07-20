# HARNESS v1.3.2 Provisional Target Candidate

`CODEX_QUALITY_HARNESS_FILE v1.3.2`

This target contains a provisional local candidate derived only from Source
candidate `891ff534901ffc3cae40be0a5ca9d09b88f87097`.

## Scope

- Repository: `konpo4649/funky`
- Profile: `metadata_gate_target`
- Lifecycle: `provisional_local_install`
- Source release accepted: `false`
- Activation allowed: `false`
- Remote validation: `not_observed`
- Merge allowed: `false`
- Automatic target mutation: `false`

The existing active target harness remains unchanged until Source v1.3.2 is
accepted, merged, and revalidated against the exact target head.

## Compatibility

The candidate keeps v1.3.1 as immediate rollback, v1.3.0 as secondary
rollback, v1.2.9 as emergency legacy rollback, v1.2.8 as blocking
compatibility, and v1.2.7 as readable compatibility. These are internal
compatibility projections and create no authority.

## Boundaries

This candidate changes harness metadata and validation only. It does not
authorize product, runtime, package, lockfile, workflow, deployment, wallet,
RPC, secret, environment, readiness, Performance Track, Fable, SDK benchmark,
Skill runtime, DAG runtime, or agent-team runtime work.

After Source release, discard provisional receipts, recreate or rebase from
current target main, replace the Source candidate SHA with the accepted release
SHA, and rerun all local and exact-head remote validation before merge.
