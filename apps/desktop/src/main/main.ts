import fs from 'node:fs';
import path from 'node:path';
import type { AuthTokens, QueuedMutation } from '@10k-soat/api-client';
import {
  app,
  BrowserWindow,
  globalShortcut,
  ipcMain,
  Menu,
  nativeImage,
  Notification,
  safeStorage,
  shell,
  Tray,
} from 'electron';
import { DEFAULT_DESKTOP_API_URL, type TrayAction } from '../shared/desktop-bridge.js';
import { LocalSqliteStore } from './sqlite-store.js';

if (process.platform === 'linux') {
  app.commandLine.appendSwitch('class', '10k-soat');
}

const IS_SMOKE_TEST =
  process.argv.includes('--smoke-test') || process.env.TENK_DESKTOP_SMOKE === '1';

let mainWindow: BrowserWindow | null = null;
let tray: Tray | null = null;
let store: LocalSqliteStore | null = null;
let isQuitting = false;
let currentTrayLabel = '10K SOAT';

function resolveAssetPath(filename: string): string {
  const candidates = [
    path.join(process.resourcesPath ?? '', 'app.asar.unpacked', 'assets', filename),
    path.join(__dirname, '../../assets', filename),
    path.join(process.resourcesPath ?? '', 'assets', filename),
    path.join(process.resourcesPath ?? '', 'app.asar', 'assets', filename),
  ];
  for (const candidate of candidates) {
    if (fs.existsSync(candidate)) return candidate;
  }
  return candidates[1] ?? filename;
}

function resolveWasmPath(): string {
  const unpacked = path.join(
    process.resourcesPath ?? '',
    'app.asar.unpacked',
    'dist',
    'main',
    'sql-wasm.wasm',
  );
  if (fs.existsSync(unpacked)) return unpacked;
  return path.join(__dirname, 'sql-wasm.wasm');
}

function createEncryptor(): {
  encrypt: (plain: string) => string;
  decrypt: (raw: string) => string;
  available: boolean;
} {
  let available = false;
  try {
    available = safeStorage.isEncryptionAvailable();
  } catch {
    available = false;
  }

  return {
    available,
    encrypt: (plain: string) => {
      if (available) {
        try {
          return `enc:${safeStorage.encryptString(plain).toString('base64')}`;
        } catch {
          return `plain:${plain}`;
        }
      }
      return `plain:${plain}`;
    },
    decrypt: (raw: string) => {
      if (raw.startsWith('enc:')) {
        if (!available) {
          throw new Error('OS keyring encryption unavailable to decrypt stored tokens');
        }
        return safeStorage.decryptString(Buffer.from(raw.slice(4), 'base64'));
      }
      if (raw.startsWith('plain:')) {
        return raw.slice(6);
      }
      return raw;
    },
  };
}

function showAndFocusWindow(): void {
  if (!mainWindow) {
    createWindow();
    return;
  }
  if (mainWindow.isMinimized()) {
    mainWindow.restore();
  }
  mainWindow.show();
  mainWindow.focus();
}

function emitTrayAction(action: TrayAction): void {
  showAndFocusWindow();
  mainWindow?.webContents.send('tenk:tray-action', action);
}

function rebuildTrayMenu(isRunning = false): void {
  if (!tray) return;
  const menu = Menu.buildFromTemplate([
    {
      label: isRunning ? `⏱ ${currentTrayLabel}` : '10K SOAT — Desktop',
      enabled: false,
    },
    { type: 'separator' },
    {
      label: 'Open 10K SOAT',
      click: () => showAndFocusWindow(),
    },
    {
      label: 'Open Focus Timer',
      accelerator: 'CommandOrControl+Shift+F',
      click: () => emitTrayAction('open-focus'),
    },
    {
      label: 'Start 2-Min Spark (Atomic Habits)',
      click: () => emitTrayAction('start-spark'),
    },
    {
      label: 'Sync Now',
      click: () => emitTrayAction('sync-now'),
    },
    { type: 'separator' },
    {
      label: 'Quit 10K SOAT',
      click: () => {
        isQuitting = true;
        app.quit();
      },
    },
  ]);
  tray.setContextMenu(menu);
}

