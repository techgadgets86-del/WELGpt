const { contextBridge } = require("electron");

contextBridge.exposeInMainWorld("welgptDesktop", {
  isWindowsDesktop: true,
  platform: process.platform,
});
