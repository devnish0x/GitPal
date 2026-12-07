import { JSDOM } from "jsdom";
import { describe, expect, it, vi } from "vitest";
import { showSubmissionConfirmationDialog } from "@/content/submissionConfirmationDialog";

describe("submission confirmation dialog", () => {
  it("shows a fixed Shadow DOM confirmation and invokes Push or Cancel", () => {
    const dom = new JSDOM("<!doctype html><html><body></body></html>");
    const onPush = vi.fn();
    const onCancel = vi.fn();
    showSubmissionConfirmationDialog(dom.window.document, { onPush, onCancel });

    const host = dom.window.document.querySelector("[data-gitpal-confirmation]") as HTMLDivElement;
    const shadow = host.shadowRoot!;
    const buttons = Array.from(shadow.querySelectorAll("button"));

    expect(host.style.position).toBe("fixed");
    expect(host.style.zIndex).toBe("2147483647");
    expect(shadow.textContent).toContain("Push this solution to GitHub?");
    expect(buttons.map((button) => button.textContent)).toEqual(["Cancel", "Push"]);

    const notes = shadow.querySelector("textarea")!;
    notes.value = "  My approach\nRemember this  ";
    buttons[1]!.click();
    buttons[0]!.click();
    expect(onPush).toHaveBeenCalledWith("My approach\nRemember this");
    expect(onCancel).toHaveBeenCalledOnce();
  });

  it("shows completion and turns Cancel into a close action", () => {
    const dom = new JSDOM("<!doctype html><html><body></body></html>");
    const dialog = showSubmissionConfirmationDialog(dom.window.document, {
      onPush: vi.fn(),
      onCancel: vi.fn(),
    });
    const host = dom.window.document.querySelector("[data-gitpal-confirmation]") as HTMLDivElement;
    const shadow = host.shadowRoot!;

    dialog.finish("Solution pushed to GitHub.");

    expect(shadow.textContent).toContain("Solution pushed to GitHub.");
    expect(shadow.querySelector("button")?.textContent).toBe("Close");
    shadow.querySelector("button")!.click();
    expect(dom.window.document.querySelector("[data-gitpal-confirmation]")).toBeNull();
  });
});