function createTray(): void {
  try {
    const iconPath = resolveAssetPath('tray-icon.png');
    const img = fs.existsSync(iconPath)
      ? nativeImage.createFromPath(iconPath)
      : nativeImage.createEmpty();
    tray = new Tray(img);
    tray.setToolTip('10K SOAT — Focus & Mastery');
    tray.on('click', () => showAndFocusWindow());
    rebuildTrayMenu(false);
  } catch (err) {
    console.warn('[10K SOAT Desktop] System tray unavailable:', err);
  }
}

function registerIpcHandlers(sqlite: LocalSqliteStore, encryptionAvailable: boolean): void {
  ipcMain.handle('tenk:get-info', () => ({
    platform: process.platform,
    arch: process.arch,
    appVersion: app.getVersion(),
    electronVersion: process.versions.electron,
    dbPath: sqlite.getStats().dbPath,
    defaultApiUrl: DEFAULT_DESKTOP_API_URL,
    encryptionAvailable,
  }));

  ipcMain.handle('tenk:kv-get', (_e, key: string) => sqlite.getKv(String(key)));
  ipcMain.handle('tenk:kv-set', (_e, key: string, value: string) => {
    sqlite.setKv(String(key), String(value));
  });
  ipcMain.handle('tenk:kv-delete', (_e, key: string) => {
    sqlite.deleteKv(String(key));
  });

  ipcMain.handle('tenk:tokens-get', () => sqlite.getTokens());
  ipcMain.handle('tenk:tokens-set', (_e, tokens: AuthTokens) => {
    sqlite.setTokens(tokens);
  });
  ipcMain.handle('tenk:tokens-clear', () => {
    sqlite.clearTokens();
  });

  ipcMain.handle('tenk:sync-queue-load', () => sqlite.loadSyncQueue());
  ipcMain.handle('tenk:sync-queue-save', (_e, items: QueuedMutation[]) => {
    sqlite.replaceSyncQueue(Array.isArray(items) ? items : []);
  });

  ipcMain.handle('tenk:cache-get', (_e, namespace: string, entityId = 'default') =>
    sqlite.getCache(String(namespace), String(entityId)),
  );
  ipcMain.handle('tenk:cache-set', (_e, namespace: string, entityId: string, data: unknown) => {
    sqlite.setCache(String(namespace), String(entityId), data);
  });
  ipcMain.handle('tenk:cache-clear', () => {
    sqlite.clearCache();
  });
  ipcMain.handle('tenk:clear-user-data', () => {
    sqlite.clearUserData();
  });
  ipcMain.handle('tenk:db-stats', () => sqlite.getStats());

  ipcMain.handle('tenk:show-notification', (_e, payload: { title: string; body: string }) => {
    if (!Notification.isSupported()) return;
    try {
      const iconPath = resolveAssetPath('icon.png');
      const notif = new Notification({
        title: String(payload.title || '10K SOAT'),
        body: String(payload.body || ''),
        icon: fs.existsSync(iconPath) ? iconPath : undefined,
      });
      notif.on('click', () => showAndFocusWindow());
      notif.show();
    } catch (err) {
      console.warn('[10K SOAT Desktop] Notification error:', err);
    }
  });

  ipcMain.handle('tenk:update-tray-status', (_e, payload: { label: string; isRunning: boolean }) => {
    currentTrayLabel = String(payload.label || '10K SOAT');
    if (tray) {
      tray.setToolTip(payload.isRunning ? `10K SOAT — ${currentTrayLabel}` : '10K SOAT — Focus & Mastery');
      rebuildTrayMenu(Boolean(payload.isRunning));
    }
  });

  ipcMain.handle('tenk:open-external', async (_e, url: string) => {
    try {
      const parsed = new URL(String(url));
      if (parsed.protocol === 'https:' || parsed.protocol === 'http:') {
        await shell.openExternal(parsed.toString());
      }
    } catch {
      // Ignore invalid external URLs
    }
  });
}

