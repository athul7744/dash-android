/** Android runs this page without a screen while Dash is closed, so nothing on it is ever seen. */
export const BACKGROUND_PATH = "/background";

export function onBackgroundPage(): boolean {
  return window.location.pathname === BACKGROUND_PATH;
}
