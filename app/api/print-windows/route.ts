import { NextResponse } from "next/server";
import {
  buildEscPosReceipt,
  DEFAULT_PRINT_OPTIONS,
  type BillData,
  type PrintControlOptions,
} from "@/lib/escpos";
import {
  listWindowsPrinters,
  sendRawBytesToWindowsPrinter,
} from "@/lib/windows-spooler";

interface PrintWindowsBody {
  printerName?: string;
  rawBytes?: number[];
  bill?: BillData;
  options?: PrintControlOptions;
}

export async function GET() {
  try {
    const printers = await listWindowsPrinters();
    return NextResponse.json({ printers });
  } catch (err) {
    const message =
      err instanceof Error ? err.message : "Failed to list Windows printers.";
    return NextResponse.json({ error: message, printers: [] }, { status: 500 });
  }
}

export async function POST(request: Request) {
  try {
    const body = (await request.json()) as PrintWindowsBody;
    const printerName = body.printerName?.trim();

    if (!printerName) {
      return NextResponse.json(
        { error: "Windows printer name is required." },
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
        { error: "Either rawBytes or bill data is required." },
        { status: 400 }
      );
    }

    const bytesSent = await sendRawBytesToWindowsPrinter(printerName, payload);

    return NextResponse.json({
      ok: true,
      bytesSent,
      printerName,
    });
  } catch (err) {
    const message =
      err instanceof Error
        ? err.message
        : "Failed to send raw print job to Windows printer.";
    return NextResponse.json({ error: message }, { status: 500 });
  }
}
