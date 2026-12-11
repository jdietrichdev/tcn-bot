# Account links

- `/link create` links and verifies your player tag using your Clash API token.
- `/link verify` verifies an unverified tag already linked to your Discord account.
- `/link remove` unlinks your account; admins can supply `user` to remove another member's verified or unverified link.
- `/link add` lets a configured admin or co-leader link a tag to a Discord user without verifying it.
- Point admins and co-leaders, and test server admins, can run `/link import` to import the configured published spreadsheet. The command creates unverified links, skips invalid rows, and leaves existing links unchanged; it reports conflicts and failed writes for review. The spreadsheet's `Verified` column is not used. Both servers use the same link database.

Links created before verification status was recorded are treated as verified. Deploy the bot and register the updated slash commands before using new commands.

# CWL tryout tickets

The assigned player can press **Ready to Try Out** to notify configured CWL tryout staff. Closing a CWL tryout ticket saves its transcript and deletes the channel; other ticket types keep their existing close behavior.
Staff roles must be mentionable, or the bot must have the Mention Everyone permission in the ticket, for Discord to deliver role notifications. The button is added to newly created tickets.

# Point CWL pending list

`/unrostered` lists linked accounts belonging to members with the CWL Pending role, excluding members already signed up in an open CWL signup and accounts already on a stored roster. It sorts by previous CWL league and average stars. Attack totals cover the latest recorded CWL season; defense totals cover CWL wars ending in that season's calendar month. Both use ClashKing's observed history; unavailable data is shown as such. The paginated list is a snapshot and expires after 15 minutes.

Successful Point roster signups, including staff additions, grant CWL Ready and remove CWL Pending. Tryout requests do not change these roles until the player is added. The bot needs permission to manage both roles. Deploy the bot and register Point's updated slash commands before use.

The CWL dashboard lets authorized staff with Manage Roles choose and confirm a role to add to or remove from all members of a selected roster. Each member is processed once. Removal preserves members on other active rosters using the same configured clan role or a role previously bulk-added through the dashboard. Roles assigned outside these mechanisms cannot be associated with a roster automatically. Failures are reported by Discord user ID; retry after resolving permissions or hierarchy issues.

Point admins can run `/cwl-close` to remove all CWL signup messages and records, delete tryout channels and their indexes, remove tracked CWL roles from signed-up members, and return them to CWL Pending. Tryout Pending is also removed from ticket holders. If cleanup fails, resolve the logged error and rerun the command; some resources may already have been removed. Avoid creating or editing signups and tickets during cleanup.

The test server also has `/cwl-close` for testing cleanup. Its CWL Pending and Ready roles do not exist, so those status-role changes are skipped there.

# Support tickets

After deploying and registering Point or test-server commands, an admin can run `/support-panel` to post the support request embed in that server's configured channel. The button opens a player-tag and issue questionnaire; requests go to the staff review channel. Admins, recruiters, and co-leaders can accept a request, opening a private ticket in the support category. Closing it posts a transcript link in the support archive channel and deletes the ticket. The bot needs access to those channels, permission to manage ticket channels, and access to the transcript bucket. If an acceptance fails after it is claimed, an admin must investigate any partially created channel and the `supportRequest#` record before retrying.
