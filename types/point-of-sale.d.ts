declare module "@point-of-sale/webserial-receipt-printer" {
  export interface WebSerialDeviceInfo {
    type: "serial";
    vendorId: number | null;
    productId: number | null;
    language: string | null;
    codepageMapping: string | null;
  }

  export interface WebSerialOptions {
    baudRate?: number;
    bufferSize?: number;
    dataBits?: 7 | 8;
    flowControl?: "none" | "hardware";
    parity?: "none" | "even" | "odd";
    stopBits?: 1 | 2;
  }

  export default class WebSerialReceiptPrinter {
    constructor(options?: WebSerialOptions);
    connect(): Promise<void>;
    reconnect(device: Pick<WebSerialDeviceInfo, "vendorId" | "productId">): Promise<void>;
    disconnect(): Promise<void>;
    listen(): Promise<boolean>;
    print(data: Uint8Array | number[]): Promise<void>;
    addEventListener(
      event: "connected",
      listener: (device: WebSerialDeviceInfo) => void
    ): void;
    addEventListener(
      event: "disconnected",
      listener: () => void
    ): void;
    addEventListener(
      event: "data",
      listener: (data: Uint8Array) => void
    ): void;
  }
}

declare module "@point-of-sale/webusb-receipt-printer" {
  export interface WebUSBDeviceInfo {
    type: "usb";
    manufacturerName?: string;
    productName?: string;
    serialNumber?: string;
    vendorId: number;
    productId: number;
    language: string;
    codepageMapping: string;
    columns?: number;
  }

  export interface WebUSBOptions {
    renderer?: unknown;
    rendererOptions?: Record<string, unknown>;
  }

  export default class WebUSBReceiptPrinter {
    constructor(options?: WebUSBOptions);
    connect(): Promise<void>;
    reconnect(
      device: Partial<Pick<WebUSBDeviceInfo, "serialNumber" | "vendorId" | "productId">>
    ): Promise<void>;
    disconnect(): Promise<void>;
    listen(): Promise<boolean>;
    print(data: Uint8Array | number[]): Promise<void>;
    addEventListener(
      event: "connected",
      listener: (device: WebUSBDeviceInfo) => void
    ): void;
    addEventListener(
      event: "disconnected",
      listener: () => void
    ): void;
    addEventListener(
      event: "data",
      listener: (data: DataView) => void
    ): void;
  }
}
