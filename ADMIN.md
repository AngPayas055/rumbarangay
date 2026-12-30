# Race control

Open /admin with an existing verified staff session. The page is a public shell. Every data request goes through the existing authenticated POST /account/admin endpoint. Staff checks run inside the transaction. Write operations serialize and commit with their audit record. Administrators can manage verified moderators, never other admins. Existing admin assignment remains operator-controlled. Moderators review reports, suspend for 24 hours and resolve reports. Only administrators can ban, restore access or manage notices. There is no general message viewer.

The dashboard refreshes every ten seconds. Manila calendar days are used throughout. DAU, WAU and MAU count distinct accounts observed via social presence or connected seats over the current 1, 7 or 30 Manila days. Daily concurrency peaks use 30-second samples and can miss brief spikes. Guest seats count separately and have no persistent identity. Historical race metrics cover recorded accounts. Measured race duration runs from green to server finalization and excludes races before migration 008.

Host CPU and RAM use Linux counters when available. Disk covers the application filesystem. The last 120 samples reset on restart. Application CPU and RSS are process-specific. Racing tick rates measure actual simulation steps. Driver latency measures round trips with cooperating clients and has no effect on results.

Reports show ten cases per page. Only the selected case exposes its reported message after matching sender and recipient. Notes and event history are internal. Warning reasons appear to the affected account for 24 hours. Duplicate and hourly limits never trigger disciplinary action.

## Maintenance

The menu polls notices every 15 seconds. Schedule an informational message and maintenance independently. The drain defaults to 30 minutes. Emergency maintenance drains immediately. New online rooms and starts are blocked, including prepared starts. Existing races and eligible reconnects continue under normal timing and finish rules. An overrun keeps the service draining until active races and pending writes clear. The estimate never reopens gameplay. Reopening requires admin confirmation, database availability, disk space and a writable empty queue. The current deployment uses one rooms process per environment. Offline play has no authoritative server.

## Beta rollout

Stage 008 and its checksum inventories under the existing beta locks. Confirm live 128126c and schema 001–007, no active races or outstanding writes. Use the AWS permit and GitHub review gates. Verify the encrypted snapshot before migration. Check hashes 001–008, staff and nonstaff behavior, live version and health. Disable the release switch after cutover.

If validation fails, preserve the upgraded database and roll back images to 128126c. Keep restrictions, audit records and new writes. The older server ignores maintenance, so keep beta closed to testers if reverting during a maintenance window. Avoid planned cutovers during scheduled or active maintenance. Database recovery requires the protected restore procedure and reconciliation of later restrictions before admitting players.

## Future modules

Use the immutable player UUID for garage ownership, EXP and gold ledgers, ranking projections and future transaction references. Give each module its own validated backend operations, explicit staff capability checks, read models and incremental migrations. Keep balance changes in server transactions with unique source IDs and audit events. Partition rankings by season and physics version. Keep payment and receipt data outside the dashboard response. No economy permissions, payment processing or placeholder tables are enabled.
