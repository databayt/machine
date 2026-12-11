//! The tool list of the memory MCP server: names, sentences and JSON schemas.

use serde_json::{Value, json};

/// One tool: its name, its sentence and its JSON schema.
pub struct Def {
    pub name: &'static str,
    pub description: &'static str,
    pub schema: Value,
}

fn def(name: &'static str, description: &'static str, props: &Value, required: &[&str]) -> Def {
    Def { name, description, schema: json!({ "type": "object", "properties": props, "required": required }) }
}

/// The tool list.
#[must_use]
pub fn tools() -> Vec<Def> {
    let path = json!({ "type": "string", "description": "A virtual path: /memories, /memories/me/<name>.md, /memories/team/<name>.md, /memories/org/<name>.md or /memories/claude/<project>/<name>.md" });
    vec![
        def("view", "List a memory folder or read one memory file (with line numbers). /memories lists the four roots.", &json!({ "path": path }), &["path"]),
        def("create", "Create a memory file under /memories/me/ (this computer) or /memories/team/ (shared with every teammate: it is read by all of them, so no secrets or private matters). The name is kebab-case (a-z, 0-9, -). Keys, tokens and passwords are refused. A fact that matches an existing one is merged into it.", &json!({ "path": path, "file_text": { "type": "string", "description": "Markdown, with optional frontmatter (name, description, type)" } }), &["path", "file_text"]),
        def("str_replace", "Replace one exact piece of text in a file under /memories/me/ or /memories/team/. old_str must occur once.", &json!({ "path": path, "old_str": { "type": "string" }, "new_str": { "type": "string" } }), &["path", "old_str", "new_str"]),
        def("insert", "Insert text after a line (0 is the top) of a file under /memories/me/ or /memories/team/.", &json!({ "path": path, "insert_line": { "type": "integer", "minimum": 0 }, "insert_text": { "type": "string" } }), &["path", "insert_line", "insert_text"]),
        def("delete", "Forget a file under /memories/me/; a file under /memories/team/ is retired (closed, kept) for everyone.", &json!({ "path": path }), &["path"]),
        def("rename", "Rename a file under /memories/me/ or /memories/team/ (both paths are in the same folder).", &json!({ "old_path": path, "new_path": path }), &["old_path", "new_path"]),
        def("recall", "Search every memory (me, team, org and Claude's) and return the best matches, best first.", &json!({ "query": { "type": "string" }, "k": { "type": "integer", "minimum": 1, "maximum": 20, "description": "How many, 8 by default" } }), &["query"]),
    ]
}
