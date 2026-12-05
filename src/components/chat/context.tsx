"use client";

import { useCallback, useEffect, useState } from "react";
import { BoxIcon, CheckIcon, ChevronDownIcon, CloudIcon, ListTreeIcon, LoaderIcon, SearchIcon } from "lucide-react";

import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";
import { cn } from "@/lib/utils";
import { onReposFresh } from "@/lib/fresh";
import type { Locale } from "@/components/local/config";
import { copy as menuCopy } from "../menu/config";
import { loadRepos } from "../menu/data";
import { cloneRepo } from "../repos/actions";
import { useDepartment } from "../menu/use-department";
import { getProfile, type MachineProfile } from "../profile/actions";
import { loadSettings, saveSettings } from "../settings/actions";
import type { DeptHealth } from "../pack/health";
import { listBlocks, repoMenu } from "./actions";
import { tr } from "./config";
import { DepartmentSelect, row, trigger } from "./department-select";
import { filterRepos, pickRepo, repoLabel } from "./repos";
import type { BlockEntry, RepoEntry } from "./types";

const remembered = (key: string): string => {
  try {
    return localStorage.getItem(key) ?? "";
  } catch {
    return "";
  }
};
const remember = (key: string, value: string) => {
  try {
    if (value) localStorage.setItem(key, value);
    else localStorage.removeItem(key);
  } catch {
    // private mode: the pick lasts until the page closes
  }
};

const COPY = {
  allOf: { en: "All of {dept}", ar: "كل {dept}" },
  sub: { en: "Sub-department", ar: "القسم الفرعي" },
  block: { en: "Block", ar: "الكتلة" },
  wholeRepo: { en: "Whole repo", ar: "المستودع كله" },
  searchBlocks: { en: "Search blocks", ar: "ابحث في الكتل" },
};

/**
 * The working context of a run: the department (from Settings) and the repository, remembered per
 * department in `settings.repo_by_department`. The repository menu is one fixed list of databayt repos,
 * hogwarts first and the default (`chat/repo_menu.rs`). One that is not cloned here is cloned from
 * github.com/databayt when picked.
 */
export function useWorkingContext(enabled: boolean): {
  profile: MachineProfile | null;
  dept: string;
  chooseDept: (name: string) => Promise<boolean>;
  repos: readonly RepoEntry[];
  local: Set<string> | null;
  repo: string;
  setRepo: (repo: string) => Promise<void>;
  /** The sub-department picked under the department; "" = the whole department. */
  sub: string;
  setSub: (sub: string) => void;
  /** The repo's blocks (kun's index); empty outside the app or when the repo has none. */
  blocks: BlockEntry[];
  /** The block picked in the repo; "" = the whole repo. */
  block: string;
  setBlock: (block: string) => void;
} {
  const [profile, setProfile] = useState<MachineProfile | null>(null);
  const [local, setLocal] = useState<Set<string> | null>(null);
  const [saved, setSaved] = useState<Record<string, string>>({});
  const { dept, choose } = useDepartment();
  const [repos, setRepos] = useState<readonly RepoEntry[]>([]);

  const readLocal = useCallback(
    () => loadRepos().then((rows) => setLocal(new Set(rows.filter((r) => r.local).map((r) => r.name)))),
    [],
  );

  useEffect(() => {
    if (!enabled) return;
    getProfile().then(setProfile).catch(() => setProfile(null));
    void readLocal();
    const offRepos = onReposFresh({}, (rows) => setLocal(new Set(rows.filter((r) => r.local).map((r) => r.name))));
    loadSettings().then((s) => s && setSaved(s.repo_by_department)).catch(() => {});
    return offRepos;
  }, [enabled, readLocal]);

  // The menu follows the department (and the profile, which loads with the page).
  useEffect(() => {
    if (!enabled || !dept) return;
    let live = true;
    void repoMenu(dept)
      .then((m) => live && setRepos(m))
      .catch(() => live && setRepos([]));
    return () => {
      live = false;
    };
  }, [enabled, dept, profile]);

  const repo = pickRepo(saved[dept], repos);

  const setRepo = useCallback(
    async (next: string) => {
      if (local && !local.has(next)) {
        await cloneRepo(next);
        await readLocal();
      }
      setSaved((all) => ({ ...all, [dept]: next }));
      const now = await loadSettings();
      if (!now) return;
      await saveSettings({ ...now, repo_by_department: { ...now.repo_by_department, [dept]: next } }).catch(() => {});
    },
    [dept, local, readLocal],
  );

  // Sub-department and block: remembered per department / repo, default none (the whole department / repo).
  const [sub, setSubState] = useState("");
  const [blocks, setBlocks] = useState<BlockEntry[]>([]);
  const [block, setBlockState] = useState("");

  const subs = profile?.departments.find((d) => d.name === dept)?.subs;
  useEffect(() => {
    const saved = remembered(`kun.sub.${dept}`);
    setSubState(saved && subs?.some((x) => x.name === saved) ? saved : "");
  }, [dept, subs]);

  useEffect(() => {
    if (!enabled || !repo) {
      setBlocks([]);
      setBlockState("");
      return;
    }
    let live = true;
    void listBlocks(repo)
      .then((list) => {
        if (!live) return;
        setBlocks(list);
        const saved = remembered(`kun.block.${repo}`);
        setBlockState(saved && list.some((b) => b.name === saved) ? saved : "");
      })
      .catch(() => {
        if (!live) return;
        setBlocks([]);
        setBlockState("");
      });
    return () => {
      live = false;
    };
  }, [enabled, repo]);

  const setSub = useCallback(
    (next: string) => {
      setSubState(next);
      remember(`kun.sub.${dept}`, next);
    },
    [dept],
  );
  const setBlock = useCallback(
    (next: string) => {
      setBlockState(next);
      remember(`kun.block.${repo}`, next);
    },
    [repo],
  );

  return { profile, dept, chooseDept: choose, repos, local, repo, setRepo, sub, setSub, blocks, block, setBlock };
}

