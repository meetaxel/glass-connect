const { contextBridge, ipcRenderer, webUtils } = require("electron");

// The only way from the window to the system. Matches Bridge in src/backend/desktop.ts.
contextBridge.exposeInMainWorld("glassConnect", {
  onEvent(listener) {
    ipcRenderer.on("event", (_e, event) => listener(event));
    ipcRenderer.send("ready");
  },
  act: (action) => ipcRenderer.send("act", action),
  list: (device, path) => ipcRenderer.invoke("list", device, path),
  clipboard: () => ipcRenderer.invoke("clipboard"),
  pathOf: (file) => webUtils.getPathForFile(file),
});
