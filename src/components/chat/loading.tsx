// home — the first paint, before the app answers: the composer box's outline at its real place and size, nothing else.
// The wrappers are the empty chat's own (content.tsx). The greeting, the line under the box and the rows are only their
// empty space here, so the real composer, which mounts fresh after this, does not jump.

/** The space of the home's three option rows (suggestions.tsx). */
export const ROWS_SPACE = "h-[160.5px] w-full shrink-0";

export function ChatLoading() {
  return (
    <div className="flex h-full flex-col overflow-x-clip">
      <div className="relative flex min-h-0 flex-1 flex-col">
        <div className="relative flex-1 overflow-y-auto overflow-x-hidden overscroll-contain">
          <div aria-hidden className="mx-auto flex min-h-full w-full max-w-3xl flex-col items-center justify-center gap-8 px-6 pb-[12vh] pt-20 lg:px-10 lg:pt-24">
            <div className="h-[27.5px] shrink-0 sm:h-[33px] rtl:h-[41.25px] rtl:sm:h-[49.5px]" />
            <div className="w-full shrink-0 pb-[34px]">
              <div aria-hidden className="min-h-[60px] w-full rounded-[30px] border border-border/60 bg-background p-2 shadow-[0_4px_16px_-10px_rgb(0_0_0/0.10)]" />
            </div>
            <div className={ROWS_SPACE} />
          </div>
        </div>
      </div>
    </div>
  );
}
