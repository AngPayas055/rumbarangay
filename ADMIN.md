# Race control

Open /admin with an existing verified staff session. The page is a public shell. Every data request goes through the existing authenticated POST /account/admin endpoint. Staff checks run inside the transaction. Write operations serialize and commit with their audit record. Administrators can manage verified moderators, never other admins. Existing admin assignment remains operator-controlled. Moderators review reports, suspend for 24 hours and resolve reports. Only administrators can ban, restore access or manage notices. There is no general message viewer.

The dashboard refreshes every ten seconds. Online counts cover signed-in accounts with recent presence or connected seats. Rooms include guests without showing join codes. Simulation frequency measures actual ticks over roughly two seconds while racing. API time includes database and network time. CPU and RAM cover the rooms process. Disk covers its application filesystem. Race history counts races with at least one recorded finish by UTC start day. Only persisted results contribute. Report and event views show the latest 50. The menu polls public plain-text notices every minute. Notices expire after 24 hours and do not lock out drivers.

## Beta rollout

Migration 007 adds race_notices and a restricted moderator function. Prior versions can run with these additions. Preserve all rows on rollback. The protected beta host must receive the reviewed SQL and corresponding schema inventories under the existing locks before release. Verify the encrypted pre-migration snapshot, keep the prior images and use the existing permit and GitHub gates. Do not replace the broker or run a manual database upgrade. Roll back to 201e8c2 with restrictions intact if validation fails. Keep the beta deployment switch off outside the approved window.

## Future modules

Use the immutable player UUID for garage ownership, EXP and gold ledgers, ranking projections and future transaction references. Give each module its own validated backend operations, explicit staff capability checks, read models and incremental migrations. Keep balance changes in server transactions with unique source IDs and audit events. Partition rankings by season and physics version. Keep payment and receipt data outside the dashboard response. No economy permissions, payment processing or placeholder tables are enabled.
