import { MAX_SUBMISSION_COMMENTS_LENGTH } from "@/shared/githubTypes";

export interface SubmissionConfirmationDialogActions {
  onPush: (comments: string) => void;
  onCancel: () => void;
}

export interface SubmissionConfirmationDialogHandle {
  setBusy: (busy: boolean) => void;
  setStatus: (message: string, isError?: boolean) => void;
  finish: (message: string) => void;
  close: () => void;
}

export function showSubmissionConfirmationDialog(
  document: Document,
  actions: SubmissionConfirmationDialogActions,
): SubmissionConfirmationDialogHandle {
  const host = document.createElement("div");
  host.setAttribute("data-gitpal-confirmation", "");
  host.style.cssText = [
    "all: initial",
    "position: fixed",
    "top: 16px",
    "right: 16px",
    "z-index: 2147483647",
  ].join(";");

  const shadow = host.attachShadow({ mode: "open" });
  const style = document.createElement("style");
  style.textContent = `
    :host { all: initial; }
    * { box-sizing: border-box; }
    .card {
      width: min(360px, calc(100vw - 32px));
      padding: 18px;
      border: 1px solid #d1d5db;
      border-radius: 12px;
      background: #fff;
      color: #111827;
      box-shadow: 0 12px 32px rgb(0 0 0 / 22%);
      font: 14px/1.45 system-ui, sans-serif;
    }
    .title { margin: 0 0 14px; font-size: 15px; font-weight: 650; }
    .notes-label { display: block; margin: 0 0 6px; font-weight: 600; }
    .notes {
      display: block;
      width: 100%;
      min-height: 88px;
      margin: 0 0 12px;
      padding: 8px;
      border: 1px solid #d1d5db;
      border-radius: 7px;
      color: #111827;
      font: inherit;
      resize: vertical;
    }
    .status { min-height: 20px; margin: 0 0 12px; color: #4b5563; }
    .status.error { color: #b91c1c; }
    .actions { display: flex; justify-content: flex-end; gap: 8px; }
    button {
      border: 1px solid #d1d5db;
      border-radius: 7px;
      padding: 7px 12px;
      background: #fff;
      color: #111827;
      cursor: pointer;
      font: inherit;
    }
    button.primary { border-color: #111827; background: #111827; color: #fff; }
    button:disabled { cursor: wait; opacity: .6; }
  `;

  const card = document.createElement("section");
  card.className = "card";
  card.setAttribute("role", "dialog");
  card.setAttribute("aria-modal", "true");
  card.setAttribute("aria-labelledby", "gitpal-dialog-title");

  const title = document.createElement("p");
  title.className = "title";
  title.id = "gitpal-dialog-title";
  title.textContent = "Push this solution to GitHub?";

  const notesLabel = document.createElement("label");
  notesLabel.className = "notes-label";
  notesLabel.htmlFor = "gitpal-dialog-notes";
  notesLabel.textContent = "Your notes (optional)";

  const notes = document.createElement("textarea");
  notes.className = "notes";
  notes.id = "gitpal-dialog-notes";
  notes.maxLength = MAX_SUBMISSION_COMMENTS_LENGTH;
  notes.placeholder = "Add your approach or reminders...";

  const status = document.createElement("p");
  status.className = "status";
  status.setAttribute("role", "status");

  const buttons = document.createElement("div");
  buttons.className = "actions";
  const cancelButton = document.createElement("button");
  cancelButton.type = "button";
  cancelButton.textContent = "Cancel";
  const pushButton = document.createElement("button");
  pushButton.type = "button";
  pushButton.className = "primary";
  pushButton.textContent = "Push";

  buttons.append(cancelButton, pushButton);
  card.append(title, notesLabel, notes, status, buttons);
  shadow.append(style, card);
  document.documentElement.append(host);

  const close = () => host.remove();
  cancelButton.addEventListener("click", actions.onCancel);
  pushButton.addEventListener("click", () => actions.onPush(notes.value.trim()));

  return {
    setBusy: (busy) => {
      pushButton.disabled = busy;
      cancelButton.disabled = busy;
      notes.disabled = busy;
    },
    setStatus: (message, isError = false) => {
      status.textContent = message;
      status.classList.toggle("error", isError);
    },
    finish: (message) => {
      status.textContent = message;
      status.classList.remove("error");
      pushButton.remove();
      cancelButton.removeEventListener("click", actions.onCancel);
      cancelButton.disabled = false;
      cancelButton.textContent = "Close";
      cancelButton.onclick = close;
    },
    close,
  };
}
