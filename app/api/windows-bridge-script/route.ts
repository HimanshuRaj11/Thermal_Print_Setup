import { NextResponse } from "next/server";
import { buildWindowsBridgeBatFile } from "@/lib/windows-bridge-script";

export async function GET() {
  const bat = buildWindowsBridgeBatFile();
  return new NextResponse(bat, {
    status: 200,
    headers: {
      "Content-Type": "application/x-msdos-program",
      "Content-Disposition": 'attachment; filename="pos-print-bridge.bat"',
      "Cache-Control": "no-store",
    },
  });
}
