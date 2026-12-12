//! The index: `SQLite` with an `FTS5` table over the normalized title and body. The markdown files are the source of
//! truth; [`Store::reindex`] throws the tables away and builds them again from the files, keeping only what the
//! files cannot say (uses, last use, and a pin set on a read-only file).

use std::{collections::HashMap, path::{Path, PathBuf}, sync::Mutex};

use rusqlite::{Connection, OptionalExtension, Row, params};

use super::{
    MemoryError,
    files::{self, now},
    normalize::fold,
    sources::Sources,
    types::{MemoryRow, NewRow},
};

/// One writer at a time inside the process (the files and the index change together).
static LOCK: Mutex<()> = Mutex::new(());

/// Runs `f` while no other write is running.
pub fn locked<T>(f: impl FnOnce() -> T) -> T {
    let _guard = LOCK.lock().unwrap_or_else(std::sync::PoisonError::into_inner);
    f()
}

impl From<rusqlite::Error> for MemoryError {
    fn from(e: rusqlite::Error) -> Self {
        Self::Store(e.to_string())
    }
}

impl From<std::io::Error> for MemoryError {
    fn from(e: std::io::Error) -> Self {
        Self::Store(e.to_string())
    }
}

const COLS: &str = "id,scope,dept,kind,title,slug,body,why,how,source,importance,pinned,uses,last_used,valid_from,valid_to,superseded_by,hash";

fn from_row(r: &Row<'_>) -> rusqlite::Result<MemoryRow> {
    Ok(MemoryRow {
        id: r.get(0)?,
        scope: r.get(1)?,
        dept: r.get(2)?,
        kind: r.get(3)?,
        title: r.get(4)?,
        slug: r.get(5)?,
        body: r.get(6)?,
        why: r.get(7)?,
        how: r.get(8)?,
        source: r.get(9)?,
        importance: r.get(10)?,
        pinned: r.get(11)?,
        uses: r.get(12)?,
        last_used: r.get(13)?,
        valid_from: r.get(14)?,
        valid_to: r.get(15)?,
        superseded_by: r.get(16)?,
        hash: r.get(17)?,
    })
}

fn insert_row(conn: &Connection, r: &NewRow) -> rusqlite::Result<i64> {
    conn.execute(
        "INSERT INTO memory (scope,dept,kind,title,slug,body,why,how,source,importance,pinned,uses,last_used,valid_from,valid_to,hash) \
         VALUES (?1,?2,?3,?4,?5,?6,?7,?8,?9,?10,?11,?12,?13,?14,?15,?16)",
        params![r.scope, r.dept, r.kind, r.title, r.slug, r.body, r.why, r.how, r.source, r.importance, r.pinned, r.uses, r.last_used, r.valid_from, r.valid_to, r.hash],
    )?;
    let id = conn.last_insert_rowid();
    conn.execute("INSERT INTO memory_fts (rowid,title,body) VALUES (?1,?2,?3)", params![id, fold(&r.title), fold(&r.body)])?;
    Ok(id)
}

/// The `SQLite` file and its tables.
pub struct Store {
    conn: Connection,
}

impl Store {
    /// Opens (and creates) `<root>/index.sqlite`.
    ///
    /// # Errors
    /// When the folder or the database cannot be made, or `SQLite` was built without `FTS5`.
    pub fn open(root: &Path) -> Result<Self, MemoryError> {
        std::fs::create_dir_all(root)?;
        Self::from_conn(Connection::open(root.join("index.sqlite"))?)
    }

