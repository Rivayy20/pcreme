"use client";

import { Check, Copy, MessageCircle, ReceiptText } from "lucide-react";
import { useState } from "react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { rupiah, tanggalJam, waValid } from "@/lib/format";
import { POS_PAYMENT_LABEL, formatStrukWaPos } from "@/lib/pos";
import type { PosTransactionWithItems } from "@/lib/types";
import { linkBagikanWa, linkWa } from "@/lib/wa";

interface PosReceiptDialogProps {
  transaction: PosTransactionWithItems | null;
  storeName: string;
  onClose: () => void;
}

export function PosReceiptDialog({
  transaction,
  storeName,
  onClose,
}: PosReceiptDialogProps) {
  const [waNumber, setWaNumber] = useState("");
  const [copied, setCopied] = useState(false);

  if (!transaction) return null;

  const receiptText = formatStrukWaPos(transaction, storeName);

  function handleSendWa() {
    const clean = waNumber.trim();
    if (!clean) {
      window.open(linkBagikanWa(receiptText), "_blank", "noopener,noreferrer");
      return;
    }
    if (!waValid(clean)) {
      toast.error("Nomor WhatsApp tidak valid. Contoh: 081234567890");
      return;
    }
    window.open(linkWa(clean, receiptText), "_blank", "noopener,noreferrer");
  }

  async function handleCopy() {
    try {
      await navigator.clipboard.writeText(receiptText);
      setCopied(true);
      toast.success("Teks struk disalin.");
      setTimeout(() => setCopied(false), 2000);
    } catch {
      toast.error("Gagal menyalin teks struk.");
    }
  }

  return (
    <Dialog open={Boolean(transaction)} onOpenChange={(open) => !open && onClose()}>
      <DialogContent className="max-h-[90vh] overflow-y-auto sm:max-w-md">
        <DialogHeader>
          <div className="flex items-center gap-2">
            <span className="flex size-9 items-center justify-center rounded-xl bg-emerald-100 text-emerald-700">
              <ReceiptText className="size-5" aria-hidden />
            </span>
            <div>
              <DialogTitle className="text-lg font-bold">
                {transaction.status === "voided" ? "Struk Transaksi (VOID)" : "Transaksi Berhasil!"}
              </DialogTitle>
              <DialogDescription className="font-mono text-xs">
                {transaction.receipt_no} · {tanggalJam(transaction.created_at)}
              </DialogDescription>
            </div>
          </div>
        </DialogHeader>

        <div className="space-y-4">
          {transaction.status === "voided" && (
            <div className="rounded-xl border border-red-300 bg-red-50 p-3 text-xs text-red-900">
              <strong>Transaksi Dibatalkan (VOID):</strong> {transaction.void_reason ?? "-"}
            </div>
          )}

          {/* Meta Ringkas */}
          <div className="grid grid-cols-2 gap-2 rounded-2xl bg-secondary/60 p-3 text-xs">
            <div>
              <span className="text-muted-foreground">Pelanggan</span>
              <p className="font-semibold text-foreground">
                {transaction.customer_name || "Pembeli langsung"}
              </p>
            </div>
            <div className="text-right">
              <span className="text-muted-foreground">Metode Bayar</span>
              <p className="font-semibold text-foreground">
                {POS_PAYMENT_LABEL[transaction.payment_method]}
              </p>
            </div>
          </div>

          {/* Item */}
          <div className="space-y-2 border-y py-3">
            {(transaction.pos_transaction_items ?? []).map((item) => (
              <div key={item.id} className="flex items-start justify-between gap-3 text-sm">
                <div className="min-w-0">
                  <p className="font-semibold text-foreground">
                    {item.qty}x {item.rasa}
                  </p>
                  <p className="wrap-break-word text-xs text-muted-foreground">
                    {item.topping.length > 0 ? item.topping.join(", ") : "Tanpa topping"}
                    {item.extra_topping_count > 0 && (
                      <span className="ml-1 font-medium text-amber-800">
                        (+{item.extra_topping_count} extra: +{rupiah(item.extra_topping_fee)}/cup)
                      </span>
                    )}
                  </p>
                </div>
                <span className="shrink-0 font-semibold tabular-nums">
                  {rupiah(item.subtotal)}
                </span>
              </div>
            ))}
          </div>

          {/* Total & Kembalian */}
          <div className="space-y-1.5 text-sm">
            {transaction.discount > 0 && (
              <>
                <div className="flex justify-between text-muted-foreground">
                  <span>Subtotal</span>
                  <span className="tabular-nums">{rupiah(transaction.subtotal)}</span>
                </div>
                <div className="flex justify-between text-emerald-700">
                  <span>Diskon</span>
                  <span className="tabular-nums">-{rupiah(transaction.discount)}</span>
                </div>
              </>
            )}
            <div className="flex justify-between font-heading text-base font-bold text-foreground">
              <span>Total ({transaction.total_cups} cup)</span>
              <span className="tabular-nums">{rupiah(transaction.total)}</span>
            </div>

            {transaction.payment_method === "cash" && (
              <div className="mt-2 space-y-1 rounded-2xl border border-emerald-200 bg-emerald-50 p-3 text-emerald-950">
                <div className="flex justify-between text-xs">
                  <span>Uang Tunai Diterima</span>
                  <span className="font-semibold tabular-nums">{rupiah(transaction.amount_paid)}</span>
                </div>
                <div className="flex justify-between font-heading text-base font-extrabold">
                  <span>Kembalian</span>
                  <span className="tabular-nums">{rupiah(transaction.change_amount)}</span>
                </div>
              </div>
            )}
          </div>

          {/* Kirim Struk Digital via WhatsApp */}
          <div className="space-y-2 rounded-2xl border bg-muted/30 p-3">
            <label htmlFor="pos-wa-receipt" className="block text-xs font-semibold text-foreground">
              Kirim struk digital via WhatsApp (opsional)
            </label>
            <div className="flex gap-2">
              <Input
                id="pos-wa-receipt"
                type="tel"
                placeholder="Nomor WA pembeli (kosongkan utk pilih kontak)"
                value={waNumber}
                onChange={(e) => setWaNumber(e.target.value)}
                className="h-10 rounded-xl text-xs"
              />
              <Button
                type="button"
                onClick={handleSendWa}
                className="h-10 shrink-0 rounded-xl bg-emerald-600 px-3 text-xs font-semibold text-white hover:bg-emerald-700"
              >
                <MessageCircle className="size-4" aria-hidden /> Kirim WA
              </Button>
            </div>
            <Button
              type="button"
              variant="ghost"
              size="sm"
              onClick={() => void handleCopy()}
              className="h-8 w-full text-xs text-muted-foreground"
            >
              {copied ? <Check className="size-3.5" /> : <Copy className="size-3.5" />}
              {copied ? "Teks struk tersalin" : "Salin teks struk"}
            </Button>
          </div>
        </div>

        <DialogFooter>
          <Button type="button" onClick={onClose} className="min-h-11 w-full rounded-xl font-bold sm:w-auto">
            Selesai &amp; Transaksi Baru
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
