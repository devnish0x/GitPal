// Relays Monaco's current model from the page's main world to the isolated content script.
type MonacoWindow = Window & {
  monaco?: {
    editor?: {
      getModels?: () => Array<{ getValue: () => string }>;
    };
  };
};

let lastCode: string | undefined;

function readCode(): string | undefined {
  const code = (window as MonacoWindow).monaco?.editor?.getModels?.()[0]?.getValue();
  return typeof code === "string" ? code : undefined;
}

function postCode(code: string): void {
  lastCode = code;
  window.postMessage({ type: "LC_GH_CODE", code }, "*");
}

window.addEventListener("message", (event) => {
  if (event.source !== window || event.data?.type !== "LC_GH_CODE_REQUEST") return;
  const code = readCode();
  if (code !== undefined) postCode(code);
});

window.setInterval(() => {
  const code = readCode();
  if (code === undefined || code === lastCode) return;
  postCode(code);
}, 500);
