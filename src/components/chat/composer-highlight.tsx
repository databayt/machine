import { Fragment } from "react";

import { cn } from "@/lib/utils";
import { segments } from "./live-pure";

/** The text with each span underlined and the fixed word flashing, the rest unchanged: it mirrors the textarea under it. */
export function highlight(text: string, spans: [number, number][], flash: [number, number] | null) {
  return (
    <Fragment>
      {segments(text, spans, flash).map((p, i) =>
        p.line || p.flash ? (
          <span
            key={i}
            className={cn(
              p.line && "underline decoration-foreground/30 decoration-1 underline-offset-4",
              p.flash && "rounded-sm bg-foreground/10 transition-colors",
            )}
          >
            {p.text}
          </span>
        ) : (
          p.text
        ),
      )}
    </Fragment>
  );
}
