"use client";

import {
  CheckCircle2,
  Loader2,
  Minus,
  Plus,
  QrCode,
  ShoppingCart,
  Trash2,
} from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { formatAngkaRibuan, rupiah } from "@/lib/format";
import {
  hitungHargaItemPos,
  hitungRingkasanKeranjangPos,
} from "@/lib/pos";
import type { PosCartItem, PosSettings } from "@/lib/types";

interface PosCartPanelProps {
  cart: PosCartItem[];
  settings: PosSettings;
  customerName: string;
  discountText: string;
  notes: string;
  submitting: boolean;
  onCustomerNameChange: (val: string) => void;
  onDiscountTextChange: (val: string) => void;
  onNotesChange: (val: string) => void;
  onUpdateQty: (id: string, delta: number) => void;
  onRemoveItem: (id: string) => void;
  onClearCart: () => void;
  onShowQris: () => void;
  onSubmit: () => void;
}

export function PosCartPanel({
  cart,
  settings,
  customerName,
  discountText,
  notes,
  submitting,
  onCustomerNameChange,
  onDiscountTextChange,
  onNotesChange,
  onUpdateQty,
  onRemoveItem,
  onClearCart,
  onShowQris,
  onSubmit,
}: PosCartPanelProps) {
  const discountNum = Number(discountText.replace(/\D/g, "")) || 0;
  const summary = hitungRingkasanKeranjangPos(cart, discountNum, settings);
  const canSubmit = cart.length > 0 && !submitting;

  return (
    <div className="flex flex-col gap-4 rounded-3xl border bg-card p-4 shadow-xs sm:p-5">
      {/* Header Keranjang */}
      <div className="flex items-center justify-between gap-2 border-b pb-3">
        <div className="flex items-center gap-2">
          <ShoppingCart className="size-5 text-primary" aria-hidden />
          <h2 className="font-heading text-lg font-bold text-foreground">
            Keranjang ({summary.totalCups} cup)
          </h2>
        </div>
        {cart.length > 0 && (
          <button
            type="button"
            onClick={onClearCart}
            className="min-h-9 rounded-lg px-2.5 text-xs font-semibold text-destructive hover:bg-destructive/10"
          >
            Kosongkan
          </button>
        )}
      </div>

      {/* Daftar Item */}
      {cart.length === 0 ? (
        <div className="rounded-2xl border border-dashed bg-muted/20 p-6 text-center text-sm text-muted-foreground">
          Belum ada cup di keranjang. Pilih rasa &amp; topping di sebelah kiri.
        </div>
      ) : (
        <ul className="max-h-72 space-y-2.5 overflow-y-auto pr-1">
          {cart.map((item) => {
            const harga = hitungHargaItemPos({
              toppingCount: item.topping.length,
              qty: item.qty,
              basePrice: settings.base_price,
              freeToppingLimit: settings.free_topping_limit,
              extraToppingPrice: settings.extra_topping_price,
            });
            return (
              <li
                key={item.id}
                className="flex items-start justify-between gap-2 rounded-2xl border bg-background p-3"
              >
                <div className="min-w-0 flex-1 space-y-1">
                  <p className="wrap-break-word font-heading text-sm font-bold text-foreground">
                    {item.rasa}
                  </p>
                  <p className="wrap-break-word text-xs text-muted-foreground">
                    {item.topping.length > 0 ? item.topping.join(", ") : "Tanpa topping"}
                  </p>
                  <div className="flex flex-wrap items-center gap-1.5 text-xs">
                    <span className="font-semibold text-primary">
                      {rupiah(harga.unitPrice)}/cup
                    </span>
                    {harga.extraToppingCount > 0 && (
                      <span className="rounded-full bg-amber-100 px-2 py-0.5 text-[10px] font-bold text-amber-900">
                        +{harga.extraToppingCount} extra topping
                      </span>
                    )}
                  </div>
                </div>

                <div className="flex shrink-0 flex-col items-end gap-2">
                  <div className="flex items-center gap-1">
                    <Button
                      type="button"
                      variant="outline"
                      size="icon-sm"
                      className="size-9 rounded-lg"
                      onClick={() => onUpdateQty(item.id, -1)}
                      aria-label={`Kurangi ${item.rasa}`}
                    >
                      <Minus className="size-3.5" />
                    </Button>
                    <span className="w-6 text-center text-sm font-bold tabular-nums">
                      {item.qty}
                    </span>
                    <Button
                      type="button"
                      variant="outline"
                      size="icon-sm"
                      className="size-9 rounded-lg"
                      onClick={() => onUpdateQty(item.id, 1)}
                      aria-label={`Tambah ${item.rasa}`}
                    >
                      <Plus className="size-3.5" />
                    </Button>
                    <Button
                      type="button"
                      variant="ghost"
                      size="icon-sm"
                      className="size-9 rounded-lg text-destructive hover:bg-destructive/10 hover:text-destructive"
                      onClick={() => onRemoveItem(item.id)}
                      aria-label={`Hapus ${item.rasa}`}
                    >
                      <Trash2 className="size-3.5" />
                    </Button>
                  </div>
                  <span className="text-xs font-bold text-foreground tabular-nums">
                    {rupiah(harga.subtotal)}
                  </span>
                </div>
              </li>
            );
          })}
        </ul>
      )}

      {/* Detail Pembeli & Diskon */}
      <div className="grid gap-2.5 sm:grid-cols-2">
        <div>
          <label htmlFor="pos-customer-name" className="mb-1 block text-xs font-medium text-muted-foreground">
            Nama pembeli (opsional)
          </label>
          <Input
            id="pos-customer-name"
            placeholder="Mis. Kak Rani"
            value={customerName}
            onChange={(e) => onCustomerNameChange(e.target.value)}
            className="h-11 rounded-xl"
          />
        </div>
        <div>
          <label htmlFor="pos-discount" className="mb-1 block text-xs font-medium text-muted-foreground">
            Diskon / Promo (Rp)
          </label>
          <Input
            id="pos-discount"
            type="text"
            inputMode="numeric"
            placeholder="0"
            value={formatAngkaRibuan(discountText)}
            onChange={(e) => onDiscountTextChange(e.target.value.replace(/\D/g, ""))}
            className="h-11 rounded-xl tabular-nums"
          />
        </div>
      </div>

      <div>
        <label htmlFor="pos-notes" className="mb-1 block text-xs font-medium text-muted-foreground">
          Catatan transaksi (opsional)
        </label>
        <Input
          id="pos-notes"
          placeholder="Mis. Sendok dipisah"
          value={notes}
          onChange={(e) => onNotesChange(e.target.value)}
          className="h-11 rounded-xl"
        />
      </div>

      {/* Ringkasan Total */}
      <div className="space-y-1.5 rounded-2xl bg-secondary/70 p-3.5 text-sm">
        <div className="flex justify-between text-muted-foreground">
          <span>Subtotal ({summary.totalCups} cup)</span>
          <span className="tabular-nums">{rupiah(summary.subtotal)}</span>
        </div>
        {summary.discountApplied > 0 && (
          <div className="flex justify-between text-emerald-700">
            <span>Diskon</span>
            <span className="tabular-nums">-{rupiah(summary.discountApplied)}</span>
          </div>
        )}
        <div className="flex items-baseline justify-between border-t border-border/70 pt-2">
          <span className="font-heading font-bold text-foreground">Total Tagihan</span>
          <span className="font-heading text-2xl font-extrabold text-primary tabular-nums">
            {rupiah(summary.total)}
          </span>
        </div>
      </div>

      {/* Pembayaran QRIS Only */}
      <div className="space-y-2.5 rounded-2xl border bg-background p-3.5">
        <div className="flex items-center justify-between gap-2">
          <span className="inline-flex items-center gap-1.5 text-xs font-bold uppercase tracking-wider text-primary">
            <QrCode className="size-4" aria-hidden /> Pembayaran QRIS
          </span>
          <span className="rounded-full bg-accent px-2.5 py-0.5 text-[11px] font-semibold text-accent-foreground">
            QRIS Only
          </span>
        </div>
        <p className="text-xs text-muted-foreground">
          Tunjukkan kode QRIS kepada pembeli, pastikan notifikasi pembayaran masuk, lalu konfirmasi
          lunas.
        </p>
        <Button
          type="button"
          variant="outline"
          disabled={cart.length === 0}
          onClick={onShowQris}
          className="min-h-11 w-full rounded-xl border-primary/30 font-semibold text-primary hover:bg-accent"
        >
          <QrCode className="size-4" aria-hidden /> Tampilkan Layar QRIS · {rupiah(summary.total)}
        </Button>
      </div>

      {/* Submit */}
      <Button
        type="button"
        onClick={onSubmit}
        disabled={!canSubmit}
        className="min-h-12 w-full rounded-2xl text-base font-bold shadow-sm"
      >
        {submitting ? (
          <>
            <Loader2 className="size-5 animate-spin" aria-hidden /> Menyimpan Transaksi…
          </>
        ) : (
          <>
            <CheckCircle2 className="size-5" aria-hidden /> Konfirmasi Lunas (QRIS) ·{" "}
            {rupiah(summary.total)}
          </>
        )}
      </Button>
    </div>
  );
}
