-- HelloNeko Memory Lab / format 1. One local vault per trust boundary.
PRAGMA foreign_keys=ON;
BEGIN IMMEDIATE;
CREATE TABLE IF NOT EXISTS revision(
  seq INTEGER PRIMARY KEY, event TEXT NOT NULL UNIQUE, fingerprint TEXT NOT NULL,
  layer TEXT NOT NULL CHECK(layer IN ('craft','rework','taste','desk')),
  subject TEXT NOT NULL, feature TEXT NOT NULL,
  scope TEXT NOT NULL CHECK(scope IN ('unit','character','project','style','profile')),
  target TEXT NOT NULL, prev INTEGER UNIQUE REFERENCES revision(seq),
  kind TEXT NOT NULL CHECK(kind IN ('put','revoke')),
  body TEXT NOT NULL, evidence TEXT NOT NULL, recorded TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now')),
  CHECK(length(evidence)=64), CHECK(length(body) BETWEEN 1 AND 4096)
) STRICT;
CREATE INDEX IF NOT EXISTS by_scope ON revision(layer,subject,scope,target,feature,seq DESC);
CREATE TABLE IF NOT EXISTS head(
  layer TEXT NOT NULL, subject TEXT NOT NULL, feature TEXT NOT NULL,
  scope TEXT NOT NULL, target TEXT NOT NULL, seq INTEGER NOT NULL UNIQUE REFERENCES revision(seq),
  PRIMARY KEY(layer,subject,feature,scope,target)
) STRICT;
CREATE TRIGGER IF NOT EXISTS no_edit BEFORE UPDATE ON revision
BEGIN SELECT RAISE(ABORT,'append revisions only'); END;
CREATE TRIGGER IF NOT EXISTS no_delete BEFORE DELETE ON revision
BEGIN SELECT RAISE(ABORT,'use revoke'); END;
CREATE TABLE IF NOT EXISTS snapshot(
  checkpoint INTEGER PRIMARY KEY, run TEXT NOT NULL,
  parent INTEGER REFERENCES snapshot(checkpoint), watermark INTEGER NOT NULL,
  state_hash TEXT NOT NULL CHECK(length(state_hash)=64),
  recorded TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now'))
) STRICT;
CREATE TABLE IF NOT EXISTS pin(
  checkpoint INTEGER NOT NULL REFERENCES snapshot(checkpoint),
  seq INTEGER NOT NULL REFERENCES revision(seq), PRIMARY KEY(checkpoint,seq)
) STRICT;
CREATE TABLE IF NOT EXISTS branch(
  run TEXT PRIMARY KEY, tip INTEGER NOT NULL REFERENCES snapshot(checkpoint)
) STRICT;
CREATE TABLE IF NOT EXISTS effect(
  action TEXT PRIMARY KEY, digest TEXT NOT NULL,
  status TEXT NOT NULL CHECK(status IN ('pending','unknown','done','cancelled'))
) STRICT;
CREATE TABLE IF NOT EXISTS hold(
  id INTEGER PRIMARY KEY CHECK(id=1), stopped INTEGER NOT NULL CHECK(stopped IN(0,1))
) STRICT;
INSERT OR IGNORE INTO hold VALUES(1,0);
PRAGMA user_version=1;
COMMIT;