export const BRIDGE_POWERSHELL_SCRIPT = `
$port = if ($env:PRINT_BRIDGE_PORT) { [int]$env:PRINT_BRIDGE_PORT } else { 4899 }

$code = @'
using System;
using System.Collections.Generic;
using System.ComponentModel;
using System.Drawing.Printing;
using System.IO;
using System.Net;
using System.Net.Sockets;
using System.Runtime.InteropServices;
using System.Text;
using System.Threading;
using System.Web.Script.Serialization;

public class PosRawSpooler {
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

    public static int SendBytes(string printerName, byte[] bytes) {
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

public class PrintRequestPayload {
    public string printerName { get; set; }
    public int[] rawBytes { get; set; }
}

public class PosBridgeHttpServer {
    public static void Run(int port) {
        var listener = new TcpListener(IPAddress.Loopback, port);
        listener.Start();
        Console.WriteLine("POS Windows RAW Print Bridge running at http://127.0.0.1:" + port);
        Console.WriteLine("Keep this window open while printing. Press Ctrl+C to stop.");

        while (true) {
            TcpClient client = listener.AcceptTcpClient();
            ThreadPool.QueueUserWorkItem(_ => HandleClient(client));
        }
    }

    private static void HandleClient(TcpClient client) {
        using (client) {
            client.ReceiveTimeout = 10000;
            client.SendTimeout = 10000;
            NetworkStream stream = client.GetStream();
            var serializer = new JavaScriptSerializer();
            serializer.MaxJsonLength = 8 * 1024 * 1024;

            try {
                byte[] buffer = new byte[4096];
                var ms = new MemoryStream();
                int headerEnd = -1;

                while (headerEnd < 0) {
                    int read = stream.Read(buffer, 0, buffer.Length);
                    if (read <= 0) return;
                    ms.Write(buffer, 0, read);
                    headerEnd = FindHeaderEnd(ms.GetBuffer(), (int)ms.Length);
                    if (ms.Length > 65536 && headerEnd < 0) {
                        WriteJson(stream, 400, "Bad Request", "{\\"error\\":\\"Headers too large\\"}");
                        return;
                    }
                }

                byte[] rawAll = ms.GetBuffer();
                int totalRead = (int)ms.Length;
                string headerText = Encoding.ASCII.GetString(rawAll, 0, headerEnd);
                string[] lines = headerText.Split(new[] { "\\r\\n" }, StringSplitOptions.None);
                if (lines.Length == 0) return;

                string[] reqParts = lines[0].Split(' ');
                if (reqParts.Length < 2) return;
                string method = reqParts[0].ToUpperInvariant();
                string path = reqParts[1].Split('?')[0];

                int contentLength = 0;
                for (int i = 1; i < lines.Length; i++) {
                    int colon = lines[i].IndexOf(':');
                    if (colon > 0) {
                        string name = lines[i].Substring(0, colon).Trim();
                        if (string.Equals(name, "Content-Length", StringComparison.OrdinalIgnoreCase)) {
                            int.TryParse(lines[i].Substring(colon + 1).Trim(), out contentLength);
                        }
                    }
                }

                int bodyStart = headerEnd + 4;
                int bodyHave = totalRead - bodyStart;
                var bodyMs = new MemoryStream();
                if (bodyHave > 0) {
                    bodyMs.Write(rawAll, bodyStart, bodyHave);
                }
                while (bodyMs.Length < contentLength) {
                    int read = stream.Read(buffer, 0, buffer.Length);
                    if (read <= 0) break;
                    bodyMs.Write(buffer, 0, read);
                }

                if (method == "OPTIONS") {
                    WriteJson(stream, 204, "No Content", "");
                    return;
                }

                if (method == "GET" && (path == "/health" || path == "/")) {
                    WriteJson(stream, 200, "OK", "{\\"ok\\":true}");
                    return;
                }

                if (method == "GET" && (path == "/printers" || path == "/api/print-windows")) {
                    var printers = new List<string>();
                    foreach (string p in PrinterSettings.InstalledPrinters) {
                        printers.Add(p);
                    }
                    WriteJson(stream, 200, "OK", serializer.Serialize(new { printers = printers }));
                    return;
                }

                if (method == "POST" && (path == "/print" || path == "/api/print-windows")) {
                    string bodyStr = Encoding.UTF8.GetString(bodyMs.ToArray(), 0, Math.Min((int)bodyMs.Length, contentLength > 0 ? contentLength : (int)bodyMs.Length));
                    var req = serializer.Deserialize<PrintRequestPayload>(bodyStr);
                    if (req == null || string.IsNullOrWhiteSpace(req.printerName)) {
                        WriteJson(stream, 400, "Bad Request", "{\\"error\\":\\"printerName is required.\\"}");
                        return;
                    }
                    if (req.rawBytes == null || req.rawBytes.Length == 0) {
                        WriteJson(stream, 400, "Bad Request", "{\\"error\\":\\"rawBytes is required.\\"}");
                        return;
                    }
                    byte[] raw = new byte[req.rawBytes.Length];
                    for (int i = 0; i < req.rawBytes.Length; i++) {
                        raw[i] = (byte)(req.rawBytes[i] & 0xFF);
                    }
                    int sent = PosRawSpooler.SendBytes(req.printerName.Trim(), raw);
                    Console.WriteLine("[" + DateTime.Now.ToString("HH:mm:ss") + "] Printed " + sent + " bytes to " + req.printerName);
                    WriteJson(stream, 200, "OK", serializer.Serialize(new { ok = true, bytesSent = sent, printerName = req.printerName.Trim() }));
                    return;
                }

                WriteJson(stream, 404, "Not Found", "{\\"error\\":\\"Not found\\"}");
            } catch (Exception ex) {
                string msg = serializer.Serialize(new { error = ex.Message });
                WriteJson(stream, 500, "Internal Server Error", msg);
            }
        }
    }

    private static int FindHeaderEnd(byte[] buf, int len) {
        for (int i = 0; i <= len - 4; i++) {
            if (buf[i] == 13 && buf[i + 1] == 10 && buf[i + 2] == 13 && buf[i + 3] == 10) {
                return i;
            }
        }
        return -1;
    }

    private static void WriteJson(NetworkStream stream, int statusCode, string reason, string json) {
        byte[] bodyBytes = Encoding.UTF8.GetBytes(json ?? "");
        string headers =
            "HTTP/1.1 " + statusCode + " " + reason + "\\r\\n" +
            "Content-Type: application/json; charset=utf-8\\r\\n" +
            "Content-Length: " + bodyBytes.Length + "\\r\\n" +
            "Access-Control-Allow-Origin: *\\r\\n" +
            "Access-Control-Allow-Methods: GET, POST, OPTIONS\\r\\n" +
            "Access-Control-Allow-Headers: Content-Type\\r\\n" +
            "Access-Control-Allow-Private-Network: true\\r\\n" +
            "Connection: close\\r\\n\\r\\n";
        byte[] headerBytes = Encoding.ASCII.GetBytes(headers);
        stream.Write(headerBytes, 0, headerBytes.Length);
        if (bodyBytes.Length > 0) {
            stream.Write(bodyBytes, 0, bodyBytes.Length);
        }
        stream.Flush();
    }
}
'@

Add-Type -ReferencedAssemblies System.Drawing, System.Web.Extensions -TypeDefinition $code
[PosBridgeHttpServer]::Run($port)
`.trim();

export function buildWindowsBridgeBatFile(): string {
  const encoded = Buffer.from(BRIDGE_POWERSHELL_SCRIPT, "utf16le").toString(
    "base64"
  );
  return [
    "@echo off",
    "title POS Windows RAW Print Bridge (Port 4899)",
    "echo Starting POS Windows RAW Print Bridge on http://127.0.0.1:4899 ...",
    `powershell.exe -NoProfile -ExecutionPolicy Bypass -EncodedCommand ${encoded}`,
    "pause",
    "",
  ].join("\r\n");
}
