export function isValidBranchName(branch: string): boolean {
  if (
    branch.length === 0
    || branch.length > 255
    || !/^[A-Za-z0-9._/-]+$/.test(branch)
    || branch.startsWith("/")
    || branch.endsWith("/")
    || branch.includes("//")
    || branch.includes("..")
    || branch.includes("@{")
  ) {
    return false;
  }
  return branch.split("/").every((part) => part.length > 0 && !part.startsWith(".") && !part.endsWith(".") && !part.endsWith(".lock"));
}
