import type WebSerialReceiptPrinter from "@point-of-sale/webserial-receipt-printer";
import type { WebSerialDeviceInfo } from "@point-of-sale/webserial-receipt-printer";
import type WebUSBReceiptPrinter from "@point-of-sale/webusb-receipt-printer";
import type { WebUSBDeviceInfo } from "@point-of-sale/webusb-receipt-printer";
import type { SavedUsbIdentity } from "@/lib/printer-config";

export type { WebSerialDeviceInfo, WebUSBDeviceInfo };

export interface UsbEndpointLike {
  endpointNumber: number;
  direction: "in" | "out";
}

export interface UsbInterfaceLike {
  interfaceNumber: number;
  alternate: {
    interfaceClass: number;
    endpoints: UsbEndpointLike[];
  };
}

export interface UsbDeviceLike {
  vendorId: number;
  productId: number;
  serialNumber?: string;
  productName?: string;
  opened: boolean;
  open(): Promise<void>;
  close(): Promise<void>;
  selectConfiguration(configurationValue: number): Promise<void>;
  claimInterface(interfaceNumber: number): Promise<void>;
  transferOut(endpointNumber: number, data: BufferSource): Promise<unknown>;
  configuration: {
    interfaces: UsbInterfaceLike[];
  } | null;
}

interface NavigatorWithHardware extends Navigator {
  serial?: {
    addEventListener(type: string, listener: () => void): void;
    removeEventListener(type: string, listener: () => void): void;
  };
  usb?: {
    requestDevice(options: { filters: unknown[] }): Promise<UsbDeviceLike>;
    getDevices(): Promise<UsbDeviceLike[]>;
    addEventListener(type: string, listener: () => void): void;
    removeEventListener(type: string, listener: () => void): void;
  };
}

export function isWebSerialSupported(): boolean {
  return typeof window !== "undefined" && "serial" in navigator;
}

export function isWebUsbSupported(): boolean {
  return typeof window !== "undefined" && "usb" in navigator;
}

export async function createWebSerialPrinter(
  baudRate: number
): Promise<WebSerialReceiptPrinter> {
  if (!isWebSerialSupported()) {
    throw new Error(
      "Web Serial API is not supported in this browser. Use Chrome or Edge on desktop."
    );
  }
  const mod = await import("@point-of-sale/webserial-receipt-printer");
  const PrinterClass = mod.default;
  return new PrinterClass({ baudRate });
}

export async function createWebUsbPrinter(): Promise<WebUSBReceiptPrinter> {
  if (!isWebUsbSupported()) {
    throw new Error(
      "WebUSB API is not supported in this browser. Use Chrome or Edge on desktop."
    );
  }
  const mod = await import("@point-of-sale/webusb-receipt-printer");
  const PrinterClass = mod.default;
  return new PrinterClass();
}

export interface GenericUsbHandle {
  device: UsbDeviceLike;
  outEndpoint: number;
  identity: SavedUsbIdentity;
}

async function openGenericUsbDevice(
  device: UsbDeviceLike
): Promise<GenericUsbHandle> {
  if (!device.opened) {
    await device.open();
  }
  if (!device.configuration) {
    await device.selectConfiguration(1);
  }

  const interfaces = device.configuration?.interfaces ?? [];
  let targetInterface = interfaces.find(
    (iface) => iface.alternate.interfaceClass === 7
  );

  if (!targetInterface) {
    targetInterface = interfaces.find((iface) =>
      iface.alternate.endpoints.some((ep) => ep.direction === "out")
    );
  }

  if (!targetInterface) {
    throw new Error("No writable USB printer endpoint found on this device.");
  }

  await device.claimInterface(targetInterface.interfaceNumber);

  const outEndpoint = targetInterface.alternate.endpoints.find(
    (ep) => ep.direction === "out"
  );

  if (!outEndpoint) {
    throw new Error("No OUT endpoint available on USB interface.");
  }

  return {
    device,
    outEndpoint: outEndpoint.endpointNumber,
    identity: {
      vendorId: device.vendorId,
      productId: device.productId,
      serialNumber: device.serialNumber,
      productName: device.productName,
    },
  };
}

export async function connectGenericWebUsb(): Promise<GenericUsbHandle> {
  const nav = navigator as NavigatorWithHardware;
  if (!nav.usb) {
    throw new Error(
      "WebUSB is not supported in this browser. Use Chrome or Edge on desktop."
    );
  }
  const device = await nav.usb.requestDevice({ filters: [] });
  return openGenericUsbDevice(device);
}

export async function reconnectGenericWebUsb(
  saved: SavedUsbIdentity
): Promise<GenericUsbHandle | null> {
  const nav = navigator as NavigatorWithHardware;
  if (!nav.usb) return null;

  const devices = await nav.usb.getDevices();
  const match =
    devices.find(
      (d) => saved.serialNumber && d.serialNumber === saved.serialNumber
    ) ??
    devices.find(
      (d) => d.vendorId === saved.vendorId && d.productId === saved.productId
    );

  if (!match) return null;
  return openGenericUsbDevice(match);
}

export async function writeGenericWebUsb(
  handle: GenericUsbHandle,
  data: Uint8Array
): Promise<void> {
  await handle.device.transferOut(handle.outEndpoint, new Uint8Array(data));
}

export function getHardwareNavigator(): NavigatorWithHardware | null {
  if (typeof navigator === "undefined") return null;
  return navigator as NavigatorWithHardware;
}
