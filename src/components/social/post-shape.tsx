// social — a post type drawn as a post: grey placeholders in the look of kun's PostShape (a feed card, a story, a swipe).
import { cn } from "@/lib/utils"

export type PostTypeMeta = { kind: "image" | "video" | "none"; text: boolean; count: "none" | "one" | "many"; frame: "feed" | "tall" | "swipe" }

/** What each of the nine formats carries (the same table kun's Social page uses). */
export const POST_TYPE_META: Record<string, PostTypeMeta> = {
  text: { kind: "none", text: true, count: "none", frame: "feed" },
  image: { kind: "image", text: true, count: "one", frame: "feed" },
  gallery: { kind: "image", text: true, count: "many", frame: "feed" },
  video: { kind: "video", text: true, count: "one", frame: "feed" },
  imageOnly: { kind: "image", text: false, count: "one", frame: "feed" },
  videoOnly: { kind: "video", text: false, count: "one", frame: "feed" },
  carousel: { kind: "image", text: true, count: "many", frame: "swipe" },
  story: { kind: "image", text: false, count: "one", frame: "tall" },
  reel: { kind: "video", text: true, count: "one", frame: "tall" },
}

const skin = "bg-muted-foreground/20"
const line = "bg-muted-foreground/20 h-1.5 rounded-full"

export function PostShape({ meta, avatar, invert, pageName, when, selected, label }: { meta: PostTypeMeta; avatar?: string | null; invert?: boolean; pageName?: string | null; when?: string; selected?: boolean; label?: string }) {
  const tall = meta.frame === "tall"
  return (
    <div aria-hidden className="bg-card relative flex h-44 w-full flex-col gap-2 rounded-lg p-2.5 shadow-sm">
      {selected ? <span className="bg-foreground text-background absolute end-2 bottom-2 z-10 max-w-[calc(100%-1rem)] truncate rounded-full px-2.5 py-1 text-[11px] leading-tight font-medium">{label}</span> : null}
      {!tall ? (
        <div className="flex items-center gap-1.5">
          {avatar ? (
            // eslint-disable-next-line @next/next/no-img-element -- CDN url in a static export
            <img src={avatar} alt="" className={cn("size-6 shrink-0 rounded-full", invert ? "bg-muted object-contain p-0.5 dark:invert" : "object-cover")} />
          ) : (
            <span className={cn(skin, "size-6 shrink-0 rounded-full")} />
          )}
          <span className="flex min-w-0 flex-1 flex-col gap-1">
            {pageName ? <span className="text-foreground/70 truncate text-start text-[9px] leading-none font-semibold">{pageName}</span> : <span className={cn(line, "w-2/3")} />}
            {when ? <span className="text-muted-foreground/70 truncate text-start text-[8px] leading-none">{when}</span> : <span className={cn(line, "h-1 w-1/3")} />}
          </span>
        </div>
      ) : null}
      {meta.text && !tall ? (
        <div className="flex flex-col gap-1">
          <span className={cn(line, "w-full")} />
          <span className={cn(line, "w-4/5")} />
          {meta.kind === "none" ? (
            <>
              <span className={cn(line, "w-full")} />
              <span className={cn(line, "w-3/5")} />
            </>
          ) : null}
        </div>
      ) : null}
      {meta.kind !== "none" ? (
        <div className="relative flex min-h-0 flex-1 gap-1">
          {meta.count === "many" && meta.frame !== "swipe" ? (
            <div className="grid h-full w-full grid-cols-2 gap-1">
              {[0, 1, 2, 3].map((i) => (
                <span key={i} className={cn(skin, "h-full w-full rounded-sm")} />
              ))}
            </div>
          ) : (
            <>
              <span className={cn(skin, "flex h-full items-center justify-center rounded-md", meta.frame === "swipe" ? "w-4/5" : "w-full")}>
                {meta.kind === "video" ? <span className="border-s-card h-0 w-0 border-y-[7px] border-s-[12px] border-y-transparent rtl:rotate-180" /> : null}
              </span>
              {meta.frame === "swipe" ? <span className={cn(skin, "h-full flex-1 rounded-s-md")} /> : null}
            </>
          )}
        </div>
      ) : null}
      {meta.text && tall ? <span className={cn(line, "w-3/4")} /> : null}
    </div>
  )
}
