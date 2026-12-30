# The backup and the restore

A backup is one file that holds every draft of the account, locked with a password you choose. It is the copy to keep when a machine is replaced.

## Making a backup

Open "Backup" from the list of views. The first panel is headed "Export a backup", with the line "Save every draft to one encrypted file, so a cleared browser cannot lose your work.".

1. Type a password in "Password".
2. Type it again in "Confirm password".
3. Press "Export backup".
4. Press "Download backup".

The password needs at least ten characters. Two that differ give "The two passwords do not match.".

The file name starts with arzi-backup and ends with .arzi.json. Keep it anywhere you keep important papers. It leaves your browser as it is, so the office does not receive it.

The line under the buttons says the one thing that matters: "Keep the password somewhere safe. Without it the file cannot be opened.".

## What is in the backup

Every draft of the account: the parties, the facts, the answers, the sections, the annexures and the metadata. The file also holds your registry defect checks and your report order.

It is not in the backup: the text of a judgment, the Word files you downloaded and the password itself.

## Opening a backup on another device

Sign in on the new device, open "Backup" and go to the panel headed "Import a backup".

1. Choose the file in "Backup file".
2. Type the password in "Backup password".
3. Press "Import backup". The panel names the file and asks before anything is added.
4. Press "Yes, add these drafts", or "Cancel" to leave everything as it is.

A draft that is the same on both sides is left alone. So is a draft with a newer save on this device. A draft with a newer save in the backup is brought up to date. A draft changed in both places is kept twice, the second time as a copy, so no work is lost.

A draft you deleted after the backup was made comes back. A draft that the backup holds as deleted is removed here unless this device has a newer change to it and the panel names each one removed.

The panel then says how many drafts it wrote, such as "Imported 2 drafts.". A draft left alone is not counted. "Imported 0 drafts." with "Nothing on this device was changed: each draft in this backup is already here or older than the draft on this device." means the file held no newer draft.

The registry defect checks and the order of law reports in the backup replace those on this device. When that changes something, a line at the top of the screen says "Your registry defect checks were taken from the backup." or "The order of law reports was taken from the backup.".

If a draft in the backup has no paper size, the draft already on this device keeps the size it has. When neither the backup nor this device has a size, the draft is restored on A4 and the panel says "No paper size was saved for {titles}, so A4 was used. You can change the paper size on the Check and download stage.".

The messages you may see are these.

- "Wrong password. Check the password and try again. If the password is right, the file may be damaged, so try another copy of the backup.".
- "That file is not an Arzi backup. Choose a backup file and try again.".
- "This backup file is damaged or incomplete. The drafts on this device are unchanged. Try another copy of the backup." when the file is cut off.
- "This backup was made by a newer version of Arzi. Update the app and try again.".
- "The backup could not be imported. Check the file and the password.".
- "Choose a backup file first." and "Enter the backup password.".
- "The backup could not be prepared. Try again." when the export fails.

A restore that could not save every draft says "The backup was restored only in part: not every draft could be saved. The rest are on this device.". Take a fresh backup, then import again.

## Keeping the browser from clearing the drafts

The last panel is headed "Storage". A browser under pressure may clear what a site has stored and a backup is the answer either way.

Press "Request persistent storage" and the panel says where you stand.

- "Storage is protected. The browser will not clear your drafts to free space.".
- "The browser can clear your drafts when space runs low. Ask it to keep them, and export a backup now and then.".
- "This browser cannot protect storage from cleanup. Export a backup regularly.".
- "The browser has not said yet whether it will keep your drafts. You can ask it to keep them.".

## How often

Take one backup a week and one before any step you would not want to repeat: clearing a browser, changing a machine, handing a device to someone else.

A backup file with no password is not something the app can produce. That is the point of it and it is also the reason to keep the password where two people you trust can find it.

Next: [the monthly limits](14-monthly-limits.md).
