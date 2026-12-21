"use client";

import { useCallback, useEffect, useState } from "react";
import { CheckIcon, ChevronDownIcon, CloudIcon, LoaderIcon, SearchIcon } from "lucide-react";

import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";
import { cn } from "@/lib/utils";
import { onReposFresh } from "@/lib/fresh";
import { forget } from "@/lib/once";
import type { Locale } from "@/components/local/config";
import { copy as menuCopy } from "../menu/config";
import { loadRepos } from "../menu/data";
import { cloneRepo } from "../repos/actions";
import { useDepartment } from "../menu/use-department";
import { getProfile, type MachineProfile } from "../profile/actions";
import { loadSettings, saveSettings } from "../settings/actions";
import type { DeptHealth } from "../pack/health";
import { listBlocks, repoMenu } from "./actions";
import { tr, type Copy } from "./config";
import { DepartmentSelect, row, trigger } from "./department-select";
import { cloneWhy, departmentNamed, departmentsFor, filterRepos, repoFor, repoLabel } from "./repos";
import { RepoIcon } from "./repo-logo";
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
  /** The sub-department picked under the department; "" = the whole department (only when its pack names no default). */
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

  // A department a repo brings has that repo, always.
  const current = departmentNamed(profile, dept);
  const repo = repoFor(current?.home, saved[dept], repos);

  const setRepo = useCallback(
    async (next: string) => {
      if (local && !local.has(next)) {
        await cloneRepo(next);
        await readLocal();
        // A repo cloned just now may bring a department.
        forget("profile");
        await getProfile().then(setProfile).catch(() => {});
      }
      // Another repo has no place in a department its own repo brings: the person goes back to their default one.
      const at = current?.home && current.home !== next ? (profile?.department ?? "") : dept;
      if (at !== dept && !(await choose(at))) return;
      setSaved((all) => ({ ...all, [at]: next }));
      const now = await loadSettings();
      if (!now) return;
      await saveSettings({ ...now, repo_by_department: { ...now.repo_by_department, [at]: next } }).catch(() => {});
    },
    [dept, local, readLocal, current, profile, choose],
  );

  // Sub-department and block: remembered per department / repo; default: the pack's default sub, else none (the whole department / repo).
  const [sub, setSubState] = useState("");
  const [blocks, setBlocks] = useState<BlockEntry[]>([]);
  const [block, setBlockState] = useState("");

  const subs = current?.subs;
  useEffect(() => {
    const saved = remembered(`kun.sub.${dept}`);
    // No remembered (or a no longer valid) sub opens the pack's default one (Sales: Deals), else the whole department.
    setSubState(saved && subs?.some((x) => x.name === saved) ? saved : (subs?.find((x) => x.default)?.name ?? ""));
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

/**
 * `▣ Department ▾   ▤ Repository ▾`: two selects under the composer, each opening its own menu. The sub-department and the
 * block are not here: they lead the first row of the settings gear, before its tabs.
 */
export function ContextLine({
  lang,
  profile,
  dept,
  onDept,
  repos,
  local,
  repo,
  onRepo,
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
  const [failed, setFailed] = useState<Copy | null>(null);
  const current = departmentNamed(profile, dept);
  const departments = departmentsFor(profile, current?.home || repo);
  if (!current) return null;
  const others = filterRepos(repos, repo, query);
  const shownRepo = repos.find((e) => e.name === repo);
  const pick = (r: string) => {
    setRepoOpen(false);
    setQuery("");
    setCloning(local && !local.has(r) ? r : null);
    setFailed(null);
    onRepo(r)
      .catch((e: unknown) => setFailed(cloneWhy(e)))
      .finally(() => setCloning(null));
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
            <RepoIcon className="size-4 shrink-0" />
            <span dir="ltr" className="flex-1 truncate">{shownRepo ? repoLabel(shownRepo) : repo}</span>
            <CheckIcon className="size-4 shrink-0" aria-hidden />
          </div>
          {others.length > 0 && (
            <ul className="mt-1.5 max-h-64 overflow-y-auto border-t border-border/60 pt-1.5">
              {others.map((e) => (
                <li key={e.name}>
                  <button type="button" onClick={() => pick(e.name)} className={row}>
                    <RepoIcon className="size-4 shrink-0" />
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
      {failed && <span role="alert" className="min-w-0 text-xs text-destructive">{t(failed)}</span>}
    </div>
  );
}
