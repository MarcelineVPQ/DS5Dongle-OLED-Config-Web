// IPC from the renderer. Every message is checked against its sender (our own
// window, on our own page) and its payload schema before anything acts on it.
import type { Recovered } from "../../src/persisted";
import { ipcMain, type IpcMainEvent, type IpcMainInvokeEvent, type WebContents } from "electron";
import {
  ButtonLayoutSchema,
  GameKeySchema,
  LayoutIdSchema,
  LibraryFileSchema,
  MineSchema,
  ProfileSettingsSchema,
  type LibraryFile,
  type Mine,
  type ProfileSettings,
} from "../../src/desktop/games/library";
import { FAKE_GAMES_HDR, type DevChannelAnswer, type DevFakeGamesChange, type DevFakeGamesState } from "../../src/desktop/api";
import { GAME_ACTIONS, type GameAction, type GameInfo } from "../../src/desktop/games/types";
import { z } from "zod";
import { BoardIdentity } from "../../src/update/boardIdentity";
import { PROTON_NAME } from "../../src/update/manifest";
import {
  IPC,
  type DesktopSettings,
  type DeviceStatus,
  type GameBackup,
  type FirmwareHoldState,
  type FirmwareDownload,
  type FirmwareLookup,
  type LatestFirmware,
  type OfficialFirmwareLookup,
  type ProtonInstallResult,
  type ProtonRemoveResult,
  type UndoResult,
  type UpdateState,
} from "../../src/desktop/api";
import type { ApplyResult, GamesReport, LauncherId, RestartList } from "../../src/desktop/games/types";
import { BACKUP_ID } from "./games/backup";
import { SettingUpdate } from "./settings";
import { logged } from "../../src/errorText";
import { BAD_REQUEST, type BoardHolder, type KeysRelayStatus, type SaveOledResult } from "../../src/desktop/api";
import { OledImageSchema, OledPngSchema, type OledImage } from "./oledShare";

// A request from our own page that doesn't fit its schema is an app bug: the
// details are logged, and the page gets BAD_REQUEST, which it shows in plain
// words (desktop.errors.badRequest) instead of a raw ZodError (the error pass;
// Apply's graphics-mode ids were rejected that way with no message).
export function parseRequest<T>(channel: string, schema: z.ZodType<T>, raw: unknown): T {
  // error: SHOWN — desktop.errors.badRequest (the page maps BAD_REQUEST to it)
  const r = schema.safeParse(raw);
  if (!r.success) {
    logged(`${channel}: the request doesn't fit its schema`)(z.prettifyError(r.error));
    throw new Error(BAD_REQUEST);
  }
  return r.data;
}

export const ProtonNameSchema = z.string().max(100).regex(PROTON_NAME);

export const DeviceStatusSchema = z.strictObject({
  dongle: z.boolean(),
  controller: z.boolean(),
  slot: z.number().int().min(-1).max(3),
  firmware: z.string().max(64).nullable(),
  power: z.enum(["charging", "pluggedIn", "full"]).nullable(),
  battery: z.number().int().min(0).max(100).nullable(),
  board: z.string().max(64).nullable(),
});

// A small PNG only: data URL, base64 alphabet, size-capped.
export const TrayIconSchema = z
  .string()
  .max(256 * 1024)
  .regex(/^data:image\/png;base64,[A-Za-z0-9+/]+=*$/);

// Games page: the renderer names fixes by id only (resolved against a fresh
// scan in the main process), never a path or a value.
export const FixIdsSchema = z
  .array(
    z
      .string()
      .max(200)
      // Same shapes games.ts builds (a test checks every id a scan produces passes).
      .regex(
        /^(steam|heroic|lutris)-[0-9a-f]{8}:(default|runner:[\w.-]+|input:\d+|env:[\w.-]+|xinput:[\w.-]+|hdr:[\w.-]+|mode:[\w.-]+|proton:[\w.-]+:[0-9a-f]{8})$|^system:audio-(rule|profile|volume):[0-9a-f]{8}$/,
      ),
  )
  .max(500);
