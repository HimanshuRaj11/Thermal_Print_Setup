#!/usr/bin/env node
/**
 * Free zero-dependency Windows RAW Spooler bridge (alternative to QZ Tray).
 * Run on any Windows POS PC when your Next.js app is hosted in the cloud:
 *   node scripts/windows-print-bridge.mjs
 * Listens on http://127.0.0.1:4899
 */

import http from "node:http";
import { execFile } from "node:child_process";
import fs from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import { promisify } from "node:util";

const execFileAsync = promisify(execFile);
const PORT = Number(process.env.PRINT_BRIDGE_PORT || 4899);
const HOST = "127.0.0.1";

const LIST_PRINTERS_SCRIPT = `
Add-Type -AssemblyName System.Drawing
$printers = @([System.Drawing.Printing.PrinterSettings]::InstalledPrinters)
ConvertTo-Json -InputObject $printers -Compress
`.trim();

const RAW_PRINT_SCRIPT = `
$code = @'
using System;
using System.ComponentModel;
using System.Runtime.InteropServices;

public class PosBridgeRawPrinter {
    [StructLayout(LayoutKind.Sequential, CharSet = CharSet.Unicode)]
    public class DOCINFO {
        [MarshalAs(UnmanagedType.LPWStr)] public string pDocName;
        [MarshalAs(UnmanagedType.LPWStr)] public string pOutputFile;
        [MarshalAs(UnmanagedType.LPWStr)] public string pDataType;
    }

    [DllImport("winspool.Drv", EntryPoint = "OpenPrinterW", SetLastError = true, CharSet = CharSet.Unicode, ExactSpelling = true, CallingConvention = CallingConvention.StdCall)]
    public static extern bool OpenPrinter([MarshalAs(UnmanagedType.LPWStr)] string szPrinter, out IntPtr hPrinter, IntPtr pd);

    [DllImport("winspool.Drv", EntryPoint = "ClosePrinter", SetLastError = true, ExactSpelling = true, CallingConvention = CallingConvention.StdCall)]
    public static extern bool ClosePrinter(IntPtr hPrinter);

    [DllImport("winspool.Drv", EntryPoint = "StartDocPrinterW", SetLastError = true, CharSet = CharSet.Unicode, ExactSpelling = true, CallingConvention = CallingConvention.StdCall)]
    public static extern bool StartDocPrinter(IntPtr hPrinter, Int32 level, [In, MarshalAs(UnmanagedType.LPStruct)] DOCINFO di);

    [DllImport("winspool.Drv", EntryPoint = "EndDocPrinter", SetLastError = true, ExactSpelling = true, CallingConvention = CallingConvention.StdCall)]
    public static extern bool EndDocPrinter(IntPtr hPrinter);

    [DllImport("winspool.Drv", EntryPoint = "StartPagePrinter", SetLastError = true, ExactSpelling = true, CallingConvention = CallingConvention.StdCall)]
    public static extern bool StartPagePrinter(IntPtr hPrinter);

    [DllImport("winspool.Drv", EntryPoint = "EndPagePrinter", SetLastError = true, ExactSpelling = true, CallingConvention = CallingConvention.StdCall)]
    public static extern bool EndPagePrinter(IntPtr hPrinter);

    [DllImport("winspool.Drv", EntryPoint = "WritePrinter", SetLastError = true, ExactSpelling = true, CallingConvention = CallingConvention.StdCall)]
    public static extern bool WritePrinter(IntPtr hPrinter, byte[] pBytes, Int32 dwCount, out Int32 dwWritten);

    public static int SendFileToPrinter(string printerName, string filePath) {
        byte[] bytes = System.IO.File.ReadAllBytes(filePath);
        IntPtr hPrinter = IntPtr.Zero;
        if (!OpenPrinter(printerName, out hPrinter, IntPtr.Zero)) {
            throw new Win32Exception(Marshal.GetLastWin32Error());
        }
        try {
            DOCINFO di = new DOCINFO();
            di.pDocName = "POS Raw Receipt";
            di.pDataType = "RAW";
            if (!StartDocPrinter(hPrinter, 1, di)) {
                throw new Win32Exception(Marshal.GetLastWin32Error());
            }
            try {
                if (!StartPagePrinter(hPrinter)) {
                    throw new Win32Exception(Marshal.GetLastWin32Error());
                }
                try {
                    int written = 0;
                    if (!WritePrinter(hPrinter, bytes, bytes.Length, out written)) {
                        throw new Win32Exception(Marshal.GetLastWin32Error());
                    }
                    return written;
                } finally {
                    EndPagePrinter(hPrinter);
                }
            } finally {
                EndDocPrinter(hPrinter);
            }
        } finally {
            ClosePrinter(hPrinter);
        }
    }
}
'@
Add-Type -TypeDefinition $code
$written = [PosBridgeRawPrinter]::SendFileToPrinter($env:POS_PRINTER_NAME, $env:POS_RAW_FILE)
Write-Output $written
`.trim();

