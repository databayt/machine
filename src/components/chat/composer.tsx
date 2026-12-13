"use client";

import { useEffect, useRef, useState } from "react";

import { cn } from "@/lib/utils";
import { tr } from "./config";
import { ComposerChip } from "./composer-chip";
import { copy } from "./config";
import { dropCrmTags } from "./private-pure";
import { SlashMenu } from "./slash";
import { mentionCopy } from "./mention-config";
import { trigger } from "./trigger-config";
import { CiteButton, CiteChip } from "./cite";
import { setCite, useCite } from "./cite-store";
import { ComposerAttachments } from "./composer-attachments";
import { FileDrop } from "./file-drop";
import { fromPath } from "./attach";
import { ComposerEnd } from "./composer-end";
import { ComposerField } from "./composer-field";
import { ComposerOffers } from "./composer-offers";
import { PlusMenu } from "./composer-plus";
import { composerKeys } from "./composer-keys";
import { composerOptions } from "./composer-options";
import { composerPick } from "./composer-pick";
import { composerShown } from "./composer-shown";
import { composerSubmit } from "./composer-submit";
import { composerWrite } from "./composer-write";
import type { ComposerBase, ComposerEnv } from "./composer-env";
import { type ComposerProps } from "./composer-props";
import { useComposerAttach } from "./use-composer-attach";
import { useComposerEdit } from "./use-composer-edit";
import { useComposerFields } from "./use-composer-fields";
import { useComposerFill } from "./use-composer-fill";
import { useComposerGhost } from "./use-composer-ghost";
import { useComposerIntent } from "./use-composer-intent";
import { useComposerLayout } from "./use-composer-layout";
import { useComposerSpell } from "./use-composer-spell";
import { useComposerMarks } from "./use-composer-marks";
import { useComposerMenu } from "./use-composer-menu";
import { useComposerProbe } from "./use-composer-probe";
import { QueueRows } from "./queue-rows";

export type { Fill } from "./composer-props";

/**
 * The chatgpt.com composer: one white pill with a soft shadow. `+` sits inside at the start (the attach
 * menu), the text grows to six lines, then live voice and one dark round button at the end (dictation is hold Space, no button):
 * the gear while the box is empty, a send arrow once there is text (never both), or a stop square while a turn runs. Enter sends, Shift+Enter breaks a line.
 * The hooks run in the order of the original single file; each `use-composer-*` holds a run of them, and the `composer-*`
 * factories make the closures (write, pick, options, submit, keys) from the same render's values.
 */