// The firmware the user confirmed (latestFirmware's `latest`, sent back).
export const ShownFirmwareSchema = z.strictObject({
  version: z.string().max(64),
  notesUrl: z.string().max(2048).optional(),
  source: z.enum(["bundled", "online"]),
  sha256: z
    .string()
    .regex(/^[0-9a-f]{64}$/)
    .optional(),
  channel: z.enum(["stable", "dev"]).optional(),
  board: z.string().max(32),
  newestStable: z.string().max(64).optional(),
});
// A firmware lookup: "asked" (a check button) and the board the offer is for.
export const LatestFirmwareSchema = z.strictObject({ asked: z.boolean(), board: BoardIdentity });
export const BackupIdSchema = z.string().regex(BACKUP_ID);
// The running launchers the page said it will close and reopen for the change.
const RestartSchema = z.array(z.enum(["steam", "heroic", "lutris"])).max(3);
export const ApplyRequestSchema = z.strictObject({ fixIds: FixIdsSchema, restart: RestartSchema });
export const UndoRequestSchema = z.strictObject({ backupId: BackupIdSchema, restart: RestartSchema });
// Games library: keys from the scan, a title for display, schema-checked data.
const TitleSchema = z.string().min(1).max(300);
export const SetProfileSchema = z.strictObject({ gameKey: GameKeySchema, title: TitleSchema, settings: ProfileSettingsSchema });
export const SetMineSchema = z.strictObject({ gameKey: GameKeySchema, title: TitleSchema, mine: MineSchema });
export const GameActionSchema = z.strictObject({ gameKey: GameKeySchema, action: z.enum(GAME_ACTIONS) });
export const RestoreSchema = LibraryFileSchema.shape.restore.unwrap().nullable();
// Developer card → Fake games (dev builds only): the switch, the game shown
// as running (a fake game's key, or null), the fake computer's HDR setup.
export const DevFakeGamesSchema = z.strictObject({ on: z.boolean().optional(), running: GameKeySchema.nullable().optional(), hdr: z.enum(FAKE_GAMES_HDR).optional() });
export const SetLayoutSchema = z.strictObject({
  id: LayoutIdSchema,
  name: ButtonLayoutSchema.shape.name,
  table: ButtonLayoutSchema.shape.table,
  extra: ButtonLayoutSchema.shape.extra,
  set: ButtonLayoutSchema.shape.set,
});

