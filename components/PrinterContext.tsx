"use client";

import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useRef,
  useState,
  type ReactNode,
} from "react";
import type WebSerialReceiptPrinter from "@point-of-sale/webserial-receipt-printer";
import type WebUSBReceiptPrinter from "@point-of-sale/webusb-receipt-printer";
import {
  buildCutTestBytes,
  buildDrawerTestBytes,
  buildEscPosReceipt,
  buildTestSlipBytes,
  type BillData,
  type PrintControlOptions,
} from "@/lib/escpos";
import {
  DEFAULT_STATION_CONFIG,
  loadStationPrinterConfig,
  PRINTER_PRESETS,
  saveStationPrinterConfig,
  type PrinterPresetId,
  type StationPrinterConfig,
} from "@/lib/printer-config";
import {
  connectGenericWebUsb,
  createWebSerialPrinter,
  createWebUsbPrinter,
  getHardwareNavigator,
  isWebSerialSupported,
  isWebUsbSupported,
  reconnectGenericWebUsb,
  writeGenericWebUsb,
  type GenericUsbHandle,
} from "@/lib/web-print";

export type ConnectionState =
  | "disconnected"
  | "connecting"
  | "connected"
  | "lan-ready"
  | "windows-ready";

export interface PrinterNotice {
  type: "idle" | "success" | "error" | "info";
  message: string;
}

interface PrinterContextValue {
  config: StationPrinterConfig;
  hydrated: boolean;
  connectionState: ConnectionState;
  windowsPrinters: string[];
  loadingPrinters: boolean;
  isBusy: boolean;
  notice: PrinterNotice;
  clearNotice: () => void;
  updateConfig: (patch: Partial<StationPrinterConfig>) => void;
  applyPreset: (presetId: Exclude<PrinterPresetId, "custom">) => void;
  refreshWindowsPrinters: (silent?: boolean) => Promise<void>;
  connectPrinter: () => Promise<void>;
  reconnectPrinter: () => Promise<boolean>;
  forgetPairing: () => void;
  printBytes: (payload: Uint8Array, label?: string) => Promise<void>;
  printBill: (bill: BillData) => Promise<void>;
  printTestSlip: () => Promise<void>;
  testCut: () => Promise<void>;
  testDrawer: () => Promise<void>;
  getPrintControlOptions: () => PrintControlOptions;
}

const PrinterContext = createContext<PrinterContextValue | null>(null);

