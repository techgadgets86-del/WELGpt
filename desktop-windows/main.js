const { app, BrowserWindow, Tray, Menu, nativeImage, shell } = require("electron");
const path = require("path");

const APP_URL = "https://app.welgpt.space/?source=windows-desktop";
const ICON_PATH = path.join(__dirname, "assets", "welgpt.ico");

let mainWindow = null;
let tray = null;
let isQuitting = false;

app.setAppUserModelId("space.welgpt.desktop");

const gotSingleInstanceLock = app.requestSingleInstanceLock();
if (!gotSingleInstanceLock) {
  app.quit();
} else {
  app.on("second-instance", () => {
    if (mainWindow) {
      if (mainWindow.isMinimized()) mainWindow.restore();
      mainWindow.show();
      mainWindow.focus();
    }
  });
}

function createWindow(targetUrl = APP_URL) {
  const icon = nativeImage.createFromPath(ICON_PATH);

  mainWindow = new BrowserWindow({
    width: 1220,
    height: 820,
    minWidth: 420,
    minHeight: 620,
    title: "WelGPT — WelBuddy AI Desktop",
    backgroundColor: "#0a0a1a",
    autoHideMenuBar: true,
    icon: icon.isEmpty() ? undefined : icon,
    webPreferences: {
      preload: path.join(__dirname, "preload.js"),
      contextIsolation: true,
      nodeIntegration: false,
      sandbox: true,
    },
  });

  mainWindow.loadURL(targetUrl);

  // Open external third-party URLs (OAuth helpers, checkout, docs) in default Windows browser when appropriate
  mainWindow.webContents.setWindowOpenHandler(({ url }) => {
    try {
      const parsed = new URL(url);
      if (parsed.hostname === "app.welgpt.space" || parsed.hostname.endsWith(".firebaseapp.com") || parsed.hostname === "accounts.google.com") {
        return { action: "allow" };
      }
      shell.openExternal(url);
      return { action: "deny" };
    } catch {
      return { action: "deny" };
    }
  });

  mainWindow.webContents.on("did-fail-load", (_event, errorCode) => {
    if (errorCode === -3) return; // Ignore benign aborted navigations
    const offlineHtml = `
      <!doctype html>
      <html>
        <head><meta charset="utf-8"><title>WelGPT Offline</title></head>
        <body style="margin:0;background:#0a0a1a;color:#fff;font-family:Segoe UI,sans-serif;display:flex;align-items:center;justify-content:center;height:100vh;text-align:center;">
          <div style="max-width:420px;padding:32px;border:1px solid rgba(255,255,255,0.12);border-radius:20px;background:#111127;">
            <h2 style="margin:0 0 10px;">Unable to Reach WelGPT</h2>
            <p style="color:#9ca3af;font-size:14px;line-height:1.5;">Check your internet connection and click Retry to reconnect your desktop workspace.</p>
            <button onclick="location.href='${APP_URL}'" style="margin-top:16px;padding:10px 22px;border:none;border-radius:12px;background:#7c3aed;color:#fff;font-weight:700;cursor:pointer;">Retry</button>
          </div>
        </body>
      </html>`;
    mainWindow.loadURL("data:text/html;charset=utf-8," + encodeURIComponent(offlineHtml));
  });

  // Keep running in system tray on close so Windows background alerts remain responsive
  mainWindow.on("close", (event) => {
    if (!isQuitting) {
      event.preventDefault();
      mainWindow.hide();
    }
  });
}

function createTray() {
  const icon = nativeImage.createFromPath(ICON_PATH);
  tray = new Tray(icon.isEmpty() ? nativeImage.createEmpty() : icon);
  tray.setToolTip("WelGPT — WelBuddy AI Co-Pilot");

  const contextMenu = Menu.buildFromTemplate([
    {
      label: "Open WelGPT",
      click: () => {
        if (mainWindow) {
          mainWindow.show();
          mainWindow.focus();
        }
      },
    },
    {
      label: "WelBuddy Co-Pilot",
      click: () => {
        if (mainWindow) {
          mainWindow.loadURL("https://app.welgpt.space/coach?source=windows-desktop");
          mainWindow.show();
          mainWindow.focus();
        }
      },
    },
    {
      label: "Daily Routine",
      click: () => {
        if (mainWindow) {
          mainWindow.loadURL("https://app.welgpt.space/routine?source=windows-desktop");
          mainWindow.show();
          mainWindow.focus();
        }
      },
    },
    { type: "separator" },
    {
      label: "Quit WelGPT",
      click: () => {
        isQuitting = true;
        app.quit();
      },
    },
  ]);

  tray.setContextMenu(contextMenu);
  tray.on("click", () => {
    if (mainWindow) {
      mainWindow.isVisible() ? mainWindow.focus() : mainWindow.show();
    }
  });
}

app.whenReady().then(() => {
  createWindow();
  createTray();
});

app.on("before-quit", () => {
  isQuitting = true;
});

app.on("activate", () => {
  if (BrowserWindow.getAllWindows().length === 0) {
    createWindow();
  } else if (mainWindow) {
    mainWindow.show();
  }
});
