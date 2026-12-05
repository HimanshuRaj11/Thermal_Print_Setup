"use client";

import { useMemo, useState } from "react";
import PrinterConfigPanel from "@/components/PrinterConfigPanel";
import { usePrinter } from "@/components/PrinterContext";
import {
  buildEscPosReceipt,
  calculateBillTotals,
  DEFAULT_BILL,
  previewEscPosText,
  type BillData,
  type BillItem,
} from "@/lib/escpos";

export default function ThermalBillTester() {
  const {
    config,
    isBusy,
    notice,
    printBill,
    testCut,
    testDrawer,
  } = usePrinter();

  const [bill, setBill] = useState<BillData>(DEFAULT_BILL);
  const [showEditor, setShowEditor] = useState<boolean>(false);
  const [showEscPos, setShowEscPos] = useState<boolean>(false);

  const totals = useMemo(() => calculateBillTotals(bill), [bill]);

  const escposBytes = useMemo(
    () =>
      buildEscPosReceipt(bill, {
        paperWidth: config.paperWidth,
        columns: config.columns,
        language: config.language,
        cutMode: config.cutMode,
        openDrawer: config.openDrawer,
        includeQr: config.includeQr,
      }),
    [bill, config]
  );
  const escposPreview = useMemo(
    () => previewEscPosText(escposBytes),
    [escposBytes]
  );

  const updateItem = (
    id: string,
    field: keyof BillItem,
    value: string | number
  ) => {
    setBill((prev) => ({
      ...prev,
      items: prev.items.map((item) =>
        item.id === id ? { ...item, [field]: value } : item
      ),
    }));
  };

  const addItem = () => {
    setBill((prev) => ({
      ...prev,
      items: [
        ...prev.items,
        {
          id: String(Date.now()),
          name: "New Item",
          qty: 1,
          price: 5.0,
        },
      ],
    }));
  };

  const removeItem = (id: string) => {
    setBill((prev) => ({
      ...prev,
      items: prev.items.filter((item) => item.id !== id),
    }));
  };

  const receiptWidthClass =
    config.paperWidth === "58mm"
      ? "w-[220px] text-[11px]"
      : "w-[302px] text-[12px]";

  return (
    <div className="min-h-screen bg-zinc-100 py-8 px-4 text-zinc-900">
      <div className="mx-auto max-w-5xl space-y-6">
        {/* Persistent Printer Status & Config Component */}
        <PrinterConfigPanel />

        {/* Notice Banner */}
        {notice.type !== "idle" && (
          <div
            className={`rounded-lg border px-4 py-3 text-sm ${
              notice.type === "success"
                ? "border-emerald-200 bg-emerald-50 text-emerald-900"
                : notice.type === "error"
                  ? "border-red-200 bg-red-50 text-red-900"
                  : "border-blue-200 bg-blue-50 text-blue-900"
            }`}
          >
            {notice.message}
          </div>
        )}

        {/* Main Billing Area */}
        <div className="grid grid-cols-1 gap-8 lg:grid-cols-12">
          {/* Left: Bill Preview */}
          <div className="flex flex-col items-center lg:col-span-5">
            <div className="mb-2 text-xs font-medium uppercase tracking-wider text-zinc-500">
              {config.paperWidth} Receipt ({config.columns} cols •{" "}
              {config.language})
            </div>

            <div
              id="thermal-receipt"
              className={`${receiptWidthClass} bg-white p-4 font-mono leading-snug text-black shadow-md ring-1 ring-zinc-200`}
            >
              <div className="text-center">
                <div className="text-base font-bold uppercase tracking-wide">
                  {bill.shopName}
                </div>
                {bill.tagline && (
                  <div className="text-[10px]">{bill.tagline}</div>
                )}
                {bill.address && <div>{bill.address}</div>}
                {bill.phone && <div>Tel: {bill.phone}</div>}
                {bill.gstin && <div className="text-[10px]">{bill.gstin}</div>}
              </div>

              <div className="my-2 border-t border-dashed border-black" />

              <div className="flex justify-between gap-2 text-[11px]">
                <span>Bill: {bill.billNo}</span>
                <span>Cashier: {bill.cashier}</span>
              </div>
              <div className="text-[11px]">Date: {bill.dateTime}</div>

              <div className="my-2 border-t border-dashed border-black" />

              <table className="w-full border-collapse">
                <thead>
                  <tr className="border-b border-dashed border-black text-left font-bold">
                    <th className="pb-1 pr-1">Item</th>
                    <th className="pb-1 px-1 text-right">Qty</th>
                    <th className="pb-1 px-1 text-right">Rate</th>
                    <th className="pb-1 pl-1 text-right">Amt</th>
                  </tr>
                </thead>
                <tbody>
                  {bill.items.map((item) => (
                    <tr key={item.id} className="align-top">
                      <td className="py-1 pr-1 break-words">{item.name}</td>
                      <td className="py-1 px-1 text-right">{item.qty}</td>
                      <td className="py-1 px-1 text-right">
                        {item.price.toFixed(2)}
                      </td>
                      <td className="py-1 pl-1 text-right">
                        {(item.qty * item.price).toFixed(2)}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>

              <div className="my-2 border-t border-dashed border-black" />

              <div className="space-y-0.5">
                <div className="flex justify-between">
                  <span>
                    Items: {bill.items.length} (Qty: {totals.totalQty})
                  </span>
                  <span>Sub: {totals.subtotal.toFixed(2)}</span>
                </div>
                <div className="flex justify-between">
                  <span>Tax ({bill.taxRate}%)</span>
                  <span>{totals.taxAmount.toFixed(2)}</span>
                </div>
                {bill.discount > 0 && (
                  <div className="flex justify-between">
                    <span>Discount</span>
                    <span>-{bill.discount.toFixed(2)}</span>
                  </div>
                )}
              </div>

              <div className="my-2 border-t-2 border-double border-black" />

              <div className="flex justify-between text-sm font-bold">
                <span>TOTAL</span>
                <span>${totals.grandTotal.toFixed(2)}</span>
              </div>
              <div className="mt-0.5 flex justify-between text-[11px]">
                <span>Paid Via</span>
                <span>{bill.paymentMethod}</span>
              </div>

              <div className="my-2 border-t border-dashed border-black" />

              {config.includeQr && bill.qrPayload.trim() && (
                <div className="my-2 flex flex-col items-center">
                  <div className="flex h-16 w-16 items-center justify-center border-2 border-black bg-zinc-50 text-[9px] font-bold">
                    QR CODE
                  </div>
                  <span className="mt-1 max-w-full truncate text-[9px] text-zinc-600">
                    {bill.qrPayload}
                  </span>
                </div>
              )}

              <div className="text-center text-[11px]">
                <p>{bill.footerNote}</p>
                <p className="mt-1 font-bold">*** THANK YOU ***</p>
                {config.cutMode !== "none" && (
                  <p className="mt-2 border-t border-dotted border-zinc-400 pt-1 text-[9px] text-zinc-500">
                    {config.cutMode.toUpperCase()} CUT
                  </p>
                )}
              </div>
            </div>
          </div>

          {/* Right: Action Buttons & Optional Bill Editor */}
          <div className="space-y-5 lg:col-span-7">
            <section className="rounded-xl border border-zinc-200 bg-white p-5 shadow-sm space-y-4">
              <div>
                <h1 className="text-lg font-bold text-zinc-900">
                  Bill Print Controls
                </h1>
                <p className="text-sm text-zinc-500">
                  Uses the saved station printer configuration above. Print jobs
                  are queued safely and auto-recover if the cable reconnects.
                </p>
              </div>

              <div className="flex flex-wrap gap-3">
                <button
                  type="button"
                  disabled={isBusy}
                  onClick={() => void printBill(bill)}
                  className="rounded-lg bg-emerald-600 px-6 py-3 text-sm font-semibold text-white shadow-sm transition hover:bg-emerald-700 disabled:opacity-50"
                >
                  {isBusy
                    ? "Printing..."
                    : config.cutMode === "none"
                      ? "Print Bill"
                      : "Print Bill + Cut"}
                </button>

                <button
                  type="button"
                  disabled={isBusy}
                  onClick={() => void testCut()}
                  className="rounded-lg border border-zinc-300 bg-white px-4 py-3 text-sm font-medium text-zinc-800 hover:bg-zinc-50 disabled:opacity-50"
                >
                  Cut Paper
                </button>

                <button
                  type="button"
                  disabled={isBusy}
                  onClick={() => void testDrawer()}
                  className="rounded-lg border border-zinc-300 bg-white px-4 py-3 text-sm font-medium text-zinc-800 hover:bg-zinc-50 disabled:opacity-50"
                >
                  Open Drawer
                </button>
              </div>
            </section>

            {/* Quick Edit & Encoded Preview */}
            <div className="flex flex-wrap gap-3">
              <button
                type="button"
                onClick={() => setShowEditor((v) => !v)}
                className="rounded-lg border border-zinc-300 bg-white px-4 py-2 text-xs font-semibold text-zinc-700 hover:bg-zinc-50"
              >
                {showEditor ? "Hide Bill Editor" : "Edit Sample Bill"}
              </button>
              <button
                type="button"
                onClick={() => setShowEscPos((v) => !v)}
                className="rounded-lg border border-zinc-300 bg-white px-4 py-2 text-xs font-semibold text-zinc-700 hover:bg-zinc-50"
              >
                {showEscPos
                  ? "Hide Encoded Stream"
                  : `View Encoded Stream (${escposBytes.length} bytes)`}
              </button>
            </div>

            {showEditor && (
              <section className="rounded-xl border border-zinc-200 bg-white p-5 shadow-sm space-y-4">
                <div className="flex items-center justify-between">
                  <h3 className="text-sm font-semibold">Edit Bill Details</h3>
                  <button
                    type="button"
                    onClick={() => setBill(DEFAULT_BILL)}
                    className="text-xs font-medium text-zinc-500 hover:text-zinc-900"
                  >
                    Reset Sample
                  </button>
                </div>

                <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                  <label className="text-xs">
                    <span className="font-medium text-zinc-600">Shop Name</span>
                    <input
                      type="text"
                      value={bill.shopName}
                      onChange={(e) =>
                        setBill({ ...bill, shopName: e.target.value })
                      }
                      className="mt-1 w-full rounded-lg border border-zinc-300 px-2.5 py-1.5 text-sm"
                    />
                  </label>
                  <label className="text-xs">
                    <span className="font-medium text-zinc-600">Bill No</span>
                    <input
                      type="text"
                      value={bill.billNo}
                      onChange={(e) =>
                        setBill({ ...bill, billNo: e.target.value })
                      }
                      className="mt-1 w-full rounded-lg border border-zinc-300 px-2.5 py-1.5 text-sm"
                    />
                  </label>
                  <label className="text-xs">
                    <span className="font-medium text-zinc-600">Tax (%)</span>
                    <input
                      type="number"
                      min={0}
                      step="0.5"
                      value={bill.taxRate}
                      onChange={(e) =>
                        setBill({
                          ...bill,
                          taxRate: Number(e.target.value) || 0,
                        })
                      }
                      className="mt-1 w-full rounded-lg border border-zinc-300 px-2.5 py-1.5 text-sm"
                    />
                  </label>
                  <label className="text-xs">
                    <span className="font-medium text-zinc-600">
                      Discount ($)
                    </span>
                    <input
                      type="number"
                      min={0}
                      step="0.25"
                      value={bill.discount}
                      onChange={(e) =>
                        setBill({
                          ...bill,
                          discount: Number(e.target.value) || 0,
                        })
                      }
                      className="mt-1 w-full rounded-lg border border-zinc-300 px-2.5 py-1.5 text-sm"
                    />
                  </label>
                  <label className="text-xs sm:col-span-2">
                    <span className="font-medium text-zinc-600">
                      QR Code URL / Payload
                    </span>
                    <input
                      type="text"
                      value={bill.qrPayload}
                      onChange={(e) =>
                        setBill({ ...bill, qrPayload: e.target.value })
                      }
                      className="mt-1 w-full rounded-lg border border-zinc-300 px-2.5 py-1.5 text-sm"
                    />
                  </label>
                </div>

                <div>
                  <div className="mb-2 flex items-center justify-between">
                    <span className="text-xs font-medium text-zinc-600">
                      Items
                    </span>
                    <button
                      type="button"
                      onClick={addItem}
                      className="rounded bg-zinc-900 px-2.5 py-1 text-xs font-medium text-white hover:bg-zinc-800"
                    >
                      + Add Item
                    </button>
                  </div>
                  <div className="space-y-2">
                    {bill.items.map((item) => (
                      <div key={item.id} className="flex items-center gap-2">
                        <input
                          type="text"
                          value={item.name}
                          onChange={(e) =>
                            updateItem(item.id, "name", e.target.value)
                          }
                          className="flex-1 rounded border border-zinc-300 px-2 py-1 text-xs"
                          placeholder="Item name"
                        />
                        <input
                          type="number"
                          min={1}
                          value={item.qty}
                          onChange={(e) =>
                            updateItem(
                              item.id,
                              "qty",
                              Math.max(1, Number(e.target.value) || 1)
                            )
                          }
                          className="w-16 rounded border border-zinc-300 px-2 py-1 text-right text-xs"
                        />
                        <input
                          type="number"
                          min={0}
                          step="0.25"
                          value={item.price}
                          onChange={(e) =>
                            updateItem(
                              item.id,
                              "price",
                              Math.max(0, Number(e.target.value) || 0)
                            )
                          }
                          className="w-20 rounded border border-zinc-300 px-2 py-1 text-right text-xs"
                        />
                        <button
                          type="button"
                          onClick={() => removeItem(item.id)}
                          className="rounded px-2 py-1 text-xs text-red-600 hover:bg-red-50"
                        >
                          Remove
                        </button>
                      </div>
                    ))}
                  </div>
                </div>
              </section>
            )}

            {showEscPos && (
              <section className="rounded-xl border border-zinc-200 bg-zinc-900 p-4 text-zinc-100 shadow-sm">
                <div className="mb-2 text-xs font-semibold text-zinc-400">
                  Generated {config.language.toUpperCase()} Stream (
                  {config.columns} cols, {escposBytes.length} bytes)
                </div>
                <pre className="overflow-x-auto font-mono text-xs leading-relaxed">
                  {escposPreview}
                </pre>
              </section>
            )}
          </div>
        </div>
      </div>
    </div>
  );
}
