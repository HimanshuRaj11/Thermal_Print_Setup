"use client";

import { useState } from "react";
import type { CutMode, PaperWidth, PrinterLanguage } from "@/lib/escpos";
import {
  PRINTER_PRESETS,
  type PrinterPresetId,
  type TransportMode,
  type UsbMode,
} from "@/lib/printer-config";
import { usePrinter } from "@/components/PrinterContext";

export default function PrinterConfigPanel() {
  const {
    config,
    hydrated,
    connectionState,
    windowsPrinters,
    loadingPrinters,
    isBusy,
    updateConfig,
    applyPreset,
    refreshWindowsPrinters,
    connectPrinter,
    reconnectPrinter,
    forgetPairing,
    printTestSlip,
    testCut,
    testDrawer,
  } = usePrinter();

  const [expanded, setExpanded] = useState(false);

  const isReady =
    connectionState === "connected" ||
    connectionState === "lan-ready" ||
    connectionState === "windows-ready";

  const badgeStyle = isReady
    ? "bg-emerald-100 text-emerald-800 border-emerald-200"
    : connectionState === "connecting"
      ? "bg-amber-100 text-amber-800 border-amber-200"
      : "bg-zinc-100 text-zinc-700 border-zinc-300";

  const badgeText =
    connectionState === "connected"
      ? "Connected"
      : connectionState === "windows-ready"
        ? `Windows (${config.windowsPrinterName})`
        : connectionState === "lan-ready"
          ? `LAN (${config.lanIp}:${config.lanPort})`
          : connectionState === "connecting"
            ? "Reconnecting..."
            : "Not Connected";

  const hasSavedPairing =
    (config.transport === "serial" && Boolean(config.pairedSerial)) ||
    (config.transport === "usb" && Boolean(config.pairedUsb));

  return (
    <section className="rounded-xl border border-zinc-200 bg-white shadow-sm">
      {/* Compact Persistent Status Bar */}
      <div className="flex flex-wrap items-center justify-between gap-3 px-5 py-3.5">
        <div className="flex flex-wrap items-center gap-3">
          <span
            className={`inline-flex items-center gap-1.5 rounded-full border px-2.5 py-0.5 text-xs font-semibold ${badgeStyle}`}
          >
            <span
              className={`h-2 w-2 rounded-full ${
                isReady
                  ? "bg-emerald-500"
                  : connectionState === "connecting"
                    ? "bg-amber-500 animate-pulse"
                    : "bg-zinc-400"
              }`}
            />
            {hydrated ? badgeText : "Loading..."}
          </span>

          <div className="text-sm">
            <span className="font-semibold text-zinc-900">
              {config.stationName}
            </span>
            <span className="mx-1.5 text-zinc-300">•</span>
            <span className="text-xs text-zinc-600">
              {config.language.toUpperCase()} / {config.columns} cols /{" "}
              {config.transport.toUpperCase()}
              {config.cutMode !== "none" ? ` / ${config.cutMode} cut` : " / tearbar"}
            </span>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          {connectionState === "disconnected" &&
            (config.transport === "serial" || config.transport === "usb") && (
              <button
                type="button"
                onClick={() => void connectPrinter()}
                className="rounded-lg bg-zinc-900 px-3 py-1.5 text-xs font-semibold text-white hover:bg-zinc-800"
              >
                Connect Printer
              </button>
            )}
          {connectionState === "disconnected" &&
            config.transport === "windows" && (
              <button
                type="button"
                onClick={() => {
                  setExpanded(true);
                  void refreshWindowsPrinters();
                }}
                className="rounded-lg bg-zinc-900 px-3 py-1.5 text-xs font-semibold text-white hover:bg-zinc-800"
              >
                Select Windows Printer
              </button>
            )}
          <button
            type="button"
            onClick={() => setExpanded((v) => !v)}
            className="rounded-lg border border-zinc-300 bg-white px-3 py-1.5 text-xs font-semibold text-zinc-700 hover:bg-zinc-50"
          >
            {expanded ? "Close Printer Setup" : "Printer Setup"}
          </button>
        </div>
      </div>

      {/* Expandable LocalStorage Configuration Drawer */}
      {expanded && (
        <div className="border-t border-zinc-200 bg-zinc-50/70 p-5 space-y-5">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div>
              <h2 className="text-sm font-bold text-zinc-900">
                Station Printer Configuration (Saved Automatically in Browser)
              </h2>
              <p className="text-xs text-zinc-500">
                Configure once per PC. Settings and device pairings stay saved
                in <code>localStorage</code> across refreshes.
              </p>
            </div>

            <label className="inline-flex items-center gap-2 rounded-lg border border-zinc-200 bg-white px-3 py-1.5 text-xs font-semibold text-zinc-700">
              <input
                type="checkbox"
                checked={config.locked}
                onChange={(e) => updateConfig({ locked: e.target.checked })}
                className="h-3.5 w-3.5 rounded border-zinc-300"
              />
              Lock Settings During Shift
            </label>
          </div>

          <fieldset
            disabled={config.locked}
            className="space-y-4 disabled:opacity-65"
          >
            {/* Row 1: Station Name + Preset */}
            <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
              <label className="text-xs">
                <span className="font-semibold text-zinc-700">
                  System / Station Name
                </span>
                <input
                  type="text"
                  value={config.stationName}
                  onChange={(e) =>
                    updateConfig({ stationName: e.target.value })
                  }
                  placeholder="e.g. Counter 1 - BSC10"
                  className="mt-1 w-full rounded-lg border border-zinc-300 bg-white px-3 py-1.5 text-sm"
                />
              </label>

              <label className="text-xs">
                <span className="font-semibold text-zinc-700">
                  Printer Model Preset
                </span>
                <select
                  value={config.presetId}
                  onChange={(e) => {
                    const id = e.target.value as PrinterPresetId;
                    if (id === "custom") {
                      updateConfig({ presetId: "custom" });
                    } else {
                      applyPreset(id);
                    }
                  }}
                  className="mt-1 w-full rounded-lg border border-zinc-300 bg-white px-3 py-1.5 text-sm"
                >
                  {PRINTER_PRESETS.map((preset) => (
                    <option key={preset.id} value={preset.id}>
                      {preset.name}
                    </option>
                  ))}
                  <option value="custom">Custom Configuration</option>
                </select>
              </label>
            </div>

            {/* Row 2: Transport */}
            <div className="rounded-lg border border-zinc-200 bg-white p-4 space-y-3">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <span className="text-xs font-semibold uppercase tracking-wide text-zinc-600">
                  Connection Transport
                </span>
                <div className="inline-flex flex-wrap rounded-lg border border-zinc-200 bg-zinc-50 p-1">
                  {(
                    [
                      { id: "windows", label: "Windows Spooler (RAW)" },
                      { id: "serial", label: "Web Serial" },
                      { id: "usb", label: "WebUSB" },
                      { id: "lan", label: "LAN IP (9100)" },
                    ] as const
                  ).map((item) => (
                    <button
                      key={item.id}
                      type="button"
                      onClick={() => {
                        const mode = item.id as TransportMode;
                        updateConfig({ transport: mode });
                        if (mode === "windows" && windowsPrinters.length === 0) {
                          void refreshWindowsPrinters();
                        }
                      }}
                      className={`rounded-md px-3 py-1 text-xs font-semibold transition ${
                        config.transport === item.id
                          ? "bg-zinc-900 text-white"
                          : "text-zinc-600 hover:text-zinc-900"
                      }`}
                    >
                      {item.label}
                    </button>
                  ))}
                </div>
              </div>

              {config.transport === "windows" && (
                <div className="space-y-3 pt-1">
                  <div className="rounded-lg border border-blue-200 bg-blue-50/80 p-3 text-xs text-blue-950">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <div>
                        <span className="font-semibold">
                          Hosted on Vercel / Cloud?
                        </span>{" "}
                        Download and double-click{" "}
                        <code>pos-print-bridge.bat</code> on the Windows POS PC
                        (uses built-in Windows PowerShell—no Node.js, Java, or
                        QZ Tray needed), then click{" "}
                        <strong>Refresh Printers</strong>.
                      </div>
                      <a
                        href="/api/windows-bridge-script"
                        download="pos-print-bridge.bat"
                        className="shrink-0 rounded-lg bg-blue-600 px-3 py-1.5 text-xs font-semibold text-white hover:bg-blue-700"
                      >
                        Download Bridge (.bat)
                      </a>
                    </div>
                  </div>

                  <div className="flex flex-wrap items-end gap-2">
                    <label className="min-w-[220px] flex-1 text-xs">
                      <span className="font-medium text-zinc-700">
                        Installed Windows Printer
                      </span>
                      <select
                        value={
                          windowsPrinters.includes(config.windowsPrinterName)
                            ? config.windowsPrinterName
                            : ""
                        }
                        onChange={(e) =>
                          updateConfig({ windowsPrinterName: e.target.value })
                        }
                        className="mt-1 w-full rounded-lg border border-zinc-300 bg-white px-2.5 py-1.5 text-sm"
                      >
                        <option value="">
                          {loadingPrinters
                            ? "Scanning Windows printers..."
                            : "-- Select a Windows printer --"}
                        </option>
                        {windowsPrinters.map((name) => (
                          <option key={name} value={name}>
                            {name}
                          </option>
                        ))}
                      </select>
                    </label>

                    <button
                      type="button"
                      disabled={loadingPrinters}
                      onClick={() => void refreshWindowsPrinters()}
                      className="rounded-lg border border-zinc-300 bg-white px-3 py-2 text-xs font-semibold text-zinc-700 hover:bg-zinc-50 disabled:opacity-50"
                    >
                      {loadingPrinters ? "Scanning..." : "Refresh Printers"}
                    </button>
                  </div>

                  <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                    <label className="text-xs">
                      <span className="font-medium text-zinc-700">
                        Exact Printer Name (or enter manually)
                      </span>
                      <input
                        type="text"
                        value={config.windowsPrinterName}
                        onChange={(e) =>
                          updateConfig({ windowsPrinterName: e.target.value })
                        }
                        placeholder="e.g. Star BSC10 (Copy 1)"
                        className="mt-1 w-full rounded-lg border border-zinc-300 px-3 py-1.5 text-sm"
                      />
                    </label>

                    <label className="text-xs">
                      <span className="font-medium text-zinc-700">
                        Local Bridge URL (blank = local Next.js)
                      </span>
                      <input
                        type="text"
                        value={config.windowsBridgeUrl}
                        onChange={(e) =>
                          updateConfig({ windowsBridgeUrl: e.target.value })
                        }
                        placeholder="http://127.0.0.1:4899 (for cloud apps)"
                        className="mt-1 w-full rounded-lg border border-zinc-300 px-3 py-1.5 text-sm"
                      />
                    </label>
                  </div>
                </div>
              )}

              {config.transport === "serial" && (
                <div className="flex flex-wrap items-center gap-3 pt-1">
                  <label className="flex items-center gap-2 text-xs font-medium text-zinc-700">
                    Baud Rate:
                    <select
                      value={config.baudRate}
                      onChange={(e) =>
                        updateConfig({ baudRate: Number(e.target.value) })
                      }
                      className="rounded-md border border-zinc-300 bg-white px-2 py-1 text-xs"
                    >
                      <option value={9600}>9600</option>
                      <option value={19200}>19200</option>
                      <option value={38400}>38400</option>
                      <option value={57600}>57600</option>
                      <option value={115200}>115200</option>
                    </select>
                  </label>

                  {config.pairedSerial && (
                    <span className="text-xs text-zinc-500">
                      Saved VID:{config.pairedSerial.vendorId ?? "?"} / PID:
                      {config.pairedSerial.productId ?? "?"}
                    </span>
                  )}
                </div>
              )}

              {config.transport === "usb" && (
                <div className="flex flex-wrap items-center gap-3 pt-1">
                  <label className="flex items-center gap-2 text-xs font-medium text-zinc-700">
                    USB Driver Mode:
                    <select
                      value={config.usbMode}
                      onChange={(e) =>
                        updateConfig({ usbMode: e.target.value as UsbMode })
                      }
                      className="rounded-md border border-zinc-300 bg-white px-2 py-1 text-xs"
                    >
                      <option value="auto">
                        Standard (@point-of-sale Star/Epson/Xprinter)
                      </option>
                      <option value="generic">
                        Generic USB (Any VID/PID + Auto-Reconnect)
                      </option>
                    </select>
                  </label>

                  {config.pairedUsb && (
                    <span className="text-xs text-zinc-500">
                      Saved: {config.pairedUsb.productName ?? "USB Printer"} (
                      {config.pairedUsb.vendorId}:{config.pairedUsb.productId})
                    </span>
                  )}
                </div>
              )}

              {config.transport === "lan" && (
                <div className="flex flex-wrap items-center gap-2 pt-1">
                  <input
                    type="text"
                    value={config.lanIp}
                    onChange={(e) => updateConfig({ lanIp: e.target.value })}
                    placeholder="Printer IP (e.g. 192.168.1.100)"
                    className="min-w-[180px] flex-1 rounded-lg border border-zinc-300 px-3 py-1.5 text-sm"
                  />
                  <input
                    type="number"
                    value={config.lanPort}
                    onChange={(e) =>
                      updateConfig({ lanPort: Number(e.target.value) || 9100 })
                    }
                    placeholder="9100"
                    className="w-24 rounded-lg border border-zinc-300 px-3 py-1.5 text-sm"
                  />
                </div>
              )}

              {(config.transport === "serial" || config.transport === "usb") && (
                <div className="flex flex-wrap items-center gap-2 pt-1">
                  <button
                    type="button"
                    onClick={() => void connectPrinter()}
                    className="rounded-lg bg-zinc-900 px-3.5 py-1.5 text-xs font-semibold text-white hover:bg-zinc-800"
                  >
                    {connectionState === "connected"
                      ? "Switch / Re-pair Device"
                      : "Pair & Connect Printer"}
                  </button>
                  {hasSavedPairing &&
                    connectionState !== "connected" && (
                      <button
                        type="button"
                        onClick={() => void reconnectPrinter()}
                        className="rounded-lg border border-zinc-300 bg-white px-3 py-1.5 text-xs font-semibold text-zinc-700 hover:bg-zinc-50"
                      >
                        Retry Auto-Reconnect
                      </button>
                    )}
                  {hasSavedPairing && (
                    <button
                      type="button"
                      onClick={forgetPairing}
                      className="rounded-lg border border-zinc-300 bg-white px-3 py-1.5 text-xs font-medium text-red-600 hover:bg-red-50"
                    >
                      Forget Saved Printer
                    </button>
                  )}
                </div>
              )}
            </div>

            {/* Row 3: Hardware Capabilities */}
            <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
              <label className="text-xs">
                <span className="font-medium text-zinc-600">Language</span>
                <select
                  value={config.language}
                  onChange={(e) =>
                    updateConfig({
                      presetId: "custom",
                      language: e.target.value as PrinterLanguage,
                    })
                  }
                  className="mt-1 w-full rounded-lg border border-zinc-300 bg-white px-2.5 py-1.5 text-xs"
                >
                  <option value="esc-pos">ESC/POS (BSC10, Epson)</option>
                  <option value="star-line">Star Line (SP700 / SP712)</option>
                  <option value="star-prnt">StarPRNT</option>
                </select>
              </label>

              <label className="text-xs">
                <span className="font-medium text-zinc-600">Paper Width</span>
                <select
                  value={config.paperWidth}
                  onChange={(e) => {
                    const pw = e.target.value as PaperWidth;
                    updateConfig({
                      presetId: "custom",
                      paperWidth: pw,
                      columns: pw === "58mm" ? 32 : 48,
                    });
                  }}
                  className="mt-1 w-full rounded-lg border border-zinc-300 bg-white px-2.5 py-1.5 text-xs"
                >
                  <option value="80mm">80mm / 76mm</option>
                  <option value="58mm">58mm</option>
                </select>
              </label>

              <label className="text-xs">
                <span className="font-medium text-zinc-600">
                  Line Columns
                </span>
                <select
                  value={config.columns}
                  onChange={(e) =>
                    updateConfig({
                      presetId: "custom",
                      columns: Number(e.target.value),
                    })
                  }
                  className="mt-1 w-full rounded-lg border border-zinc-300 bg-white px-2.5 py-1.5 text-xs"
                >
                  <option value={32}>32 cols (58mm)</option>
                  <option value={40}>40 cols (Impact 76mm)</option>
                  <option value={42}>42 cols (Star SP700)</option>
                  <option value={48}>48 cols (80mm BSC10)</option>
                </select>
              </label>

              <label className="text-xs">
                <span className="font-medium text-zinc-600">Paper Cut</span>
                <select
                  value={config.cutMode}
                  onChange={(e) =>
                    updateConfig({
                      presetId: "custom",
                      cutMode: e.target.value as CutMode,
                    })
                  }
                  className="mt-1 w-full rounded-lg border border-zinc-300 bg-white px-2.5 py-1.5 text-xs"
                >
                  <option value="partial">Partial Cut</option>
                  <option value="full">Full Cut</option>
                  <option value="none">No Cut (TearBar)</option>
                </select>
              </label>
            </div>

            <div className="flex flex-wrap items-center gap-6">
              <label className="inline-flex items-center gap-2 text-xs font-medium text-zinc-700">
                <input
                  type="checkbox"
                  checked={config.openDrawer}
                  onChange={(e) =>
                    updateConfig({
                      presetId: "custom",
                      openDrawer: e.target.checked,
                    })
                  }
                  className="h-4 w-4 rounded border-zinc-300"
                />
                Kick Cash Drawer on Print
              </label>

              <label className="inline-flex items-center gap-2 text-xs font-medium text-zinc-700">
                <input
                  type="checkbox"
                  checked={config.includeQr}
                  onChange={(e) =>
                    updateConfig({
                      presetId: "custom",
                      includeQr: e.target.checked,
                    })
                  }
                  className="h-4 w-4 rounded border-zinc-300"
                />
                Include Native QR Code (disable for impact printers)
              </label>
            </div>
          </fieldset>

          {/* Hardware Verify Actions (always clickable even when locked) */}
          <div className="flex flex-wrap items-center gap-2 border-t border-zinc-200 pt-3">
            <span className="mr-2 text-xs font-semibold text-zinc-500">
              Hardware Quick Tests:
            </span>
            <button
              type="button"
              disabled={isBusy}
              onClick={() => void printTestSlip()}
              className="rounded-lg border border-zinc-300 bg-white px-3 py-1.5 text-xs font-semibold text-zinc-800 hover:bg-zinc-100 disabled:opacity-50"
            >
              Print Test Slip
            </button>
            <button
              type="button"
              disabled={isBusy}
              onClick={() => void testCut()}
              className="rounded-lg border border-zinc-300 bg-white px-3 py-1.5 text-xs font-semibold text-zinc-800 hover:bg-zinc-100 disabled:opacity-50"
            >
              Test Cut
            </button>
            <button
              type="button"
              disabled={isBusy}
              onClick={() => void testDrawer()}
              className="rounded-lg border border-zinc-300 bg-white px-3 py-1.5 text-xs font-semibold text-zinc-800 hover:bg-zinc-100 disabled:opacity-50"
            >
              Open Drawer
            </button>
          </div>
        </div>
      )}
    </section>
  );
}
