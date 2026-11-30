const { contextBridge, ipcRenderer } = require("electron");
// This preload belongs only to the bundled file:// settings page. Never attach
// it to local/remote application content.
contextBridge.exposeInMainWorld("proMediaNetwork", {
  state: () => ipcRenderer.invoke("desktop-network:state"),
  test: (url) => ipcRenderer.invoke("desktop-network:test", url),
  save: (config) => ipcRenderer.invoke("desktop-network:save", config),
});