    fn from_conn(conn: Connection) -> Result<Self, MemoryError> {
        conn.busy_timeout(std::time::Duration::from_secs(3))?;
        conn.execute_batch(
            "CREATE TABLE IF NOT EXISTS memory (
               id INTEGER PRIMARY KEY AUTOINCREMENT, scope TEXT NOT NULL, dept TEXT, kind TEXT NOT NULL,
               title TEXT NOT NULL, slug TEXT NOT NULL, body TEXT NOT NULL, why TEXT, how TEXT, source TEXT,
               importance INTEGER NOT NULL DEFAULT 3, pinned INTEGER NOT NULL DEFAULT 0, uses INTEGER NOT NULL DEFAULT 0,
               last_used INTEGER, valid_from INTEGER NOT NULL, valid_to INTEGER, superseded_by INTEGER, hash TEXT NOT NULL);
             CREATE INDEX IF NOT EXISTS memory_slug ON memory (scope, slug);
             CREATE INDEX IF NOT EXISTS memory_hash ON memory (hash);
             CREATE TABLE IF NOT EXISTS episode (id INTEGER PRIMARY KEY AUTOINCREMENT, session TEXT NOT NULL, summary TEXT NOT NULL, ts INTEGER NOT NULL);
             CREATE VIRTUAL TABLE IF NOT EXISTS memory_fts USING fts5(title, body, tokenize = 'unicode61 remove_diacritics 2');",
        )?;
        Ok(Self { conn })
    }

    /// An in-memory index (tests).
    ///
    /// # Errors
    /// When `SQLite` was built without `FTS5`.
    pub fn in_memory() -> Result<Self, MemoryError> {
        Self::from_conn(Connection::open_in_memory()?)
    }

    /// Throws the rows away and reads every file again. Returns how many rows there are now.
    ///
    /// # Errors
    /// On a database error. An unreadable file is skipped.
    pub fn reindex(&mut self, src: &Sources) -> Result<usize, MemoryError> {
        let carry: HashMap<String, (bool, u32, Option<i64>)> = {
            let mut st = self.conn.prepare("SELECT source,pinned,uses,last_used FROM memory WHERE source IS NOT NULL")?;
            st.query_map([], |r| Ok((r.get::<_, String>(0)?, (r.get(1)?, r.get(2)?, r.get(3)?))))?.filter_map(Result::ok).collect()
        };
        let tx = self.conn.transaction()?;
        tx.execute_batch("DELETE FROM memory; DELETE FROM memory_fts; DELETE FROM sqlite_sequence WHERE name = 'memory';")?;
        let mut folders: Vec<(&str, &Path)> = vec![("me", &src.me)];
        folders.extend(src.imports.iter().map(|p| ("me", p.as_path())));
        folders.extend(src.team.iter().map(|p| ("team", p.as_path())));
        folders.extend(src.org.iter().map(|p| ("org", p.as_path())));
        let mut count = 0;
        // Single files and the drop folder: read only, each file one fact or one fact per `##` section.
        let mut loose: Vec<PathBuf> = src.import_files.clone();
        loose.extend(src.drop.iter().flat_map(|d| files::scan(d)));
        for file in loose {
            for mut row in files::parse_loose(&file, "me") {
                if let Some((pinned, uses, last)) = row.source.as_ref().and_then(|s| carry.get(s)) {
                    row.pinned |= *pinned;
                    row.uses = *uses;
                    row.last_used = *last;
                }
                insert_row(&tx, &row)?;
                count += 1;
            }
        }
        let mut replaced: Vec<(i64, String, String)> = Vec::new();
        for (scope, dir) in folders {
            for file in files::scan(dir) {
                // A conflict copy of a team fact is the sync keeping two edits apart, not a second fact.
                if scope == "team" && file.file_name().is_some_and(|n| crate::notes::store::is_conflict(&n.to_string_lossy())) {
                    continue;
                }
                let Some(mut row) = files::parse(&file, scope) else { continue };
                if let Some((pinned, uses, last)) = row.source.as_ref().and_then(|s| carry.get(s)) {
                    row.pinned |= *pinned;
                    row.uses = *uses;
                    row.last_used = *last;
                }
                let slug = row.superseded_slug.clone();
                let id = insert_row(&tx, &row)?;
                if let Some(by) = slug {
                    replaced.push((id, scope.to_owned(), by));
                }
                count += 1;
            }
        }
        for (id, scope, by) in replaced {
            tx.execute(
                "UPDATE memory SET superseded_by = (SELECT id FROM memory WHERE scope = ?1 AND slug = ?2 AND valid_to IS NULL ORDER BY id DESC LIMIT 1) WHERE id = ?3",
                params![scope, by, id],
            )?;
        }
        tx.commit()?;
        Ok(count)
    }

    /// Reads one file and adds its row.
    ///
    /// # Errors
    /// When the file has no text, or on a database error.
    pub fn index_file(&self, path: &Path, scope: &str) -> Result<i64, MemoryError> {
        let row = files::parse(path, scope).ok_or(MemoryError::Invalid("that file has no text"))?;
        Ok(insert_row(&self.conn, &row)?)
    }

    /// Reads a row's file again (after an append), keeping its uses and pin.
    ///
    /// # Errors
    /// When the file has no text, or on a database error.
    pub fn reload(&self, id: i64) -> Result<(), MemoryError> {
        let old = self.row(id)?.ok_or(MemoryError::Invalid("that memory is not there"))?;
        let path = old.source.as_deref().ok_or(MemoryError::Invalid("that memory has no file"))?;
        let new = files::parse(Path::new(path), &old.scope).ok_or(MemoryError::Invalid("that file has no text"))?;
        self.conn.execute(
            "UPDATE memory SET title=?1, body=?2, why=?3, how=?4, kind=?5, dept=?6, importance=?7, hash=?8 WHERE id=?9",
            params![new.title, new.body, new.why, new.how, new.kind, new.dept, new.importance, new.hash, id],
        )?;
        self.conn.execute("DELETE FROM memory_fts WHERE rowid = ?1", [id])?;
        self.conn.execute("INSERT INTO memory_fts (rowid,title,body) VALUES (?1,?2,?3)", params![id, fold(&new.title), fold(&new.body)])?;
        Ok(())
    }

    /// One row by id.
    ///
    /// # Errors
    /// On a database error.
    pub fn row(&self, id: i64) -> Result<Option<MemoryRow>, MemoryError> {
        Ok(self.conn.query_row(&format!("SELECT {COLS} FROM memory WHERE id = ?1"), [id], from_row).optional()?)
    }

    /// Rows of one scope (all when `None`), newest first. Closed rows are left out unless `closed`.
    ///
    /// # Errors
    /// On a database error.
    pub fn list(&self, scope: Option<&str>, closed: bool) -> Result<Vec<MemoryRow>, MemoryError> {
        let sql = format!("SELECT {COLS} FROM memory WHERE (?1 IS NULL OR scope = ?1) AND (?2 OR valid_to IS NULL) ORDER BY pinned DESC, valid_from DESC, id DESC");
        let mut st = self.conn.prepare(&sql)?;
        Ok(st.query_map(params![scope, closed], from_row)?.collect::<Result<_, _>>()?)
    }

    /// The open row of a scope with this slug.
    ///
    /// # Errors
    /// On a database error.
    pub fn by_slug(&self, scope: &str, slug: &str) -> Result<Option<MemoryRow>, MemoryError> {
        let sql = format!("SELECT {COLS} FROM memory WHERE scope = ?1 AND slug = ?2 AND valid_to IS NULL ORDER BY id DESC LIMIT 1");
        Ok(self.conn.query_row(&sql, params![scope, slug], from_row).optional()?)
    }

    /// An open row with this content hash, in any scope.
    ///
    /// # Errors
    /// On a database error.
    pub fn by_hash(&self, hash: &str) -> Result<Option<MemoryRow>, MemoryError> {
        let sql = format!("SELECT {COLS} FROM memory WHERE hash = ?1 AND valid_to IS NULL LIMIT 1");
        Ok(self.conn.query_row(&sql, [hash], from_row).optional()?)
    }

    /// `FTS5` matches, best first, as `(id, bm25)`; bm25 is negative, more negative is a better match. `expr` must be a
    /// MATCH expression made of quoted terms (see `recall::match_expr`). The title weighs three times the body.
    ///
    /// # Errors
    /// On a database error.
    pub fn search(&self, expr: &str, limit: usize) -> Result<Vec<(i64, f64)>, MemoryError> {
        let mut st = self.conn.prepare(
            "SELECT rowid, bm25(memory_fts, 3.0, 1.0) AS rank FROM memory_fts WHERE memory_fts MATCH ?1 ORDER BY rank LIMIT ?2",
        )?;
        let limit = i64::try_from(limit).unwrap_or(50);
        Ok(st.query_map(params![expr, limit], |r| Ok((r.get(0)?, r.get(1)?)))?.collect::<Result<_, _>>()?)
    }

    /// Adds one to `uses` and stamps `last_used`.
    ///
    /// # Errors
    /// On a database error.
    pub fn bump(&self, ids: &[i64], at: i64) -> Result<(), MemoryError> {
        for id in ids {
            self.conn.execute("UPDATE memory SET uses = uses + 1, last_used = ?2 WHERE id = ?1", params![id, at])?;
        }
        Ok(())
    }

    /// Pins or unpins a row (the file is the caller's to change).
    ///
    /// # Errors
    /// On a database error.
    pub fn set_pinned(&self, id: i64, pinned: bool) -> Result<(), MemoryError> {
        self.conn.execute("UPDATE memory SET pinned = ?2 WHERE id = ?1", params![id, pinned])?;
        Ok(())
    }

    /// Closes a row: it is no longer recalled. `by` is the row that took its place.
    ///
    /// # Errors
    /// On a database error.
    pub fn close(&self, id: i64, at: i64, by: Option<i64>, source: Option<&str>) -> Result<(), MemoryError> {
        self.conn.execute("UPDATE memory SET valid_to = ?2, superseded_by = ?3, source = COALESCE(?4, source) WHERE id = ?1", params![id, at, by, source])?;
        Ok(())
    }

    /// Removes a row and its index entry.
    ///
    /// # Errors
    /// On a database error.
    pub fn delete(&self, id: i64) -> Result<(), MemoryError> {
        self.conn.execute("DELETE FROM memory WHERE id = ?1", [id])?;
        self.conn.execute("DELETE FROM memory_fts WHERE rowid = ?1", [id])?;
        Ok(())
    }

    /// How many rows there are, closed ones included.
    ///
    /// # Errors
    /// On a database error.
    pub fn count(&self) -> Result<usize, MemoryError> {
        let n: i64 = self.conn.query_row("SELECT COUNT(*) FROM memory", [], |r| r.get(0))?;
        Ok(usize::try_from(n).unwrap_or(0))
    }

    /// Notes one chat's summary (the sleep pass reads these later).
    ///
    /// # Errors
    /// On a database error.
    pub fn add_episode(&self, session: &str, summary: &str) -> Result<i64, MemoryError> {
        self.conn.execute("INSERT INTO episode (session,summary,ts) VALUES (?1,?2,?3)", params![session, summary, now()])?;
        Ok(self.conn.last_insert_rowid())
    }
}

#[cfg(test)]
#[path = "store_test.rs"]
mod tests;
