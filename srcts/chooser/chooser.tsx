// The key chooser, a dialog of Record storage's own, in which the user picks
// the key of the record that a save creates
// (https://github.com/BristolMyersSquibb/blockr/wiki/Rewrite-1.6.3#the-key).
// It is a modal dialog of blockr.ui, "Choose a workflow ID", as today's is,
// with a line that says why it opened where the plugin gives one, the field
// "Workflow ID", Cancel and Save:
// - As it opens, its field is empty. Once the key that suggest_key gives
//   comes, the field takes it, unless the user has typed meanwhile. Where the
//   call fails, the field stays empty.
// - As the user types, it says where the user holds a record of that key in
//   the listing, and Save stays greyed out until the key is free, as it does
//   while the field is empty.
// - Save, or Enter in the field, creates the record. Where that fails, the
//   dialog stays open and shows the failure's message below the field, until
//   the user types again.
// - It checks no form of a key and refuses no prefix, since each backend takes
//   the keys that it can keep.
// It closes once the record is created, as the user presses Cancel or Escape,
// and as the board that it was opened for ends.

import type { ReactElement } from "react";
import { useEffect, useRef, useState } from "react";
import { flushSync } from "react-dom";
import { createRoot } from "react-dom/client";
import { Button, Dialog, Form, Heading, Modal, Text, TextField } from "@blockr/ui";

/**
 * What the key chooser asks of the plugin: the key to start from, whether a
 * key is taken, and what creates the record.
 */
export interface KeyChoice {
  /**
   * The line that says why the chooser opened, such as that the user may open
   * the record but not save to it, or none.
   */
  readonly note?: string;
  /**
   * The key that suggest_key gives, for the field's first value, or undefined
   * where the call failed.
   */
  readonly suggested: Promise<string | undefined>;
  /** Whether the user holds a record of the key in the listing. */
  taken(key: string): boolean;
  /**
   * Creates the record under the key, and resolves with undefined where it
   * did, or with the failure's message, which the chooser shows.
   */
  submit(key: string): Promise<string | undefined>;
}

/**
 * Opens the key chooser at the end of the document's body, and resolves with
 * true once the record is created, or with false where the user closes the
 * chooser or the signal aborts first.
 */
export function chooseKey(choice: KeyChoice, signal?: AbortSignal, doc: Document = document): Promise<boolean> {
  return new Promise((resolve) => {
    if (signal?.aborted === true) {
      resolve(false);
      return;
    }
    const el = doc.createElement("div");
    doc.body.append(el);
    const root = createRoot(el);
    let open = true;
    const close = (saved: boolean): void => {
      if (!open) return;
      open = false;
      signal?.removeEventListener("abort", aborted);
      root.unmount();
      el.remove();
      resolve(saved);
    };
    const aborted = (): void => {
      close(false);
    };
    signal?.addEventListener("abort", aborted);
    flushSync(() => {
      root.render(<KeyChooser choice={choice} onClose={close} />);
    });
  });
}

// What the chooser says where the user holds a record of the key.
const TAKEN = "You already have a workflow with this ID.";

// The dialog, which calls `onClose` with whether it created the record.
function KeyChooser({ choice, onClose }: { readonly choice: KeyChoice; readonly onClose: (saved: boolean) => void }): ReactElement {
  const [key, setKey] = useState("");
  const [refusal, setRefusal] = useState<string | undefined>(undefined);
  const [pending, setPending] = useState(false);
  // Whether the user has typed, so that a suggestion that comes later leaves
  // what the user typed as it is.
  const typed = useRef(false);

  useEffect(() => {
    let live = true;
    choice.suggested.then(
      (suggested) => {
        if (live && suggested !== undefined && !typed.current) setKey(suggested);
      },
      () => undefined,
    );
    return () => {
      live = false;
    };
  }, [choice]);

  const taken = key !== "" && choice.taken(key);
  const error = refusal ?? (taken ? TAKEN : undefined);
  const disabled = key === "" || taken || pending;

  async function save(): Promise<void> {
    if (disabled) return;
    setPending(true);
    const failed = await choice.submit(key);
    if (failed === undefined) {
      onClose(true);
      return;
    }
    setPending(false);
    setRefusal(failed);
  }

  return (
    <Modal
      isOpen
      onOpenChange={(isOpen) => {
        if (!isOpen) onClose(false);
      }}
    >
      <Dialog>
        <Form
          validationBehavior="aria"
          onSubmit={(event) => {
            event.preventDefault();
            void save();
          }}
        >
          <Heading slot="title" style={TITLE}>
            Choose a workflow ID
          </Heading>
          {choice.note === undefined ? null : <Text elementType="p">{choice.note}</Text>}
          <TextField
            label="Workflow ID"
            value={key}
            autoFocus
            isInvalid={error !== undefined}
            errorMessage={error}
            onChange={(value) => {
              typed.current = true;
              setKey(value);
              setRefusal(undefined);
            }}
          />
          <div style={BUTTONS}>
            <Button
              variant="secondary"
              onPress={() => {
                onClose(false);
              }}
            >
              Cancel
            </Button>
            <Button type="submit" isDisabled={disabled}>
              Save
            </Button>
          </div>
        </Form>
      </Dialog>
    </Modal>
  );
}

// The title, without the margin of a heading, in the size and the weight of
// the title of blockr.ui's AlertDialog, and the buttons, in a row at the end
// of the dialog.
const TITLE = { margin: 0, fontSize: "1.125rem", fontWeight: 600 } as const;
const BUTTONS = { display: "flex", justifyContent: "flex-end", gap: "0.5rem" } as const;
