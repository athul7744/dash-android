/** Android runs `/background` without a screen while Dash is closed, so nothing on it is ever seen. */
export function onBackgroundPage(): boolean {
  return window.location.pathname === "/background";
}