export function Composer(props: ComposerProps) {
  const {
    lang, onStop, busy, autoFocus, initialText, fill, onDraft, onProbe, ghost, hint, onIntent, intentControl, onFocusHere,
    slashEntries, onPickFormula, onAttachVideo, settings, plus: plusRows, onOpenSource, spell, voice,
    menuPlacement = "over", modelPicker, chip: topChip,
  } = props;
  const isAr = lang === "ar";
  const t = tr(isAr);
  const [text, setText] = useState(initialText ?? "");
  const at = useComposerAttach(t, onAttachVideo);
  const ed = useComposerEdit(text, settings, onProbe);
  const fl = useComposerFields(text, ghost, hint, spell);
  /** Sets text the composer wrote itself. */
  const setWritten = (v: string) => {
    ed.skipProbe.current = v;
    setText(v);
  };
  useEffect(() => {
    onDraft?.(dropCrmTags(text));
    at.setNotice(null);
  }, [text, onDraft]);
  useComposerGhost(text, props, at, ed, fl);
  useComposerLayout(text, busy, ed, fl);
  useComposerSpell(text, setText, ed, fl);
  useComposerProbe(text, onProbe, ed);
  const mn = useComposerMenu(text, isAr, menuPlacement, props, ed, fl);
  const mk = useComposerMarks(text, busy, mn.slashOpen, props, ed, fl);
  // Cite: a quote picked in a reply waits above the box; the box takes the keyboard when it arrives.
  const cite = useCite();
  const hasCite = !!cite;
  useEffect(() => {
    if (hasCite) ed.ref.current?.focus();
  }, [hasCite, ed.ref]);
  const base: ComposerBase = { props, lang, isAr, t, text, setText, setWritten, menuPlacement, at, ed, fl, mn, mk };
  const sh = composerShown(base);
  const env: ComposerEnv = { ...base, sh };
  const w = composerWrite(env);
  useComposerFill(initialText, fill, ed, setWritten, (s) => refineRef.current(s));
  const refineRef = useRef(w.refine);
  refineRef.current = w.refine;
  const pickSlash = composerPick(env, w);
  const o = composerOptions(env);
  if (intentControl) intentControl.current = { pick: o.pickOption, skip: o.skipSlot };
  useComposerIntent(env, onIntent);
  /** A send is resolving its "@" tags: Enter and the button do nothing until it is on its way (one second at most). */
  const resolving = useRef(false);
  const submit = composerSubmit(env, w, resolving);
  const { onChange, onKeyDown } = composerKeys(env, w, o, pickSlash, submit);
  const { slashOpen, noteShown, slashItems, slashAt, menu } = mn;
  const { pickerOpen, listId } = fl;
  /** With something attached, the words take their own line under it and the buttons the line below. */
  const stacked = at.repoChips.length + at.attached.length > 0;
  const takeFiles = (paths: string[]) => {
    const files = paths.map(fromPath);
    at.add(files);
    const video = files.find((f) => f.kind === "video");
    if (video) onAttachVideo?.(video.ref);
    ed.ref.current?.focus();
  };

  return (
    <>
      {menuPlacement === "flow" && <CiteButton isAr={isAr} />}
      {props.queue && <QueueRows queue={props.queue} busy={busy} isAr={isAr} />}
      <div className="relative">
        <FileDrop box={ed.formRef} isAr={isAr} onFiles={takeFiles} />
        {/* The composed sentence is not drawn over the box (Abdout, 2026-12-02): Tab still fills it, silently. */}
        {/* Routing is silent: a route chip (the agent the text would go to) is never shown, only Tab-able skill and formula chips. */}
        <ComposerOffers chipShown={mk.chipShown} focusOffer={mk.focusOffer} busy={busy} isAr={isAr} t={t} onAcceptChip={(c) => void w.acceptChip(c)} onFocusHere={onFocusHere} />
        <form
          ref={ed.formRef}
          onSubmit={(e) => {
            // The menu lives in this form, and React bubbles a dialog's submit up to it too (a CRM note, a phone).
            // Only the box's own submit may send.
            if (e.target !== e.currentTarget) return;
            e.preventDefault();
            submit();
          }}
          className="flex min-h-[60px] w-full flex-col rounded-[30px] border border-border/60 bg-background p-2 shadow-[0_4px_16px_-10px_rgb(0_0_0/0.10)] transition-shadow focus-within:shadow-[0_4px_18px_-10px_rgb(0_0_0/0.14)]"
        >
          {topChip && <ComposerChip label={topChip.label} onRemove={topChip.onRemove} removeLabel={t(copy.remove)} isAr={isAr} />}
          {cite && <CiteChip cite={cite} isAr={isAr} onComment={(comment) => setCite({ ...cite, comment })} onRemove={() => setCite(null)} onDone={() => ed.ref.current?.focus()} />}
          {at.repoChips.length + at.attached.length > 0 && (
            <ComposerAttachments
              items={[...at.repoChips, ...at.attached]}
              isAr={isAr}
              t={t}
              onRemove={(a) =>
                a.kind === "repo"
                  ? at.unpick(a.key.slice("repo:".length))
                  : at.setAttached((all) => all.filter((x) => x.key !== a.key))
              }
            />
          )}
          {at.notice && (
            <p role="status" className="px-3 pb-1 text-xs text-muted-foreground" dir="auto">
              {at.notice}
            </p>
          )}
          <div className={cn("flex w-full items-end gap-1", stacked && "flex-wrap")}>
            <PlusMenu isAr={isAr} t={t} at={at} plusRows={plusRows} slashEntries={slashEntries} onPickFormula={onPickFormula} onOpenSource={onOpenSource} runAction={w.runAction} />

            <div className={stacked ? "order-first w-full px-2" : "contents"}>
            <ComposerField
              t={t}
              text={text}
              spans={mk.spans}
              flashing={mk.flashing}
              voiceDraft={fl.voiceDraft}
              busy={busy}
              ghostShown={sh.ghostShown}
              nextShown={sh.nextShown}
              textareaRef={ed.ref}
              onChange={onChange}
              onKeyDown={onKeyDown}
              onSelect={ed.setCaret}
              autoFocus={autoFocus}
              slashOpen={slashOpen}
              optionsOpen={sh.optionsOpen}
              listId={listId}
              slashAt={slashAt}
              optionsId={fl.optionsId}
              optionAtShown={sh.optionAtShown}
            />
            </div>
            {stacked && <span className="flex-1" />}

            <ComposerEnd
              lang={lang}
              t={t}
              busy={busy}
              voice={voice}
              polish={mk.polish}
              setDraftNow={mk.setDraftNow}
              setText={setText}
              dictated={fl.dictated}
              textRef={fl.textRef}
              textareaRef={ed.ref}
              pendingCaret={fl.pendingCaret}
              heardFull={fl.heardFull}
              onStop={onStop}
              composedShown={sh.composedShown}
              ring={sh.ring}
              settings={settings}
              hasText={sh.hasText}
              canQueue={!!props.queue}
              onConverse={(text) => props.onSend(text, "voice")}
            />
          </div>
          {settings?.panel && (
            <div
              aria-hidden={!settings.open}
              inert={!settings.open}
              className="grid transition-[grid-template-rows,opacity] duration-300 ease-out motion-reduce:transition-none"
              style={{ gridTemplateRows: settings.open ? "1fr" : "0fr", opacity: settings.open ? 1 : 0 }}
            >
              <div className="min-h-0 overflow-hidden">{settings.panel}</div>
            </div>
          )}
        </form>
        {pickerOpen && modelPicker?.({ onClose: w.closePicker, placement: menuPlacement })}
        {!pickerOpen && (slashOpen || noteShown) && (
          <SlashMenu
            entries={slashItems}
            index={slashAt}
            isAr={isAr}
            listId={listId}
            onPick={(e) => void pickSlash(e, true)}
            onHover={fl.setSlashIdx}
            menuLabel={menu?.kind === "mention" ? mentionCopy.label : menu?.kind === "issue" ? trigger.issuesLabel : menu?.kind === "dollar" ? trigger.skillsLabel : undefined}
            placement={menuPlacement}
            query={menu?.fragment ?? ""}
          />
        )}
      </div>
    </>
  );
}
