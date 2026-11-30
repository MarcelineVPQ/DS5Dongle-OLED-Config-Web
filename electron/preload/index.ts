// Sandboxed preload: the renderer's only door to the main process. It exposes a
// fixed, typed object (src/desktop/api.ts) with one function per IPC channel and
// never hands the page the IPC object itself. Device access does not go through
// here: the page uses WebUSB, which the main process limits to the dongle and
// the RP2350 boot device.
import { contextBridge, ipcRenderer, type IpcRendererEvent } from "electron";
import {
  IPC,
  type DesktopApi,
  type DesktopSettings,
  type FirmwareHoldState,
  type KeysRelayStatus,
  type MainErrorKey,
  type MainNoticeKey,
  type ProtonProgress,
  type TrayCommand,
  type UpdateState,
} from "../../src/desktop/api";
import type { DesktopPalette } from "../../src/desktop/theme/desktopPalette";

const api: DesktopApi = {
  platform: process.platform,
  arch: process.arch,
  reportStatus: (status) => ipcRenderer.send(IPC.reportStatus, status),
  setTrayIcon: (pngDataUrl) => ipcRenderer.send(IPC.setTrayIcon, pngDataUrl),
  onTrayCommand: (listener) => {
    const handler = (_event: IpcRendererEvent, command: TrayCommand) => listener(command);
    // lifetime: OK — removed by the unsubscribe it returns (the caller cleans up on unmount)
    ipcRenderer.on(IPC.trayCommand, handler);
    return () => ipcRenderer.removeListener(IPC.trayCommand, handler);
  },
  onShowError: (listener) => {
    const handler = (_event: IpcRendererEvent, key: MainErrorKey) => listener(key);
    // lifetime: OK — removed by the unsubscribe it returns (the caller cleans up on unmount)
    ipcRenderer.on(IPC.showError, handler);
    return () => ipcRenderer.removeListener(IPC.showError, handler);
  },
  onShowNotice: (listener) => {
    const handler = (_event: IpcRendererEvent, key: MainNoticeKey) => listener(key);
    // lifetime: OK — removed by the unsubscribe it returns (the caller cleans up on unmount)
    ipcRenderer.on(IPC.showNotice, handler);
    return () => ipcRenderer.removeListener(IPC.showNotice, handler);
  },
  onHeadsetSwitched: (listener) => {
    const handler = () => listener();
    // lifetime: OK — removed by the unsubscribe it returns (the caller cleans up on unmount)
    ipcRenderer.on(IPC.headsetSwitched, handler);
    return () => ipcRenderer.removeListener(IPC.headsetSwitched, handler);
  },
  onGpuTurnedOff: (listener) => {
    const handler = () => listener();
    // lifetime: OK — removed by the unsubscribe it returns (the caller cleans up on unmount)
    ipcRenderer.on(IPC.gpuTurnedOff, handler);
    return () => ipcRenderer.removeListener(IPC.gpuTurnedOff, handler);
  },
  headsetUndo: () => ipcRenderer.invoke(IPC.headsetUndo),
  setHeadsetHint: (headphones) => ipcRenderer.send(IPC.headsetHint, headphones),
  getSettings: () => ipcRenderer.invoke(IPC.getSettings),
  recoveredFiles: () => ipcRenderer.invoke(IPC.recoveredFiles),
  setSetting: (key, value) => ipcRenderer.invoke(IPC.setSetting, { key, value }),
  onSettingsChanged: (listener) => {
    const handler = (_event: IpcRendererEvent, settings: DesktopSettings) => listener(settings);
    // lifetime: OK — removed by the unsubscribe it returns (the caller cleans up on unmount)
    ipcRenderer.on(IPC.settingsChanged, handler);
    return () => ipcRenderer.removeListener(IPC.settingsChanged, handler);
  },
  usbAccessInstalled: () => ipcRenderer.invoke(IPC.usbAccessInstalled),
  boardHolders: () => ipcRenderer.invoke(IPC.boardHolders),
  keysRelayRefresh: () => ipcRenderer.invoke(IPC.keysRelayRefresh),
  onKeysRelayChanged: (listener) => {
    const handler = (_event: IpcRendererEvent, status: KeysRelayStatus) => listener(status);
    // lifetime: OK — removed by the unsubscribe it returns (the caller cleans up on unmount)
    ipcRenderer.on(IPC.keysRelayChanged, handler);
    return () => ipcRenderer.removeListener(IPC.keysRelayChanged, handler);
  },
  setupUsbAccess: () => ipcRenderer.invoke(IPC.setupUsbAccess),
  usbAccessFiles: () => ipcRenderer.invoke(IPC.usbAccessFiles),
  removeUsbAccess: () => ipcRenderer.invoke(IPC.removeUsbAccess),
  repairWindowsUsb: () => ipcRenderer.invoke(IPC.repairWindowsUsb),
  appVersion: ipcRenderer.sendSync(IPC.appVersion) as string,
  checkForUpdates: () => ipcRenderer.invoke(IPC.checkForUpdates),
  getUpdateState: () => ipcRenderer.invoke(IPC.getUpdateState),
  installUpdate: () => ipcRenderer.invoke(IPC.installUpdate),
  backToStable: () => ipcRenderer.invoke(IPC.backToStable),
  devChannelPreview: (asked) => ipcRenderer.invoke(IPC.devChannelPreview, asked),
  restartToUpdate: () => ipcRenderer.send(IPC.restartToUpdate),
  onUpdateState: (listener) => {
    const handler = (_event: IpcRendererEvent, state: UpdateState) => listener(state);
    // lifetime: OK — removed by the unsubscribe it returns (the caller cleans up on unmount)
    ipcRenderer.on(IPC.updateState, handler);
    return () => ipcRenderer.removeListener(IPC.updateState, handler);
  },
  latestFirmware: (asked, board) => ipcRenderer.invoke(IPC.latestFirmware, { asked, board }),
  officialControllerFirmware: (asked) => ipcRenderer.invoke(IPC.officialControllerFirmware, asked),
  downloadFirmware: (shown) => ipcRenderer.invoke(IPC.downloadFirmware, shown),
  setFirmwareWriting: (writing) => ipcRenderer.send(IPC.setFirmwareWriting, writing),
  getFirmwareHold: () => ipcRenderer.invoke(IPC.getFirmwareHold),
  onFirmwareHold: (listener) => {
    const handler = (_event: IpcRendererEvent, state: FirmwareHoldState) => listener(state);
    // lifetime: OK — removed by the unsubscribe it returns (the caller cleans up on unmount)
    ipcRenderer.on(IPC.firmwareHold, handler);
    return () => ipcRenderer.removeListener(IPC.firmwareHold, handler);
  },
  getDesktopPalette: () => ipcRenderer.invoke(IPC.getDesktopPalette),
  onDesktopPalette: (listener) => {
    const handler = (_event: IpcRendererEvent, palette: DesktopPalette | null) => listener(palette);
    // lifetime: OK — removed by the unsubscribe it returns (the caller cleans up on unmount)
    ipcRenderer.on(IPC.desktopPalette, handler);
    return () => ipcRenderer.removeListener(IPC.desktopPalette, handler);
  },
  onWindowVisible: (listener) => {
    const handler = (_event: IpcRendererEvent, visible: boolean) => listener(visible);
    // lifetime: OK — removed by the unsubscribe it returns (the caller cleans up on unmount)
    ipcRenderer.on(IPC.windowVisible, handler);
    return () => ipcRenderer.removeListener(IPC.windowVisible, handler);
  },
  gamesScan: () => ipcRenderer.invoke(IPC.gamesScan),
  gamesApply: (request) => ipcRenderer.invoke(IPC.gamesApply, request),
  gamesUndo: (request) => ipcRenderer.invoke(IPC.gamesUndo, request),
  gamesBackups: () => ipcRenderer.invoke(IPC.gamesBackups),
  gamesRunningLaunchers: () => ipcRenderer.invoke(IPC.gamesRunningLaunchers),
  installProton: () => ipcRenderer.invoke(IPC.installProton),
  removeProton: (name) => ipcRenderer.invoke(IPC.removeProton, name),
  onProtonProgress: (listener) => {
    const handler = (_event: IpcRendererEvent, progress: ProtonProgress) => listener(progress);
    // lifetime: OK — removed by the unsubscribe it returns (the caller cleans up on unmount)
    ipcRenderer.on(IPC.protonProgress, handler);
    return () => ipcRenderer.removeListener(IPC.protonProgress, handler);
  },
  gamesDetails: () => ipcRenderer.invoke(IPC.gamesDetails),
  gamesRunning: () => ipcRenderer.invoke(IPC.gamesRunning),
  onRunningGame: (listener) => {
    const handler = (_event: IpcRendererEvent, key: string | null) => listener(key);
    // lifetime: OK — removed by the unsubscribe it returns (the caller cleans up on unmount)
    ipcRenderer.on(IPC.runningGame, handler);
    return () => ipcRenderer.removeListener(IPC.runningGame, handler);
  },
  libraryGet: () => ipcRenderer.invoke(IPC.libraryGet),
  librarySetProfile: (update) => ipcRenderer.invoke(IPC.librarySetProfile, update),
  libraryDeleteProfile: (gameKey) => ipcRenderer.invoke(IPC.libraryDeleteProfile, gameKey),
  librarySetMine: (update) => ipcRenderer.invoke(IPC.librarySetMine, update),
  librarySetRestore: (restore) => ipcRenderer.invoke(IPC.librarySetRestore, restore),
  librarySetLayout: (layout) => ipcRenderer.invoke(IPC.librarySetLayout, layout),
  libraryDeleteLayout: (id) => ipcRenderer.invoke(IPC.libraryDeleteLayout, id),
  gameAction: (update) => ipcRenderer.invoke(IPC.gameAction, update),
  gameArtColor: (gameKey) => ipcRenderer.invoke(IPC.gameArtColor, gameKey),
  // Dev builds only: a release registers no handler for it (electron/main/devTools.ts).
  devFakeGames: (change) => ipcRenderer.invoke(IPC.devFakeGames, change),
  saveOledImage: (image) => ipcRenderer.invoke(IPC.saveOledImage, image),
  copyOledImage: (png) => ipcRenderer.invoke(IPC.copyOledImage, png),
};

contextBridge.exposeInMainWorld("desktop", api);
