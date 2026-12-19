CREATE TABLE garage_revisions (
    project TEXT NOT NULL,
    revision INTEGER NOT NULL,
    aircraft TEXT NOT NULL,
    author TEXT NOT NULL,
    saved TEXT NOT NULL,
    title TEXT NOT NULL,
    snapshot TEXT NOT NULL,
    PRIMARY KEY (project, revision)
);
