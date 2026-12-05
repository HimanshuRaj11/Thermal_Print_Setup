import type { CutMode, PaperWidth, PrinterLanguage } from "@/lib/escpos";

export type TransportMode = "windows" | "serial" | "usb" | "lan";
export type UsbMode = "auto" | "generic";
export type PrinterPresetId =
  | "star-bsc10"
  | "star-sp700"
  | "escpos-80"
  | "escpos-58"
  | "custom";

export interface SavedSerialIdentity {
  vendorId: number | null;
  productId: number | null;
}

export interface SavedUsbIdentity {
  serialNumber?: string;
  vendorId: number;
  productId: number;
  productName?: string;
}

export interface StationPrinterConfig {
  stationName: string;
  presetId: PrinterPresetId;
  transport: TransportMode;
  windowsPrinterName: string;
  windowsBridgeUrl: string;
  baudRate: number;
  usbMode: UsbMode;
  lanIp: string;
  lanPort: number;
  paperWidth: PaperWidth;
  columns: number;
  language: PrinterLanguage;
  cutMode: CutMode;
  openDrawer: boolean;
  includeQr: boolean;
  locked: boolean;
  pairedSerial: SavedSerialIdentity | null;
  pairedUsb: SavedUsbIdentity | null;
}

export interface PrinterPreset {
  id: Exclude<PrinterPresetId, "custom">;
  name: string;
  description: string;
  settings: Pick<
    StationPrinterConfig,
    "paperWidth" | "columns" | "language" | "cutMode" | "includeQr" | "openDrawer"
  >;
}

export const PRINTER_CONFIG_STORAGE_KEY = "pos_station_printer_config_v1";

export const PRINTER_PRESETS: PrinterPreset[] = [
  {
    id: "star-bsc10",
    name: "Star BSC10 (80mm Thermal)",
    description: "ESC/POS, 48 columns, auto-cutter, QR supported",
    settings: {
      paperWidth: "80mm",
      columns: 48,
      language: "esc-pos",
      cutMode: "partial",
      includeQr: true,
      openDrawer: false,
    },
  },
  {
    id: "star-sp700",
    name: "Star SP700 / SP712 (Impact TearBar)",
    description: "Star Line mode, 42 columns, manual tearbar, no QR",
    settings: {
      paperWidth: "80mm",
      columns: 42,
      language: "star-line",
      cutMode: "none",
      includeQr: false,
      openDrawer: false,
    },
  },
  {
    id: "escpos-80",
    name: "Generic 80mm ESC/POS",
    description: "Epson / Xprinter / Bixolon 80mm thermal",
    settings: {
      paperWidth: "80mm",
      columns: 48,
      language: "esc-pos",
      cutMode: "partial",
      includeQr: true,
      openDrawer: false,
    },
  },
  {
    id: "escpos-58",
    name: "Generic 58mm ESC/POS",
    description: "Compact 58mm thermal, 32 columns",
    settings: {
      paperWidth: "58mm",
      columns: 32,
      language: "esc-pos",
      cutMode: "partial",
      includeQr: true,
      openDrawer: false,
    },
  },
];

export const DEFAULT_STATION_CONFIG: StationPrinterConfig = {
  stationName: "Counter 1",
  presetId: "star-bsc10",
  transport: "windows",
  windowsPrinterName: "",
  windowsBridgeUrl: "",
  baudRate: 9600,
  usbMode: "auto",
  lanIp: "192.168.1.100",
  lanPort: 9100,
  paperWidth: "80mm",
  columns: 48,
  language: "esc-pos",
  cutMode: "partial",
  openDrawer: false,
  includeQr: true,
  locked: false,
  pairedSerial: null,
  pairedUsb: null,
};

export const DEFAULT_BRIDGE_URL = "http://127.0.0.1:4899";

export function isCloudOrigin(): boolean {
  if (typeof window === "undefined") return false;
  const host = window.location.hostname;
  return host !== "localhost" && host !== "127.0.0.1";
}

export function loadStationPrinterConfig(): StationPrinterConfig {
  if (typeof window === "undefined") return DEFAULT_STATION_CONFIG;
  const fallbackBridge = isCloudOrigin() ? DEFAULT_BRIDGE_URL : "";
  const raw = localStorage.getItem(PRINTER_CONFIG_STORAGE_KEY);
  if (!raw) {
    return {
      ...DEFAULT_STATION_CONFIG,
      windowsBridgeUrl: fallbackBridge,
    };
  }
  try {
    const parsed = JSON.parse(raw) as Partial<StationPrinterConfig>;
    return {
      ...DEFAULT_STATION_CONFIG,
      ...parsed,
      windowsBridgeUrl: parsed.windowsBridgeUrl?.trim() || fallbackBridge,
      baudRate: Number(parsed.baudRate) || DEFAULT_STATION_CONFIG.baudRate,
      lanPort: Number(parsed.lanPort) || DEFAULT_STATION_CONFIG.lanPort,
      columns: Number(parsed.columns) || DEFAULT_STATION_CONFIG.columns,
    };
  } catch {
    return {
      ...DEFAULT_STATION_CONFIG,
      windowsBridgeUrl: fallbackBridge,
    };
  }
}

export function saveStationPrinterConfig(config: StationPrinterConfig): void {
  if (typeof window === "undefined") return;
  localStorage.setItem(PRINTER_CONFIG_STORAGE_KEY, JSON.stringify(config));
}