function createWindow(): BrowserWindow {
  const iconPath = resolveAssetPath('icon.png');
  const appIcon = fs.existsSync(iconPath) ? nativeImage.createFromPath(iconPath) : undefined;
  const win = new BrowserWindow({
    width: 1360,
    height: 860,
    minWidth: 960,
    minHeight: 640,
    show: !IS_SMOKE_TEST,
    title: '10K SOAT',
    backgroundColor: '#f7f8fa',
    icon: appIcon && !appIcon.isEmpty() ? appIcon : undefined,
    webPreferences: {
      preload: path.join(__dirname, 'preload.cjs'),
      contextIsolation: true,
      nodeIntegration: false,
      sandbox: false,
    },
  });

  if (appIcon && !appIcon.isEmpty()) {
    win.setIcon(appIcon);
  }

  win.setMenuBarVisibility(false);

  const rendererUrl = process.env.ELECTRON_RENDERER_URL;
  if (rendererUrl) {
    void win.loadURL(rendererUrl);
  } else {
    void win.loadFile(path.join(__dirname, '../renderer/index.html'));
  }

  win.webContents.setWindowOpenHandler(({ url }) => {
    try {
      const parsed = new URL(url);
      if (parsed.protocol === 'https:' || parsed.protocol === 'http:') {
        void shell.openExternal(parsed.toString());
      }
    } catch {
      // ignore
    }
    return { action: 'deny' };
  });

  win.on('close', (event) => {
    if (!isQuitting && !IS_SMOKE_TEST && tray) {
      event.preventDefault();
      win.hide();
    }
  });

  win.on('closed', () => {
    mainWindow = null;
  });

  mainWindow = win;
  return win;
}

const gotSingleInstanceLock = IS_SMOKE_TEST ? true : app.requestSingleInstanceLock();
if (!gotSingleInstanceLock) {
  app.quit();
} else {
  app.on('second-instance', () => {
    showAndFocusWindow();
  });

  app.whenReady().then(async () => {
    app.setAppUserModelId('uz.tenksoat.desktop');

    const dbPath = path.join(app.getPath('userData'), 'tenk-soat.sqlite');
    const crypto = createEncryptor();
    store = await LocalSqliteStore.open(dbPath, {
      wasmPath: resolveWasmPath(),
      encrypt: crypto.encrypt,
      decrypt: crypto.decrypt,
    });

    registerIpcHandlers(store, crypto.available);
    const win = createWindow();

    if (IS_SMOKE_TEST) {
      const errors: string[] = [];
      win.webContents.on('console-message', (_e, level, message) => {
        if (level >= 3) errors.push(message);
      });
      win.webContents.on('render-process-gone', (_e, details) => {
        errors.push(`render-process-gone: ${details.reason}`);
      });
      win.webContents.once('did-finish-load', async () => {
        // Wait briefly for React to mount and bridge calls to resolve
        await new Promise((r) => setTimeout(r, 800));
        const hasBridge = await win.webContents.executeJavaScript('Boolean(window.tenkDesktop)');
        const rootText: string = await win.webContents.executeJavaScript(
          '(document.getElementById("root")?.innerText || "").trim()',
        );
        const leaksApiUrl =
          rootText.includes('10k-soat-api.vercel.app') || rootText.includes('Backend API URL');
        const stats = store?.getStats();
        const report = {
          ok: errors.length === 0 && hasBridge && rootText.length > 0 && !leaksApiUrl,
          hasBridge,
          rootTextLen: rootText.length,
          leaksApiUrl,
          dbPath: stats?.dbPath,
          dbBytes: stats?.fileSizeBytes,
          errors,
        };
        console.log(`SMOKE_REPORT:${JSON.stringify(report)}`);
        isQuitting = true;
        store?.close();
        app.exit(report.ok ? 0 : 1);
      });
      return;
    }

    createTray();

    try {
      globalShortcut.register('CommandOrControl+Shift+F', () => {
        emitTrayAction('open-focus');
      });
    } catch {
      // Ignore shortcut conflict
    }

    app.on('activate', () => {
      if (BrowserWindow.getAllWindows().length === 0) {
        createWindow();
      } else {
        showAndFocusWindow();
      }
    });
  });

  app.on('before-quit', () => {
    isQuitting = true;
    store?.close();
  });

  app.on('will-quit', () => {
    globalShortcut.unregisterAll();
  });

  app.on('window-all-closed', () => {
    if (process.platform !== 'darwin' && (!tray || isQuitting)) {
      app.quit();
    }
  });
}
