import { execFile } from "node:child_process";
import fs from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import { promisify } from "node:util";

const execFileAsync = promisify(execFile);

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

public class PosRawPrinterHelper {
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
$written = [PosRawPrinterHelper]::SendFileToPrinter($env:POS_PRINTER_NAME, $env:POS_RAW_FILE)
Write-Output $written
`.trim();

function toEncodedCommand(script: string): string {
  return Buffer.from(script, "utf16le").toString("base64");
}

function assertWindows() {
  if (process.platform !== "win32") {
    throw new Error(
      "Windows Spooler RAW printing is only available on a Windows host."
    );
  }
}

export async function listWindowsPrinters(): Promise<string[]> {
  assertWindows();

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
  const parsed = JSON.parse(trimmed) as unknown;
  if (Array.isArray(parsed)) {
    return parsed.filter((item): item is string => typeof item === "string");
  }
  return typeof parsed === "string" ? [parsed] : [];
}

export async function sendRawBytesToWindowsPrinter(
  printerName: string,
  payload: Uint8Array
): Promise<number> {
  assertWindows();

  const cleanName = printerName.trim();
  if (!cleanName) {
    throw new Error("Windows printer name is required.");
  }

  const tempFile = path.join(
    os.tmpdir(),
    `pos-raw-${Date.now()}-${Math.random().toString(36).slice(2)}.bin`
  );

  await fs.writeFile(tempFile, Buffer.from(payload));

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
          POS_PRINTER_NAME: cleanName,
          POS_RAW_FILE: tempFile,
        },
      }
    );

    const written = Number(stdout.trim());
    if (!Number.isFinite(written) || written <= 0) {
      throw new Error(
        stderr.trim() || `Printer "${cleanName}" accepted 0 bytes.`
      );
    }
    return written;
  } finally {
    await fs.unlink(tempFile).catch(() => {});
  }
}
