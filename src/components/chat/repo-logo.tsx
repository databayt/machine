import { cn } from "@/lib/utils";

/** A repo's own mark under `public/logos/repos/`; a repo not listed gets a lettered tile. */
export const REPO_LOGOS: Record<string, string> = {
  // hogwarts/public/logo.png
  hogwarts: "/logos/repos/hogwarts.png",
  // mkan/public/logo.svg
  mkan: "/logos/repos/mkan.svg",
  // codebase/src/app/icon.svg
  codebase: "/logos/repos/codebase.svg",
  // machine/machine/icons/icon.png, cropped of its squircle padding
  kun: "/logos/repos/kun.png",
  machine: "/logos/repos/kun.png",
  // marketing/public/logo.png
  marketing: "/logos/repos/marketing.png",
};

/**
 * A repo's logo at the size `className` gives it (`size-4`, ...). A white backing only in dark mode, where
 * black marks would vanish. An unmapped repo is a lettered tile in the same box.
 */
export function RepoLogo({ name, className }: { name: string; className?: string }) {
  const src = REPO_LOGOS[name];
  if (src)
    return (
      // eslint-disable-next-line @next/next/no-img-element -- static export, no image optimizer
      <img src={src} alt="" aria-hidden className={cn("shrink-0 rounded-[3px] object-contain dark:bg-white", className)} />
    );
  return (
    <span
      aria-hidden
      dir="ltr"
      className={cn(
        "flex shrink-0 items-center justify-center rounded-[3px] text-[10px] font-semibold leading-none text-neutral-800 dark:bg-white",
        className,
      )}
    >
      {name.charAt(0).toUpperCase()}
    </span>
  );
}

/** GitHub's repo mark (octicon `repo`), as the hogwarts profile uses it. */
export function RepoIcon({ className }: { className?: string }) {
  return (
    <svg aria-hidden="true" viewBox="0 0 16 16" fill="currentColor" className={className}>
      <path d="M2 2.5A2.5 2.5 0 0 1 4.5 0h8.75a.75.75 0 0 1 .75.75v12.5a.75.75 0 0 1-.75.75h-2.5a.75.75 0 0 1 0-1.5h1.75v-2h-8a1 1 0 0 0-.714 1.7.75.75 0 1 1-1.072 1.05A2.495 2.495 0 0 1 2 11.5Zm10.5-1h-8a1 1 0 0 0-1 1v6.708A2.486 2.486 0 0 1 4.5 9h8ZM5 12.25a.25.25 0 0 1 .25-.25h3.5a.25.25 0 0 1 .25.25v3.25a.25.25 0 0 1-.4.2l-1.45-1.087a.249.249 0 0 0-.3 0L5.4 15.7a.25.25 0 0 1-.4-.2Z" />
    </svg>
  );
}
