const key = "rumbarangay.fullscreen.seen";
let seen = false;
export function canRecommend() {
  return (
    typeof document.documentElement.requestFullscreen === "function" &&
    document.fullscreenEnabled !== false &&
    !matchMedia("(display-mode: standalone)").matches &&
    !matchMedia("(display-mode: fullscreen)").matches &&
    !(navigator as Navigator & { standalone?: boolean }).standalone &&
    !document.fullscreenElement
  );
}
export function initialPrompt() {
  if (!matchMedia("(pointer: coarse)").matches || !canRecommend()) return false;
  try {
    seen = seen || sessionStorage.getItem(key) === "1";
  } catch {
    /* Use memory if storage is restricted. */
  }
  return !seen;
}
export function rememberChoice() {
  seen = true;
  try {
    sessionStorage.setItem(key, "1");
  } catch {
    /* Memory covers the current page. */
  }
}
