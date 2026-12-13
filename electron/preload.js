const { contextBridge, ipcRenderer } = require("electron");

contextBridge.exposeInMainWorld("schoolLicense", {
  getMachineInfo: () => ipcRenderer.invoke("license:get-machine-info"),
  status: () => ipcRenderer.invoke("license:status"),
  activate: (key) => ipcRenderer.invoke("license:activate", key),
});