export interface IpcHandlers {
  gamesDetails: () => Record<string, GameInfo>;
  gamesRunning: () => string | null;
  libraryGet: () => LibraryFile | Promise<LibraryFile>;
  librarySetProfile: (u: { gameKey: string; title: string; settings: ProfileSettings }) => LibraryFile;
  libraryDeleteProfile: (gameKey: string) => LibraryFile;
  librarySetMine: (u: { gameKey: string; title: string; mine: Mine }) => LibraryFile;
  librarySetRestore: (r: LibraryFile["restore"] | null) => LibraryFile;
  librarySetLayout: (u: { id: string; name: string; table: number[]; extra?: number[]; set?: string }) => LibraryFile;
  libraryDeleteLayout: (id: string) => LibraryFile;
  gameAction: (u: { gameKey: string; action: GameAction }) => Promise<boolean>;
  gameArtColor: (gameKey: string) => string | null | Promise<string | null>;
  // Dev builds only (index.ts passes it when DEV_TOOLS_BUILT): without it the channel isn't registered.
  devFakeGames?: (change: DevFakeGamesChange) => Promise<DevFakeGamesState>;
  isTrusted: (sender: WebContents, frameUrl: string) => boolean;
  onStatus: (status: DeviceStatus) => void;
  onTrayIcon: (pngDataUrl: string) => void;
  getSettings: () => DesktopSettings;
  recoveredFiles: () => Recovered[];
  setSetting: <K extends keyof DesktopSettings>(key: K, value: DesktopSettings[K]) => DesktopSettings;
  usbAccessInstalled: () => boolean;
  boardHolders: () => Promise<BoardHolder[]>;
  keysRelayRefresh: () => Promise<KeysRelayStatus>;
  // error: SHOWN — desktop.usbAccess.result.* (keyed text) under Set up USB access (UsbAccessSetup)
  setupUsbAccess: () => Promise<{ ok: boolean; message: string }>;
  usbAccessFiles: () => string[];
  // error: SHOWN — desktop.usbAccess.remove.* (keyed text) under Set up USB access (UsbAccessSetup)
  removeUsbAccess: () => Promise<{ ok: boolean; message: string }>;
  // error: SHOWN — desktop.windowsUsb.result.* (keyed text) under the Windows USB repair (WindowsUsbRepair)
  repairWindowsUsb: () => Promise<{ ok: boolean; message: string }>;
  appVersion: () => string;
  checkForUpdates: () => Promise<UpdateState>;
  getUpdateState: () => UpdateState;
  installUpdate: () => Promise<UpdateState>;
  backToStable: () => Promise<UpdateState>;
  devChannelPreview: (asked: boolean) => Promise<DevChannelAnswer>;
  restartToUpdate: () => void;
  // Linux (headsetProfile.ts): Undo of the first stereo switch, and the live input's headset bit.
  headsetUndo: () => Promise<boolean>;
  headsetHint: (headphones: boolean | null) => void;
  latestFirmware: (request: z.infer<typeof LatestFirmwareSchema>) => Promise<FirmwareLookup>;
  officialControllerFirmware: (asked: boolean) => Promise<OfficialFirmwareLookup>;
  downloadFirmware: (shown: LatestFirmware) => Promise<FirmwareDownload>;
  setFirmwareWriting: (writing: boolean) => void;
  getFirmwareHold: () => FirmwareHoldState;
  getDesktopPalette: () => Promise<unknown>;
  gamesScan: () => Promise<GamesReport>;
  gamesApply: (request: { fixIds: string[]; restart: RestartList }) => Promise<ApplyResult>;
  gamesUndo: (request: { backupId: string; restart: RestartList }) => Promise<UndoResult>;
  gamesBackups: () => GameBackup[];
  gamesRunningLaunchers: () => LauncherId[] | Promise<LauncherId[]>;
  installProton: () => Promise<ProtonInstallResult>;
  removeProton: (name: string) => Promise<ProtonRemoveResult>;
  // Share your OLED (oledShare.ts): `sender` is the asking page, for a modal save dialog.
  saveOledImage: (image: OledImage, sender: WebContents) => Promise<SaveOledResult>;
  copyOledImage: (png: Uint8Array) => Promise<void>;
}