/** GitHub's repo mark (octicon `repo`), as the hogwarts profile uses it. */
function RepoIcon({ className }: { className?: string }) {
  return (
    <svg aria-hidden="true" viewBox="0 0 16 16" fill="currentColor" className={className}>
      <path d="M2 2.5A2.5 2.5 0 0 1 4.5 0h8.75a.75.75 0 0 1 .75.75v12.5a.75.75 0 0 1-.75.75h-2.5a.75.75 0 0 1 0-1.5h1.75v-2h-8a1 1 0 0 0-.714 1.7.75.75 0 1 1-1.072 1.05A2.495 2.495 0 0 1 2 11.5Zm10.5-1h-8a1 1 0 0 0-1 1v6.708A2.486 2.486 0 0 1 4.5 9h8ZM5 12.25a.25.25 0 0 1 .25-.25h3.5a.25.25 0 0 1 .25.25v3.25a.25.25 0 0 1-.4.2l-1.45-1.087a.249.249 0 0 0-.3 0L5.4 15.7a.25.25 0 0 1-.4-.2Z" />
    </svg>
  );
}

/** `▣ Department ▾   ▤ Repository ▾`: two selects under the composer, each opening its own menu. */
export function ContextLine({
  lang,
  profile,
  dept,
  onDept,
  repos,
  local,
  repo,
  onRepo,
  sub = "",
  onSub,
  blocks = [],
  block = "",
  onBlock,
  health,
  onAsk,
  disabled,
}: {
  lang: Locale;
  profile: MachineProfile | null;
  dept: string;
  onDept: (name: string) => void;
  repos: readonly RepoEntry[];
  /** The repos cloned here; null while unknown. */
  local: Set<string> | null;
  repo: string;
  onRepo: (repo: string) => Promise<void>;
  /** The picked sub-department ("" = all of the department) and its setter. */
  sub?: string;
  onSub?: (sub: string) => void;
  /** The repo's blocks, the picked one ("" = the whole repo) and its setter. */
  blocks?: readonly BlockEntry[];
  block?: string;
  onBlock?: (block: string) => void;
  /** The department's health light; hidden when its pack declares none. */
  health?: DeptHealth;
  /** Sends a prompt to the agent (the home suggestions' path). */
  onAsk?: (prompt: string) => void;
  disabled?: boolean;
}) {
  const isAr = lang === "ar";
  const t = tr(isAr);
  const [repoOpen, setRepoOpen] = useState(false);
  const [query, setQuery] = useState("");
  const [cloning, setCloning] = useState<string | null>(null);
  const [subOpen, setSubOpen] = useState(false);
  const [blockOpen, setBlockOpen] = useState(false);
  const [blockQuery, setBlockQuery] = useState("");
  const departments = profile?.departments ?? [];
  const current = departments.find((d) => d.name === dept);
  if (!current) return null;
  const others = filterRepos(repos, repo, query);
  const shownRepo = repos.find((e) => e.name === repo);
  const pick = (r: string) => {
    setRepoOpen(false);
    setQuery("");
    setCloning(local && !local.has(r) ? r : null);
    onRepo(r)
      .catch(() => {})
      .finally(() => setCloning(null));
  };
  const subs = current.subs ?? [];
  const subTitle = (x: { title: string; title_ar: string | null }) => (isAr && x.title_ar) || x.title;
  const deptTitle = (isAr && current.title_ar) || current.title;
  const shownSub = subs.find((x) => x.name === sub);
  const bq = blockQuery.trim().toLowerCase();
  const shownBlocks = blocks.filter((b) => !bq || b.name.toLowerCase().includes(bq));
  const pickBlock = (b: string) => {
    setBlockOpen(false);
    setBlockQuery("");
    onBlock?.(b);
  };
  const remote = (r: string) => local !== null && !local.has(r);

  return (
    <div className="mt-2 flex min-w-0 items-center gap-2 px-1.5 text-sm text-foreground/80">
      <DepartmentSelect
        isAr={isAr}
        options={departments.map((d) => ({ name: d.name, title: { en: d.title, ar: d.title_ar || d.title } }))}
        value={dept}
        onChange={onDept}
        disabled={disabled}
      />

      {subs.length > 0 && onSub && (
        <Popover open={subOpen} onOpenChange={setSubOpen}>
          <PopoverTrigger asChild>
            <button type="button" disabled={disabled} aria-label={t(COPY.sub)} className={trigger}>
              <ListTreeIcon className="size-4 shrink-0" aria-hidden />
              <span className="truncate">{shownSub ? subTitle(shownSub) : t(COPY.allOf).replace("{dept}", deptTitle)}</span>
              <ChevronDownIcon className="size-3.5 shrink-0 text-muted-foreground" aria-hidden />
            </button>
          </PopoverTrigger>
          <PopoverContent side="bottom" align="start" dir={isAr ? "rtl" : "ltr"} className="w-64 max-w-[calc(100vw-2rem)] rounded-2xl p-1.5">
            <ul>
              {[{ name: "", label: t(COPY.allOf).replace("{dept}", deptTitle) }, ...subs.map((x) => ({ name: x.name, label: subTitle(x) }))].map((x) => (
                <li key={x.name || "all"}>
                  <button
                    type="button"
                    onClick={() => {
                      setSubOpen(false);
                      onSub(x.name);
                    }}
                    className={row}
                  >
                    <ListTreeIcon className="size-4 shrink-0 text-muted-foreground" aria-hidden />
                    <span className="flex-1 truncate">{x.label}</span>
                    {x.name === sub && <CheckIcon className="size-4 shrink-0" aria-hidden />}
                  </button>
                </li>
              ))}
            </ul>
          </PopoverContent>
        </Popover>
      )}

      {repos.length > 0 && (
      <Popover
        open={repoOpen}
        onOpenChange={(o) => {
          setRepoOpen(o);
          if (!o) setQuery("");
        }}
      >
        <PopoverTrigger asChild>
          <button type="button" disabled={disabled || cloning !== null} aria-label={t(menuCopy.repository)} className={trigger}>
            {cloning ? (
              <LoaderIcon className="size-4 shrink-0 animate-spin" aria-hidden />
            ) : (
              <RepoIcon className="size-4 shrink-0" />
            )}
            <span dir="ltr" className="truncate">{cloning ?? (shownRepo ? repoLabel(shownRepo) : repo)}</span>
            <ChevronDownIcon className="size-3.5 shrink-0 text-muted-foreground" aria-hidden />
          </button>
        </PopoverTrigger>
        <PopoverContent side="bottom" align="start" dir={isAr ? "rtl" : "ltr"} className="w-80 max-w-[calc(100vw-2rem)] rounded-2xl p-1.5">
          <label className="flex items-center gap-2 rounded-lg border border-border px-2.5 py-1.5 focus-within:border-foreground/40">
            <SearchIcon className="size-4 shrink-0 text-muted-foreground" aria-hidden />
            <input
              autoFocus
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === "Enter" && others[0]) pick(others[0].name);
              }}
              placeholder={t(menuCopy.searchRepos)}
              className="min-w-0 flex-1 bg-transparent text-sm outline-none placeholder:text-muted-foreground"
            />
          </label>
          <div className="mt-1.5 flex items-center gap-2.5 rounded-lg bg-muted px-2.5 py-1.5 text-sm">
            <RepoIcon className="size-4 shrink-0 text-muted-foreground" />
            <span dir="ltr" className="flex-1 truncate">{shownRepo ? repoLabel(shownRepo) : repo}</span>
            <CheckIcon className="size-4 shrink-0" aria-hidden />
          </div>
          {others.length > 0 && (
            <ul className="mt-1.5 max-h-64 overflow-y-auto border-t border-border/60 pt-1.5">
              {others.map((e) => (
                <li key={e.name}>
                  <button type="button" onClick={() => pick(e.name)} className={row}>
                    <RepoIcon className="size-4 shrink-0 text-muted-foreground" />
                    <span dir="ltr" className="flex-1 truncate">{repoLabel(e)}</span>
                    {remote(e.name) && (
                      <CloudIcon className="size-4 shrink-0 text-muted-foreground" aria-label={t(menuCopy.notCloned)} />
                    )}
                  </button>
                </li>
              ))}
            </ul>
          )}
        </PopoverContent>
      </Popover>
      )}

      {repos.length > 0 && blocks.length > 0 && onBlock && (
        <Popover
          open={blockOpen}
          onOpenChange={(o) => {
            setBlockOpen(o);
            if (!o) setBlockQuery("");
          }}
        >
          <PopoverTrigger asChild>
            <button type="button" disabled={disabled} aria-label={t(COPY.block)} className={trigger}>
              <BoxIcon className="size-4 shrink-0" aria-hidden />
              <span dir="ltr" className="truncate">{block || t(COPY.wholeRepo)}</span>
              <ChevronDownIcon className="size-3.5 shrink-0 text-muted-foreground" aria-hidden />
            </button>
          </PopoverTrigger>
          <PopoverContent side="bottom" align="start" dir={isAr ? "rtl" : "ltr"} className="w-72 max-w-[calc(100vw-2rem)] rounded-2xl p-1.5">
            <label className="flex items-center gap-2 rounded-lg border border-border px-2.5 py-1.5 focus-within:border-foreground/40">
              <SearchIcon className="size-4 shrink-0 text-muted-foreground" aria-hidden />
              <input
                autoFocus
                value={blockQuery}
                onChange={(e) => setBlockQuery(e.target.value)}
                onKeyDown={(e) => {
                  if (e.key === "Enter" && shownBlocks[0]) pickBlock(shownBlocks[0].name);
                }}
                placeholder={t(COPY.searchBlocks)}
                className="min-w-0 flex-1 bg-transparent text-sm outline-none placeholder:text-muted-foreground"
              />
            </label>
            <ul className="mt-1.5 max-h-64 overflow-y-auto border-t border-border/60 pt-1.5">
              {!bq && (
                <li>
                  <button type="button" onClick={() => pickBlock("")} className={row}>
                    <RepoIcon className="size-4 shrink-0 text-muted-foreground" />
                    <span className="flex-1 truncate">{t(COPY.wholeRepo)}</span>
                    {!block && <CheckIcon className="size-4 shrink-0" aria-hidden />}
                  </button>
                </li>
              )}
              {shownBlocks.map((b) => (
                <li key={b.name}>
                  <button type="button" onClick={() => pickBlock(b.name)} className={row}>
                    <BoxIcon className="size-4 shrink-0 text-muted-foreground" aria-hidden />
                    <span dir="ltr" className="flex-1 truncate">{b.name}</span>
                    {b.name === block && <CheckIcon className="size-4 shrink-0" aria-hidden />}
                  </button>
                </li>
              ))}
            </ul>
          </PopoverContent>
        </Popover>
      )}
    </div>
  );
}
