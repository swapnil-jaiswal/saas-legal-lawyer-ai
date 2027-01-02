# Word files for the full final Word check, unpacked

The three files of L1's l1/word-fixtures (4ba85ea8), one invented paper three times, stored as their parts so no
binary document is committed. Each folder holds every entry of the zip byte for byte, and `parts.json` lists their
names in the order of the zip. The tests zip nothing: they hand the parts to the reader as the web side would.

- `arzi-original`: the file as the app's own export wrote it.
- `word-saved-unchanged`: the same file opened in Word and saved without a change.
- `word-saved-edited`: that file with tracked changes made in Word: 45,000 became 54,000, "in writing" was added,
  "reasoned" and "and asked for a hearing" were deleted, paragraph 6 of the facts was moved up by one, and one
  comment and one footnote were added.

Only the personal entries (author, last saved by, company) were replaced, by "Test User" or nothing. There are no
pictures. The XML is Word's own, so it carries Word's own namespace addresses.
