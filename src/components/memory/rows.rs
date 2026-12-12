//! Row plumbing for the index: the column list, reading a row, and inserting one with its `FTS5` entry.

use rusqlite::{Connection, Row, params};

use super::{
    normalize::fold,
    types::{MemoryRow, NewRow},
};

pub(super) const COLS: &str = "id,scope,dept,kind,title,slug,body,why,how,source,importance,pinned,uses,last_used,valid_from,valid_to,superseded_by,hash";

pub(super) fn from_row(r: &Row<'_>) -> rusqlite::Result<MemoryRow> {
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

pub(super) fn insert_row(conn: &Connection, r: &NewRow) -> rusqlite::Result<i64> {
    conn.execute(
        "INSERT INTO memory (scope,dept,kind,title,slug,body,why,how,source,importance,pinned,uses,last_used,valid_from,valid_to,hash) \
         VALUES (?1,?2,?3,?4,?5,?6,?7,?8,?9,?10,?11,?12,?13,?14,?15,?16)",
        params![r.scope, r.dept, r.kind, r.title, r.slug, r.body, r.why, r.how, r.source, r.importance, r.pinned, r.uses, r.last_used, r.valid_from, r.valid_to, r.hash],
    )?;
    let id = conn.last_insert_rowid();
    conn.execute("INSERT INTO memory_fts (rowid,title,body) VALUES (?1,?2,?3)", params![id, fold(&r.title), fold(&r.body)])?;
    Ok(id)
}
