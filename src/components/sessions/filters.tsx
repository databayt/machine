"use client"

// sessions — the bar over the list: the group-by switch, the four filters, Clear and the search box.
import { createElement } from "react"
import { BoxIcon, LayoutGridIcon, ListTreeIcon, SearchIcon } from "lucide-react"

import { cn } from "@/lib/utils"

import { deptIcon, MenuSelect } from "../chat/department-select"
import { RepoIcon } from "../chat/repo-logo"
import { COPY, quiet, type Copy } from "./config"
import { facets, NO_FILTER, NO_REPO, VIEWS, WHOLE_REPO, type Filter, type View } from "./resume-pure"

interface FilterBarProps {
  isAr: boolean
  t: (k: Copy) => string
  view: View
  setView: (v: View) => void
  filter: Filter
  updateFilter: (f: Filter) => void
  filterOn: boolean
  options: ReturnType<typeof facets>
  deptTitle: (name: string) => string
  subTitle: (dept: string, sub: string) => string
  total: number
  query: string
  setQuery: (q: string) => void
}

export function FilterBar({ isAr, t, view, setView, filter, updateFilter, filterOn, options, deptTitle, subTitle, total, query, setQuery }: FilterBarProps) {
  return (
    <div className="flex min-w-0 flex-wrap items-center gap-2">
      <div role="group" aria-label={t(COPY.view)} className="bg-muted flex shrink-0 rounded-full p-0.5">
        {VIEWS.map((v) => (
          <button
            key={v}
            type="button"
            aria-pressed={view === v}
            onClick={() => setView(v)}
            className={cn("rounded-full px-3 py-1 text-sm transition-colors outline-none focus-visible:ring-2 focus-visible:ring-ring", view === v ? "bg-foreground text-background" : "text-muted-foreground hover:text-foreground")}
          >
            {t(COPY.views[v])}
          </button>
        ))}
      </div>
      <MenuSelect
        isAr={isAr}
        label={t(COPY.department)}
        icon={filter.department ? createElement(deptIcon(filter.department), { className: "size-4 shrink-0", "aria-hidden": true }) : null}
        allIcon={<LayoutGridIcon className="size-4 shrink-0" aria-hidden />}
        allLabel={t(COPY.allDepartments)}
        value={filter.department}
        onChange={(k) => updateFilter({ ...filter, department: k, sub: null })}
        options={options.department.map((o) => {
          const I = deptIcon(o.key)
          return { key: o.key, label: deptTitle(o.key), icon: <I className="size-4" aria-hidden />, count: o.count }
        })}
      />
      {options.sub.length > 0 && filter.department && (
        <MenuSelect
          isAr={isAr}
          label={t(COPY.sub)}
          icon={<ListTreeIcon className="size-4 shrink-0" aria-hidden />}
          allIcon={<ListTreeIcon className="size-4 shrink-0" aria-hidden />}
          allLabel={t(COPY.allSubs)}
          value={filter.sub}
          onChange={(k) => updateFilter({ ...filter, sub: k })}
          options={options.sub.map((o) => ({
            key: o.key,
            label: subTitle(filter.department ?? "", o.key),
            icon: <ListTreeIcon className="size-4" aria-hidden />,
            count: o.count,
          }))}
        />
      )}
      <MenuSelect
        isAr={isAr}
        label={t(COPY.repository)}
        icon={filter.repo ? <RepoIcon className="size-4 shrink-0" /> : null}
        allIcon={<RepoIcon className="size-4 shrink-0" />}
        allLabel={t(COPY.allRepos)}
        value={filter.repo}
        onChange={(k) => updateFilter({ ...filter, repo: k, block: null })}
        options={options.repo.map((o) => ({
          key: o.key,
          label: o.key === NO_REPO ? t(COPY.noRepo) : o.key,
          icon: <RepoIcon className="size-4" />,
          count: o.count,
          ltr: o.key !== NO_REPO,
        }))}
      />
      {options.block.length > 0 && (
        <MenuSelect
          isAr={isAr}
          label={t(COPY.block)}
          icon={<BoxIcon className="size-4 shrink-0" aria-hidden />}
          allIcon={<BoxIcon className="size-4 shrink-0" aria-hidden />}
          allLabel={t(COPY.allBlocks)}
          value={filter.block}
          onChange={(k) => updateFilter({ ...filter, block: k })}
          options={options.block.map((o) => ({
            key: o.key,
            label: o.key === WHOLE_REPO ? t(COPY.wholeRepo) : o.key,
            icon: <BoxIcon className="size-4" aria-hidden />,
            count: o.count,
            ltr: o.key !== WHOLE_REPO,
          }))}
        />
      )}
      {filterOn && (
        <button type="button" onClick={() => updateFilter(NO_FILTER)} className={quiet}>{t(COPY.clear)}</button>
      )}
      {total > 5 && (
        <label className="bg-background ms-auto flex min-w-40 flex-1 items-center gap-2 rounded-full px-3 py-1.5 sm:max-w-64">
          <SearchIcon className="text-muted-foreground size-4 shrink-0" aria-hidden />
          <input
            type="search"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder={t(COPY.search)}
            aria-label={t(COPY.search)}
            className="placeholder:text-muted-foreground min-w-0 flex-1 bg-transparent text-sm outline-none"
          />
        </label>
      )}
    </div>
  )
}
