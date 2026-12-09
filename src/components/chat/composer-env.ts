import type { Dispatch, SetStateAction } from "react";

import type { tr } from "./config";
import type { Locale } from "@/components/local/config";
import type { MenuPlacement } from "./slash";
import type { ComposerProps } from "./composer-props";
import type { useComposerAttach } from "./use-composer-attach";
import type { useComposerEdit } from "./use-composer-edit";
import type { useComposerFields } from "./use-composer-fields";
import type { useComposerMenu } from "./use-composer-menu";
import type { useComposerMarks } from "./use-composer-marks";
import type { composerShown } from "./composer-shown";

export type T = ReturnType<typeof tr>;
export type Attach = ReturnType<typeof useComposerAttach>;
export type Edit = ReturnType<typeof useComposerEdit>;
export type Fields = ReturnType<typeof useComposerFields>;
export type MenuState = ReturnType<typeof useComposerMenu>;
export type Marks = ReturnType<typeof useComposerMarks>;
export type Shown = ReturnType<typeof composerShown>;

/** What the composer holds once its hooks have run: the props, the text, and the result of each hook. */
export interface ComposerBase {
  props: ComposerProps;
  lang: Locale;
  isAr: boolean;
  t: T;
  text: string;
  setText: Dispatch<SetStateAction<string>>;
  /** Sets text the composer wrote itself. */
  setWritten: (v: string) => void;
  menuPlacement: MenuPlacement;
  at: Attach;
  ed: Edit;
  fl: Fields;
  mn: MenuState;
  mk: Marks;
}

/** The base, plus what is on show for this text: the closures of the composer read the same render's values. */
export interface ComposerEnv extends ComposerBase {
  sh: Shown;
}