export function registerIpc(h: IpcHandlers): void {
  const trusted = (event: IpcMainEvent | IpcMainInvokeEvent) => h.isTrusted(event.sender, event.senderFrame?.url ?? "");

  // lifetime: NOT-WORTH — registered once by registerIpc(), lives until quit
  // error: LOGGED-OK — a status that doesn't fit is logged (an app bug); the tray keeps its last status
  ipcMain.on(IPC.reportStatus, (event, raw: unknown) => {
    if (!trusted(event)) return;
    // error: LOGGED-OK — our own page's status report not fitting is an app bug, logged; the tray keeps its last status
    const status = DeviceStatusSchema.safeParse(raw);
    if (status.success) h.onStatus(status.data);
    else logged("reportStatus: the status doesn't fit its schema")(z.prettifyError(status.error));
  });

  // lifetime: NOT-WORTH — registered once by registerIpc(), lives until quit
  // error: LOGGED-OK — an icon that doesn't fit is logged (an app bug); the tray keeps its last icon
  ipcMain.on(IPC.setTrayIcon, (event, raw: unknown) => {
    if (!trusted(event)) return;
    // error: LOGGED-OK — an icon from our own page that doesn't fit is an app bug, logged; the tray keeps its last icon
    const icon = TrayIconSchema.safeParse(raw);
    if (icon.success) h.onTrayIcon(icon.data);
    else logged("setTrayIcon: the icon doesn't fit its schema")(z.prettifyError(icon.error));
  });

  // lifetime: NOT-WORTH — registered once by registerIpc(), lives until quit
  ipcMain.handle(IPC.getSettings, (event) => {
    if (!trusted(event)) throw new Error("untrusted sender");
    return h.getSettings();
  });

  // lifetime: NOT-WORTH — registered once by registerIpc(), lives until quit
  // error: NOT-WORTH — a synchronous read of a constant; an untrusted sender gets ""
  ipcMain.on(IPC.appVersion, (event) => {
    event.returnValue = trusted(event) ? h.appVersion() : "";
  });

  const invoke = (channel: string, run: () => unknown) =>
    // lifetime: NOT-WORTH — one handler per channel, registered once by registerIpc(), lives until quit
    ipcMain.handle(channel, (event) => {
      if (!trusted(event)) throw new Error("untrusted sender");
      return run();
    });
  invoke(IPC.checkForUpdates, h.checkForUpdates);
  invoke(IPC.getUpdateState, h.getUpdateState);
  invoke(IPC.installUpdate, h.installUpdate);
  invoke(IPC.backToStable, h.backToStable);
  invoke(IPC.getDesktopPalette, h.getDesktopPalette);
  invoke(IPC.recoveredFiles, h.recoveredFiles);
  invoke(IPC.headsetUndo, h.headsetUndo);

  invoke(IPC.getFirmwareHold, h.getFirmwareHold);
  // lifetime: NOT-WORTH — registered once by registerIpc(), lives until quit
  // error: LOGGED-OK — a value that doesn't fit is logged (an app bug)
  ipcMain.on(IPC.setFirmwareWriting, (event, raw: unknown) => {
    if (!trusted(event)) return;
    // error: LOGGED-OK — only our own page sends it, always a boolean; a misfit is an app bug, logged
    const writing = z.boolean().safeParse(raw);
    if (writing.success) h.setFirmwareWriting(writing.data);
    else logged("setFirmwareWriting: not a boolean")(z.prettifyError(writing.error));
  });

  // lifetime: NOT-WORTH — registered once by registerIpc(), lives until quit
  // error: LOGGED-OK — a value that doesn't fit is logged (an app bug); the jack is then taken as unknown, as before
  ipcMain.on(IPC.headsetHint, (event, raw: unknown) => {
    if (!trusted(event)) return;
    // error: LOGGED-OK — only our own page sends it, always a boolean or null; a misfit is an app bug, logged
    const headphones = z.boolean().nullable().safeParse(raw);
    if (headphones.success) h.headsetHint(headphones.data);
    else logged("headsetHint: not a boolean or null")(z.prettifyError(headphones.error));
  });

  // lifetime: NOT-WORTH — registered once by registerIpc(), lives until quit
  // error: NOT-WORTH — no payload to reject; an untrusted sender is ignored, as for every channel
  ipcMain.on(IPC.restartToUpdate, (event) => {
    if (trusted(event)) h.restartToUpdate();
  });

  // lifetime: NOT-WORTH — registered once by registerIpc(), lives until quit
  ipcMain.handle(IPC.usbAccessInstalled, (event) => {
    if (!trusted(event)) throw new Error("untrusted sender");
    return h.usbAccessInstalled();
  });

  // lifetime: NOT-WORTH — registered once by registerIpc(), lives until quit
  ipcMain.handle(IPC.setupUsbAccess, (event) => {
    if (!trusted(event)) throw new Error("untrusted sender");
    return h.setupUsbAccess();
  });

  // lifetime: NOT-WORTH — registered once by registerIpc(), lives until quit
  ipcMain.handle(IPC.repairWindowsUsb, (event) => {
    if (!trusted(event)) throw new Error("untrusted sender");
    return h.repairWindowsUsb();
  });

  invoke(IPC.boardHolders, h.boardHolders);
  invoke(IPC.keysRelayRefresh, h.keysRelayRefresh);
  invoke(IPC.gamesScan, h.gamesScan);
  invoke(IPC.gamesBackups, h.gamesBackups);
  invoke(IPC.gamesRunningLaunchers, h.gamesRunningLaunchers);
  invoke(IPC.installProton, h.installProton);
  invoke(IPC.usbAccessFiles, h.usbAccessFiles);
  invoke(IPC.removeUsbAccess, h.removeUsbAccess);
  const invokeWith = <T>(channel: string, schema: z.ZodType<T>, run: (value: T) => unknown) =>
    // lifetime: NOT-WORTH — one handler per channel, registered once by registerIpc(), lives until quit
    ipcMain.handle(channel, (event, raw: unknown) => {
      if (!trusted(event)) throw new Error("untrusted sender");
      return run(parseRequest(channel, schema, raw));
    });
  invokeWith(IPC.gamesApply, ApplyRequestSchema, h.gamesApply);
  invokeWith(IPC.gamesUndo, UndoRequestSchema, h.gamesUndo);
  // Only one of our own build names (no "/", so never a path): the service finds it in the launchers' folders.
  invokeWith(IPC.removeProton, ProtonNameSchema, h.removeProton);
  invoke(IPC.gamesDetails, h.gamesDetails);
  invoke(IPC.gamesRunning, h.gamesRunning);
  invoke(IPC.libraryGet, h.libraryGet);
  invokeWith(IPC.librarySetProfile, SetProfileSchema, h.librarySetProfile);
  invokeWith(IPC.libraryDeleteProfile, GameKeySchema, h.libraryDeleteProfile);
  invokeWith(IPC.librarySetMine, SetMineSchema, h.librarySetMine);
  invokeWith(IPC.librarySetRestore, RestoreSchema, h.librarySetRestore);
  invokeWith(IPC.librarySetLayout, SetLayoutSchema, h.librarySetLayout);
  invokeWith(IPC.libraryDeleteLayout, LayoutIdSchema, h.libraryDeleteLayout);
  invokeWith(IPC.gameAction, GameActionSchema, h.gameAction);
  invokeWith(IPC.gameArtColor, GameKeySchema, h.gameArtColor);
  if (h.devFakeGames) invokeWith(IPC.devFakeGames, DevFakeGamesSchema, h.devFakeGames);
  invokeWith(IPC.officialControllerFirmware, z.boolean(), h.officialControllerFirmware);
  invokeWith(IPC.devChannelPreview, z.boolean(), h.devChannelPreview);
  invokeWith(IPC.latestFirmware, LatestFirmwareSchema, h.latestFirmware);
  invokeWith(IPC.downloadFirmware, ShownFirmwareSchema, h.downloadFirmware);
  invokeWith(IPC.copyOledImage, OledPngSchema, h.copyOledImage);

  // Share your OLED: the kind and the bytes only (format and size checked), never a path.
  // lifetime: NOT-WORTH — registered once by registerIpc(), lives until quit
  ipcMain.handle(IPC.saveOledImage, (event, raw: unknown) => {
    if (!trusted(event)) throw new Error("untrusted sender");
    return h.saveOledImage(parseRequest(IPC.saveOledImage, OledImageSchema, raw), event.sender);
  });

  // lifetime: NOT-WORTH — registered once by registerIpc(), lives until quit
  ipcMain.handle(IPC.setSetting, (event, raw: unknown) => {
    if (!trusted(event)) throw new Error("untrusted sender");
    const { key, value } = parseRequest(IPC.setSetting, SettingUpdate, raw);
    return h.setSetting(key, value);
  });
}
