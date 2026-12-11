"use client";

// chat — "More": the ranked top ten of the home's quick actions, opened from the small link under the three rows
import { Dialog, DialogContent, DialogHeader, DialogTitle } from "@/components/ui/dialog";

import { copy, tr } from "./config";
import type { HomeOption } from "./options";
import { OptionRow } from "./suggestions";

/** The first two reasons a row ranks here, when it is a scored row. */
const whyLine = (o: HomeOption): string | undefined => {
  const why = (o as { why?: unknown }).why;
  return Array.isArray(why) && why.length ? why.slice(0, 2).join(" · ") : undefined;
};

export function MoreDialog({
  open,
  onOpenChange,
  options,
  isAr,
  onPick,
  onEdit,
  disabled,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  options: HomeOption[];
  isAr: boolean;
  onPick: (option: HomeOption) => void;
  onEdit?: (option: HomeOption) => void;
  disabled?: boolean;
}) {
  const t = tr(isAr);
  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent dir={isAr ? "rtl" : "ltr"} aria-describedby={undefined}>
        <DialogHeader>
          <DialogTitle>{t(copy.moreTitle)}</DialogTitle>
        </DialogHeader>
        <ul className="mt-2 flex max-h-[60vh] w-full flex-col overflow-y-auto">
          {options.slice(0, 10).map((o) => (
            <OptionRow
              key={o.key}
              o={o}
              isAr={isAr}
              disabled={disabled}
              line={whyLine(o)}
              onPick={(x) => {
                onPick(x);
                onOpenChange(false);
              }}
              onEdit={
                onEdit
                  ? (x) => {
                      onEdit(x);
                      onOpenChange(false);
                    }
                  : undefined
              }
            />
          ))}
        </ul>
      </DialogContent>
    </Dialog>
  );
}
