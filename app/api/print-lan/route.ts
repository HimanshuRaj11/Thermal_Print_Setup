import net from "node:net";
import { NextResponse } from "next/server";
import {
  buildEscPosReceipt,
  DEFAULT_PRINT_OPTIONS,
  type BillData,
  type PrintControlOptions,
} from "@/lib/escpos";

interface PrintLanBody {
  ip?: string;
  port?: number;
  bill?: BillData;
  options?: PrintControlOptions;
  rawBytes?: number[];
}

function sendTcpBytes(
  host: string,
  port: number,
  payload: Uint8Array,
  timeoutMs = 4000
): Promise<void> {
  return new Promise((resolve, reject) => {
    const socket = new net.Socket();
    let settled = false;

    const finish = (err?: Error) => {
      if (settled) return;
      settled = true;
      socket.destroy();
      if (err) reject(err);
      else resolve();
    };

    socket.setTimeout(timeoutMs);

    socket.on("timeout", () => {
      finish(new Error(`Connection timed out after ${timeoutMs}ms (${host}:${port}).`));
    });

    socket.on("error", (err) => {
      finish(err);
    });

    socket.connect(port, host, () => {
      socket.write(Buffer.from(payload), (writeErr) => {
        if (writeErr) {
          finish(writeErr);
          return;
        }
        socket.end(() => finish());
      });
    });
  });
}

export async function POST(request: Request) {
  try {
    const body = (await request.json()) as PrintLanBody;
    const ip = body.ip?.trim();
    const port = Number(body.port ?? 9100);

    if (!ip) {
      return NextResponse.json(
        { error: "Printer IP address is required (e.g., 192.168.1.100)." },
        { status: 400 }
      );
    }

    if (!Number.isInteger(port) || port < 1 || port > 65535) {
      return NextResponse.json(
        { error: "Port must be a valid TCP port (usually 9100)." },
        { status: 400 }
      );
    }

    let payload: Uint8Array;
    if (Array.isArray(body.rawBytes) && body.rawBytes.length > 0) {
      payload = new Uint8Array(body.rawBytes);
    } else if (body.bill) {
      payload = buildEscPosReceipt(
        body.bill,
        body.options ?? DEFAULT_PRINT_OPTIONS
      );
    } else {
      return NextResponse.json(
        { error: "Either bill data or rawBytes is required." },
        { status: 400 }
      );
    }

    await sendTcpBytes(ip, port, payload);

    return NextResponse.json({
      ok: true,
      bytesSent: payload.length,
      target: `${ip}:${port}`,
    });
  } catch (err) {
    const message =
      err instanceof Error ? err.message : "Failed to send print job over LAN.";
    return NextResponse.json({ error: message }, { status: 500 });
  }
}