function toEncodedCommand(script) {
  return Buffer.from(script, "utf16le").toString("base64");
}

async function listPrinters() {
  const { stdout } = await execFileAsync(
    "powershell.exe",
    [
      "-NoProfile",
      "-NonInteractive",
      "-EncodedCommand",
      toEncodedCommand(LIST_PRINTERS_SCRIPT),
    ],
    { timeout: 10000 }
  );
  const trimmed = stdout.trim();
  if (!trimmed) return [];
  const parsed = JSON.parse(trimmed);
  return Array.isArray(parsed) ? parsed : typeof parsed === "string" ? [parsed] : [];
}

async function sendRaw(printerName, rawBytes) {
  const tempFile = path.join(
    os.tmpdir(),
    `pos-bridge-${Date.now()}-${Math.random().toString(36).slice(2)}.bin`
  );
  await fs.writeFile(tempFile, Buffer.from(rawBytes));
  try {
    const { stdout, stderr } = await execFileAsync(
      "powershell.exe",
      [
        "-NoProfile",
        "-NonInteractive",
        "-EncodedCommand",
        toEncodedCommand(RAW_PRINT_SCRIPT),
      ],
      {
        timeout: 15000,
        env: {
          ...process.env,
          POS_PRINTER_NAME: printerName,
          POS_RAW_FILE: tempFile,
        },
      }
    );
    const written = Number(stdout.trim());
    if (!Number.isFinite(written) || written <= 0) {
      throw new Error(stderr.trim() || "Printer accepted 0 bytes.");
    }
    return written;
  } finally {
    await fs.unlink(tempFile).catch(() => {});
  }
}

function sendJson(res, status, data) {
  res.writeHead(status, {
    "Content-Type": "application/json",
    "Access-Control-Allow-Origin": "*",
    "Access-Control-Allow-Methods": "GET, POST, OPTIONS",
    "Access-Control-Allow-Headers": "Content-Type",
    "Access-Control-Allow-Private-Network": "true",
  });
  res.end(JSON.stringify(data));
}

function readJsonBody(req) {
  return new Promise((resolve, reject) => {
    const chunks = [];
    let total = 0;
    req.on("data", (chunk) => {
      total += chunk.length;
      if (total > 2 * 1024 * 1024) {
        reject(new Error("Payload too large."));
        req.destroy();
        return;
      }
      chunks.push(chunk);
    });
    req.on("end", () => {
      try {
        resolve(JSON.parse(Buffer.concat(chunks).toString("utf8")));
      } catch {
        reject(new Error("Invalid JSON body."));
      }
    });
    req.on("error", reject);
  });
}

const server = http.createServer(async (req, res) => {
  if (req.method === "OPTIONS") {
    sendJson(res, 204, {});
    return;
  }

  try {
    if (req.method === "GET" && (req.url === "/printers" || req.url === "/api/print-windows")) {
      const printers = await listPrinters();
      sendJson(res, 200, { printers });
      return;
    }

    if (req.method === "POST" && (req.url === "/print" || req.url === "/api/print-windows")) {
      const body = await readJsonBody(req);
      const printerName = typeof body.printerName === "string" ? body.printerName.trim() : "";
      const rawBytes = Array.isArray(body.rawBytes) ? body.rawBytes : [];
      if (!printerName) {
        sendJson(res, 400, { error: "printerName is required." });
        return;
      }
      if (rawBytes.length === 0) {
        sendJson(res, 400, { error: "rawBytes array is required." });
        return;
      }
      const bytesSent = await sendRaw(printerName, rawBytes);
      sendJson(res, 200, { ok: true, bytesSent, printerName });
      return;
    }

    sendJson(res, 404, { error: "Not found. Use GET /printers or POST /print." });
  } catch (err) {
    sendJson(res, 500, {
      error: err instanceof Error ? err.message : "Bridge error.",
    });
  }
});

server.listen(PORT, HOST, () => {
  console.log(`Windows RAW Print Bridge listening on http://${HOST}:${PORT}`);
  console.log("Endpoints: GET /printers | POST /print");
});
