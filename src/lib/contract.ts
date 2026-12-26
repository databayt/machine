/**
 * The machine ↔ kun.databayt.org contract — one source for the server (`src/app/api/machine/*`), the
 * menu UI and the Rust `network`/`tasks` features (which mirror these shapes with serde; keep them in
 * step). Machines never talk to each other: every machine talks to kun.databayt.org and GitHub
 * (content/docs/interconnection.mdx). Every call carries `Authorization: Bearer <machine token>`; the
 * token belongs to one kun login (machines/<login>.json), and the server answers only for that login.
 *
 * A task is a GitHub issue in a databayt repo with a `dept:<department>` label, the sprint as its
 * milestone, a `P0`–`P3` priority label, and an optional kun block in its body:
 *   <!-- kun: repos=hogwarts,kun; items=skill:proposal,skill:pricing; after=hogwarts#40,#41 -->
 * Who holds a task is the `holder:<login>` label (works for people with no GitHub account); its state
 * is `status:in-progress` / `status:review`, and closed = done (only the CEO closes).
 */
export * from "./contract-base.ts";
export * from "./contract-tasks.ts";
export * from "./contract-heartbeat.ts";
export * from "./contract-team.ts";
export * from "./contract-pool.ts";
export * from "./contract-notes.ts";
export * from "./contract-front.ts";
export * from "./contract-image.ts";
export * from "./contract-films.ts";
export * from "./contract-delivery.ts";
