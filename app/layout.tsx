import type { Metadata } from "next";
import { PrinterProvider } from "@/components/PrinterContext";
import "./globals.css";

export const metadata: Metadata = {
  title: "Thermal Bill Print Tester (Next.js)",
  description:
    "Persistent station thermal printer configuration and ESC/POS printing without QZ Tray.",
};

export default function RootLayout({ children }: LayoutProps<"/">) {
  return (
    <html lang="en" className="h-full antialiased">
      <body className="min-h-full flex flex-col">
        <PrinterProvider>{children}</PrinterProvider>
      </body>
    </html>
  );
}
