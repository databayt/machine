import { useEffect, useMemo, useRef } from "react";

import type { IntentView } from "../intent/types";
import type { ComposerProps } from "./composer-props";
import type { ComposerEnv } from "./composer-env";

/**
 * The rows stay while the next answer is on its way: without this the home's own rows would flash at every key. Only the
 * answer for this very text can be picked (`optionsShown`). Reports the rows to the home.
 */
export function useComposerIntent(env: ComposerEnv, onIntent: ComposerProps["onIntent"]) {
  const { text, fl, mn, sh } = env;
  const { busy } = env.props;
  const { intent, overflowing, voiceDraft, optionsId } = fl;
  const { slashOpen } = mn;
  const { composedShown, optionAtShown } = sh;
  const intentRowsFor = intent?.options.length && text.trim() && !overflowing && !slashOpen && !composedShown && !busy && voiceDraft === null ? intent : null;
  const intentView = useMemo<IntentView | null>(
    () => (intentRowsFor ? { slot: intentRowsFor.hint.slot, options: intentRowsFor.options, highlighted: optionAtShown, listId: optionsId } : null),
    [intentRowsFor, optionAtShown, optionsId],
  );
  const onIntentRef = useRef(onIntent);
  onIntentRef.current = onIntent;
  useEffect(() => {
    onIntentRef.current?.(intentView);
  }, [intentView]);
  useEffect(() => () => onIntentRef.current?.(null), []);
}