export function PrinterProvider({ children }: { children: ReactNode }) {
  const [config, setConfig] = useState<StationPrinterConfig>(
    DEFAULT_STATION_CONFIG
  );
  const [hydrated, setHydrated] = useState(false);
  const [connectionState, setConnectionState] =
    useState<ConnectionState>("disconnected");
  const [windowsPrinters, setWindowsPrinters] = useState<string[]>([]);
  const [loadingPrinters, setLoadingPrinters] = useState(false);
  const [isBusy, setIsBusy] = useState(false);
  const [notice, setNotice] = useState<PrinterNotice>({
    type: "idle",
    message: "",
  });

  const configRef = useRef<StationPrinterConfig>(DEFAULT_STATION_CONFIG);
  const serialPrinterRef = useRef<WebSerialReceiptPrinter | null>(null);
  const serialBaudRef = useRef<number | null>(null);
  const serialConnectedRef = useRef(false);

  const usbPrinterRef = useRef<WebUSBReceiptPrinter | null>(null);
  const usbConnectedRef = useRef(false);

  const genericUsbRef = useRef<GenericUsbHandle | null>(null);
  const queueRef = useRef<Promise<void>>(Promise.resolve());

  const persistConfig = useCallback((next: StationPrinterConfig) => {
    configRef.current = next;
    setConfig(next);
    saveStationPrinterConfig(next);
  }, []);

  const updateConfig = useCallback(
    (patch: Partial<StationPrinterConfig>) => {
      const next: StationPrinterConfig = {
        ...configRef.current,
        ...patch,
      };
      persistConfig(next);
      if (next.transport === "windows") {
        setConnectionState(
          next.windowsPrinterName.trim() ? "windows-ready" : "disconnected"
        );
      } else if (next.transport === "lan") {
        setConnectionState("lan-ready");
      } else if (next.transport === "serial") {
        setConnectionState(
          serialConnectedRef.current ? "connected" : "disconnected"
        );
      } else {
        const connected =
          next.usbMode === "generic"
            ? Boolean(genericUsbRef.current)
            : usbConnectedRef.current;
        setConnectionState(connected ? "connected" : "disconnected");
      }
    },
    [persistConfig]
  );

  const applyPreset = useCallback(
    (presetId: Exclude<PrinterPresetId, "custom">) => {
      const preset = PRINTER_PRESETS.find((p) => p.id === presetId);
      if (!preset) return;
      updateConfig({
        presetId,
        ...preset.settings,
      });
      setNotice({
        type: "info",
        message: `Loaded preset: ${preset.name}.`,
      });
    },
    [updateConfig]
  );

  const ensureSerialInstance = useCallback(
    async (baudRate: number): Promise<WebSerialReceiptPrinter> => {
      if (serialPrinterRef.current && serialBaudRef.current === baudRate) {
        return serialPrinterRef.current;
      }

      const printer = await createWebSerialPrinter(baudRate);
      printer.addEventListener("connected", (device) => {
        serialConnectedRef.current = true;
        const latest = configRef.current;
        const next: StationPrinterConfig = {
          ...latest,
          pairedSerial: {
            vendorId: device.vendorId,
            productId: device.productId,
          },
        };
        persistConfig(next);
        if (next.transport === "serial") {
          setConnectionState("connected");
        }
        setNotice({
          type: "success",
          message: `Serial printer ready (VID: ${device.vendorId ?? "N/A"}, PID: ${device.productId ?? "N/A"}).`,
        });
      });

      printer.addEventListener("disconnected", () => {
        serialConnectedRef.current = false;
        if (configRef.current.transport === "serial") {
          setConnectionState("disconnected");
        }
        setNotice({
          type: "info",
          message:
            "Serial printer disconnected. Reconnect cable to resume automatically.",
        });
      });

      serialPrinterRef.current = printer;
      serialBaudRef.current = baudRate;
      return printer;
    },
    [persistConfig]
  );

  const ensureUsbInstance =
    useCallback(async (): Promise<WebUSBReceiptPrinter> => {
      if (usbPrinterRef.current) {
        return usbPrinterRef.current;
      }

      const printer = await createWebUsbPrinter();
      printer.addEventListener("connected", (device) => {
        usbConnectedRef.current = true;
        const latest = configRef.current;
        const next: StationPrinterConfig = {
          ...latest,
          pairedUsb: {
            serialNumber: device.serialNumber,
            vendorId: device.vendorId,
            productId: device.productId,
            productName: device.productName,
          },
        };
        persistConfig(next);
        if (next.transport === "usb" && next.usbMode === "auto") {
          setConnectionState("connected");
        }
        setNotice({
          type: "success",
          message: `USB printer ready: ${device.manufacturerName ?? ""} ${device.productName ?? "Receipt Printer"}.`,
        });
      });

      printer.addEventListener("disconnected", () => {
        usbConnectedRef.current = false;
        if (
          configRef.current.transport === "usb" &&
          configRef.current.usbMode === "auto"
        ) {
          setConnectionState("disconnected");
        }
        setNotice({
          type: "info",
          message:
            "USB printer disconnected. Plug it back in to auto-reconnect.",
        });
      });

      usbPrinterRef.current = printer;
      return printer;
    }, [persistConfig]);

  const refreshWindowsPrinters = useCallback(async (silent = false) => {
    setLoadingPrinters(true);
    try {
      const baseUrl = configRef.current.windowsBridgeUrl
        .trim()
        .replace(/\/+$/, "");
      const endpoint = baseUrl ? `${baseUrl}/printers` : "/api/print-windows";
      const response = await fetch(endpoint);
      const data = (await response.json()) as {
        printers?: string[];
        error?: string;
      };
      if (!response.ok) {
        throw new Error(data.error || "Could not list Windows printers.");
      }
      setWindowsPrinters(Array.isArray(data.printers) ? data.printers : []);
    } catch (err) {
      setWindowsPrinters([]);
      if (!silent) {
        const baseUrl = configRef.current.windowsBridgeUrl.trim();
        const isFetchError =
          err instanceof TypeError ||
          (err instanceof Error && /failed to fetch/i.test(err.message));
        setNotice({
          type: "error",
          message:
            isFetchError && baseUrl
              ? `Cannot reach Windows Print Bridge at ${baseUrl}. Download and double-click pos-print-bridge.bat on this Windows PC, then click Refresh Printers.`
              : err instanceof Error
                ? err.message
                : "Failed to load Windows printers.",
        });
      }
    } finally {
      setLoadingPrinters(false);
    }
  }, []);

  const reconnectPrinter = useCallback(async (): Promise<boolean> => {
    const current = configRef.current;

    if (current.transport === "windows") {
      const ready = Boolean(current.windowsPrinterName.trim());
      setConnectionState(ready ? "windows-ready" : "disconnected");
      return ready;
    }

    if (current.transport === "lan") {
      setConnectionState("lan-ready");
      return true;
    }

    if (current.transport === "serial") {
      if (!isWebSerialSupported() || !current.pairedSerial) return false;
      if (serialConnectedRef.current) return true;
      const { vendorId, productId } = current.pairedSerial;
      if (!vendorId || !productId) return false;

      setConnectionState("connecting");
      try {
        const printer = await ensureSerialInstance(current.baudRate);
        await printer.reconnect({ vendorId, productId });
        return serialConnectedRef.current;
      } catch {
        setConnectionState("disconnected");
        return false;
      }
    }

    // WebUSB
    if (!isWebUsbSupported() || !current.pairedUsb) return false;
    setConnectionState("connecting");

    try {
      if (current.usbMode === "generic") {
        if (genericUsbRef.current?.device.opened) {
          setConnectionState("connected");
          return true;
        }
        const handle = await reconnectGenericWebUsb(current.pairedUsb);
        if (handle) {
          genericUsbRef.current = handle;
          setConnectionState("connected");
          setNotice({
            type: "success",
            message: `Generic USB printer reconnected (${handle.identity.productName ?? "USB Printer"}).`,
          });
          return true;
        }
        setConnectionState("disconnected");
        return false;
      }

      if (usbConnectedRef.current) {
        setConnectionState("connected");
        return true;
      }
      const printer = await ensureUsbInstance();
      await printer.reconnect(current.pairedUsb);
      return usbConnectedRef.current;
    } catch {
      setConnectionState("disconnected");
      return false;
    }
  }, [ensureSerialInstance, ensureUsbInstance]);

  // Initial load from localStorage + hot-plug listeners
  useEffect(() => {
    let mounted = true;

    async function bootstrap() {
      const loaded = loadStationPrinterConfig();
      if (!mounted) return;
      configRef.current = loaded;
      setConfig(loaded);
      setHydrated(true);

      if (loaded.transport === "windows") {
        setConnectionState(
          loaded.windowsPrinterName.trim() ? "windows-ready" : "disconnected"
        );
        void refreshWindowsPrinters(true);
      } else if (loaded.transport === "lan") {
        setConnectionState("lan-ready");
      } else {
        await reconnectPrinter();
      }
    }

    bootstrap();

    const nav = getHardwareNavigator();
    const handleSerialPlug = () => {
      if (configRef.current.transport === "serial") {
        void reconnectPrinter();
      }
    };
    const handleUsbPlug = () => {
      if (configRef.current.transport === "usb") {
        if (
          configRef.current.usbMode === "generic" &&
          genericUsbRef.current &&
          !genericUsbRef.current.device.opened
        ) {
          genericUsbRef.current = null;
        }
        void reconnectPrinter();
      }
    };
    const handleUsbUnplug = () => {
      if (
        configRef.current.transport === "usb" &&
        configRef.current.usbMode === "generic" &&
        genericUsbRef.current &&
        !genericUsbRef.current.device.opened
      ) {
        genericUsbRef.current = null;
        setConnectionState("disconnected");
      }
    };

    nav?.serial?.addEventListener("connect", handleSerialPlug);
    nav?.usb?.addEventListener("connect", handleUsbPlug);
    nav?.usb?.addEventListener("disconnect", handleUsbUnplug);

    return () => {
      mounted = false;
      nav?.serial?.removeEventListener("connect", handleSerialPlug);
      nav?.usb?.removeEventListener("connect", handleUsbPlug);
      nav?.usb?.removeEventListener("disconnect", handleUsbUnplug);
    };
  }, [reconnectPrinter, refreshWindowsPrinters]);

  const connectPrinter = useCallback(async () => {
    const current = configRef.current;
    setNotice({ type: "idle", message: "" });

    try {
      if (current.transport === "windows") {
        await refreshWindowsPrinters();
        setConnectionState(
          current.windowsPrinterName.trim() ? "windows-ready" : "disconnected"
        );
        return;
      }

      if (current.transport === "lan") {
        setConnectionState("lan-ready");
        setNotice({
          type: "info",
          message: `LAN target configured: ${current.lanIp}:${current.lanPort}.`,
        });
        return;
      }

      if (current.transport === "serial") {
        if (!isWebSerialSupported()) {
          throw new Error(
            "Web Serial requires Chrome or Edge on desktop (localhost or HTTPS)."
          );
        }
        setConnectionState("connecting");
        const printer = await ensureSerialInstance(current.baudRate);
        await printer.connect();
        if (!serialConnectedRef.current) {
          setConnectionState("disconnected");
        }
        return;
      }

      if (!isWebUsbSupported()) {
        throw new Error(
          "WebUSB requires Chrome or Edge on desktop (localhost or HTTPS)."
        );
      }

      setConnectionState("connecting");
      if (current.usbMode === "generic") {
        const handle = await connectGenericWebUsb();
        genericUsbRef.current = handle;
        persistConfig({
          ...configRef.current,
          pairedUsb: handle.identity,
        });
        setConnectionState("connected");
        setNotice({
          type: "success",
          message: `Connected & saved Generic USB printer (${handle.identity.productName ?? "USB Printer"}).`,
        });
        return;
      }

      const printer = await ensureUsbInstance();
      await printer.connect();
      if (!usbConnectedRef.current) {
        setConnectionState("disconnected");
      }
    } catch (err) {
      setConnectionState("disconnected");
      setNotice({
        type: "error",
        message:
          err instanceof Error ? err.message : "Failed to connect printer.",
      });
    }
  }, [ensureSerialInstance, ensureUsbInstance, persistConfig, refreshWindowsPrinters]);

  const forgetPairing = useCallback(() => {
    const current = configRef.current;
    if (current.transport === "serial") {
      serialConnectedRef.current = false;
      persistConfig({ ...current, pairedSerial: null });
      setConnectionState("disconnected");
    } else if (current.transport === "usb") {
      usbConnectedRef.current = false;
      genericUsbRef.current = null;
      persistConfig({ ...current, pairedUsb: null });
      setConnectionState("disconnected");
    }
    setNotice({
      type: "info",
      message: "Cleared saved printer pairing for this station.",
    });
  }, [persistConfig]);

  const printBytes = useCallback(
    (payload: Uint8Array, label = "Print Job"): Promise<void> => {
      const task = queueRef.current.then(async () => {
        setIsBusy(true);
        try {
          const current = configRef.current;

          if (current.transport === "windows") {
            const printerName = current.windowsPrinterName.trim();
            if (!printerName) {
              throw new Error(
                "Select a Windows printer in Printer Setup first (e.g. Star BSC10 (Copy 1))."
              );
            }
            const baseUrl = current.windowsBridgeUrl.trim().replace(/\/+$/, "");
            const endpoint = baseUrl ? `${baseUrl}/print` : "/api/print-windows";
            let response: Response;
            try {
              response = await fetch(endpoint, {
                method: "POST",
                headers: { "Content-Type": "application/json" },
                body: JSON.stringify({
                  printerName,
                  rawBytes: Array.from(payload),
                }),
              });
            } catch (fetchErr) {
              if (baseUrl) {
                throw new Error(
                  `Cannot reach local Windows Print Bridge at ${baseUrl}. Make sure pos-print-bridge.bat is running on this Windows PC.`
                );
              }
              throw fetchErr;
            }
            const result = (await response.json()) as {
              bytesSent?: number;
              printerName?: string;
              error?: string;
            };
            if (!response.ok) {
              throw new Error(result.error || "Windows Spooler print failed.");
            }
            setNotice({
              type: "success",
              message: `${label}: sent ${result.bytesSent} RAW bytes to "${result.printerName}".`,
            });
            return;
          }

          if (current.transport === "lan") {
            const response = await fetch("/api/print-lan", {
              method: "POST",
              headers: { "Content-Type": "application/json" },
              body: JSON.stringify({
                ip: current.lanIp,
                port: current.lanPort,
                rawBytes: Array.from(payload),
              }),
            });
            const result = (await response.json()) as {
              bytesSent?: number;
              target?: string;
              error?: string;
            };
            if (!response.ok) {
              throw new Error(result.error || "LAN print failed.");
            }
            setNotice({
              type: "success",
              message: `${label}: sent ${result.bytesSent} bytes to ${result.target}.`,
            });
            return;
          }

          if (current.transport === "serial") {
            if (!serialConnectedRef.current) {
              const recovered = await reconnectPrinter();
              if (!recovered || !serialPrinterRef.current) {
                throw new Error(
                  "Serial printer not connected. Click Connect Printer in Printer Setup."
                );
              }
            }
            await serialPrinterRef.current!.print(payload);
            setNotice({
              type: "success",
              message: `${label}: printed ${payload.length} bytes via Serial (${current.stationName}).`,
            });
            return;
          }

          // WebUSB
          if (current.usbMode === "generic") {
            if (!genericUsbRef.current || !genericUsbRef.current.device.opened) {
              const recovered = await reconnectPrinter();
              if (!recovered || !genericUsbRef.current) {
                throw new Error(
                  "Generic USB printer not connected. Click Connect Printer in Printer Setup."
                );
              }
            }
            await writeGenericWebUsb(genericUsbRef.current, payload);
            setNotice({
              type: "success",
              message: `${label}: printed ${payload.length} bytes via Generic USB (${current.stationName}).`,
            });
            return;
          }

          if (!usbConnectedRef.current) {
            const recovered = await reconnectPrinter();
            if (!recovered || !usbPrinterRef.current) {
              throw new Error(
                "USB printer not connected. Click Connect Printer in Printer Setup."
              );
            }
          }
          await usbPrinterRef.current!.print(payload);
          setNotice({
            type: "success",
            message: `${label}: printed ${payload.length} bytes via WebUSB (${current.stationName}).`,
          });
        } catch (err) {
          const message =
            err instanceof Error ? err.message : "Print job failed.";
          setNotice({ type: "error", message });
          throw err;
        } finally {
          setIsBusy(false);
        }
      });

      queueRef.current = task.catch(() => {});
      return task;
    },
    [reconnectPrinter]
  );

  const getPrintControlOptions = useCallback((): PrintControlOptions => {
    const c = configRef.current;
    return {
      paperWidth: c.paperWidth,
      columns: c.columns,
      language: c.language,
      cutMode: c.cutMode,
      openDrawer: c.openDrawer,
      includeQr: c.includeQr,
    };
  }, []);

  const printBill = useCallback(
    async (bill: BillData) => {
      const bytes = buildEscPosReceipt(bill, getPrintControlOptions());
      await printBytes(bytes, "Bill Printed");
    },
    [getPrintControlOptions, printBytes]
  );

  const printTestSlip = useCallback(async () => {
    const bytes = buildTestSlipBytes(
      getPrintControlOptions(),
      configRef.current.stationName
    );
    await printBytes(bytes, "Test Slip");
  }, [getPrintControlOptions, printBytes]);

  const testCut = useCallback(async () => {
    const mode =
      configRef.current.cutMode === "none"
        ? "partial"
        : configRef.current.cutMode;
    const bytes = buildCutTestBytes(configRef.current.language, mode);
    await printBytes(bytes, "Cut Test");
  }, [printBytes]);

  const testDrawer = useCallback(async () => {
    const bytes = buildDrawerTestBytes(configRef.current.language);
    await printBytes(bytes, "Drawer Kick");
  }, [printBytes]);

  const clearNotice = useCallback(() => {
    setNotice({ type: "idle", message: "" });
  }, []);

  return (
    <PrinterContext.Provider
      value={{
        config,
        hydrated,
        connectionState,
        windowsPrinters,
        loadingPrinters,
        isBusy,
        notice,
        clearNotice,
        updateConfig,
        applyPreset,
        refreshWindowsPrinters,
        connectPrinter,
        reconnectPrinter,
        forgetPairing,
        printBytes,
        printBill,
        printTestSlip,
        testCut,
        testDrawer,
        getPrintControlOptions,
      }}
    >
      {children}
    </PrinterContext.Provider>
  );
}

export function usePrinter() {
  const ctx = useContext(PrinterContext);
  if (!ctx) {
    throw new Error("usePrinter must be used inside a <PrinterProvider>.");
  }
  return ctx;
}
