import nativeText from "./native-text.cjs";

/** IntelliAI's own Windows notification-area identity, kept across restarts. Windows ties the GUID of an unsigned
 * executable to that executable's path, so a GUID another path already holds (another build, a moved install) makes
 * the icon fail to appear: then the tray is created without one. */
export const TRAY_GUID = "72aeb23a-76c9-47ac-926a-0738400730bd";

export function createSystemTray({ Tray, Menu, nativeImage, iconPath, getWindow, onQuit, t = nativeText.englishText.t }) {
  const icon = nativeImage.createFromPath(iconPath).resize({ width: 20, height: 20 });
  let tray;
  try { tray = new Tray(icon, TRAY_GUID); } catch { tray = new Tray(icon); }
  let hidden = false;
  const show = () => {
    const win = getWindow();
    if (!win || win.isDestroyed()) return false;
    hidden = false;
    win.setSkipTaskbar(false);
    if (win.isMinimized()) win.restore();
    win.show();
    win.focus();
    return true;
  };
  const label = () => tray.setContextMenu(Menu.buildFromTemplate([
    { label: t("native.tray.open"), click: show },
    { type: "separator" },
    { label: t("native.tray.quit"), click: onQuit },
  ]));
  tray.setToolTip("IntelliAI");
  label();
  tray.on("click", show);
  tray.on("double-click", show);
  return {
    show,
    hide(win) { hidden = true; win.setSkipTaskbar(true); win.hide(); },
    isHidden() { return hidden; },
    windowShown(win) { hidden = false; win.setSkipTaskbar(false); },
    relabel() { if (!tray.isDestroyed()) label(); },
    destroy() { if (!tray.isDestroyed()) tray.destroy(); },
  };
}
