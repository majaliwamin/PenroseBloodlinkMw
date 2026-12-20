-- Rename only obsolete system-generated model/name/title values, preserving other user
-- content, record IDs, revisions, configuration snapshots and historical audit records.
UPDATE aircraft
SET model = 'Penrose BloodlinkMw (demo carrier)'
WHERE lower(trim(model)) IN (
  'medilift x2 (demo carrier)', 'medlift x2 (demo carrier)',
  'penrose medilift x2 (demo carrier)', 'penrose medlift x2 (demo carrier)'
);
UPDATE aircraft
SET model = 'Penrose BloodlinkMw'
WHERE lower(trim(model)) IN ('medilift x2','medlift x2','penrose medilift x2','penrose medlift x2');
UPDATE aircraft
SET name = 'Penrose BloodlinkMw'
WHERE lower(trim(name)) IN ('medilift x2','medlift x2','penrose medilift x2','penrose medlift x2');
UPDATE garage_revisions
SET title = 'Penrose BloodlinkMw study'
WHERE lower(trim(title)) IN (
 'medilift x2 study','medlift x2 study','penrose medilift x2 study','penrose medlift x2 study'
);
UPDATE garage_revisions
SET title = 'Penrose BloodlinkMw'
WHERE lower(trim(title)) IN ('medilift x2','medlift x2','penrose medilift x2','penrose medlift x2');
