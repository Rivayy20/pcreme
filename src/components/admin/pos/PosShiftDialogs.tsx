"use client";

import { Loader2, LockKeyhole, QrCode, Save, Store } from "lucide-react";
import Image from "next/image";
import { useState } from "react";
import { toast } from "sonner";
import qrisImg from "@/assets/qris.jpg";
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
import { formatAngkaRibuan, rupiah } from "@/lib/format";
import type { RekapShiftPos } from "@/lib/pos";
import { posCloseSessionSchema, posOpenSessionSchema, posSettingsSchema } from "@/lib/schemas";
import type { PosSession, PosSettings } from "@/lib/types";
import { cn } from "@/lib/utils";

/* ==================== 1. BUKA SESI KASIR (QRIS ONLY) ==================== */

export function OpenShiftCard({
  onOpenShift,
}: {
  onOpenShift: (locationNote: string) => Promise<boolean>;
}) {
  const [locationNote, setLocationNote] = useState("");
  const [submitting, setSubmitting] = useState(false);

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    const parsed = posOpenSessionSchema.safeParse({
      location_note: locationNote,
    });
    if (!parsed.success) {
      toast.error(parsed.error.issues[0]?.message ?? "Data buka kasir tidak valid.");
      return;
    }

    setSubmitting(true);
    await onOpenShift(parsed.data.location_note);
    setSubmitting(false);
  }

  return (
    <form
      onSubmit={(e) => void handleSubmit(e)}
      className="mx-auto max-w-lg space-y-5 rounded-3xl border bg-card p-5 shadow-xs sm:p-7"
    >
      <div className="flex items-center gap-3">
        <span className="flex size-12 shrink-0 items-center justify-center rounded-2xl bg-accent text-accent-foreground">
          <Store className="size-6" aria-hidden />
        </span>
        <div>
          <h2 className="font-heading text-xl font-bold text-foreground">
            Mulai Sesi Jualan (POS)
          </h2>
          <p className="text-xs text-muted-foreground sm:text-sm">
            Metode pembayaran otomatis menggunakan <strong>QRIS</strong>. Isi nama event atau
            lokasi stand jika perlu, lalu mulai catat pesanan.
          </p>
        </div>
      </div>

      <div className="space-y-2">
        <label htmlFor="pos-location-note" className="block text-xs font-semibold text-foreground">
          Nama Event / Lokasi Jualan (Opsional)
        </label>
        <Input
          id="pos-location-note"
          placeholder="Mis. Market Day / Booth Fakultas Ekonomi"
          value={locationNote}
          onChange={(e) => setLocationNote(e.target.value)}
          className="h-12 rounded-xl"
        />
      </div>

      <Button
        type="submit"
        disabled={submitting}
        className="min-h-12 w-full rounded-2xl text-base font-bold"
      >
        {submitting ? (
          <>
            <Loader2 className="size-5 animate-spin" aria-hidden /> Membuka Sesi Kasir…
          </>
        ) : (
          "Mulai Jualan Sekarang"
        )}
      </Button>
    </form>
  );
}

/* ==================== 2. TUTUP SESI & REKONSILIASI MUTASI QRIS ==================== */

export function CloseShiftDialog({
  open,
  session,
  rekap,
  onOpenChange,
  onConfirmClose,
}: {
  open: boolean;
  session: PosSession | null;
  rekap: RekapShiftPos;
  onOpenChange: (open: boolean) => void;
  onConfirmClose: (actualQris: number | null, closeNotes: string) => Promise<boolean>;
}) {
  const [actualQrisText, setActualQrisText] = useState(String(rekap.totalOmzet));
  const [closeNotes, setCloseNotes] = useState("");
  const [submitting, setSubmitting] = useState(false);

  if (!session) return null;

  const hasActualInput = actualQrisText.trim().length > 0;
  const actualNum = hasActualInput ? Number(actualQrisText.replace(/\D/g, "")) || 0 : null;
  const diff = actualNum !== null ? actualNum - rekap.totalOmzet : 0;

  async function handleSubmit() {
    const parsed = posCloseSessionSchema.safeParse({
      actual_qris: actualNum,
      close_notes: closeNotes,
    });
    if (!parsed.success) {
      toast.error(parsed.error.issues[0]?.message ?? "Nominal mutasi QRIS tidak valid.");
      return;
    }
    setSubmitting(true);
    const ok = await onConfirmClose(parsed.data.actual_qris, parsed.data.close_notes);
    setSubmitting(false);
    if (ok) {
      onOpenChange(false);
    }
  }

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-h-[90vh] overflow-y-auto sm:max-w-md">
        <DialogHeader>
          <DialogTitle className="flex items-center gap-2 text-lg font-bold">
            <LockKeyhole className="size-5 text-primary" aria-hidden />
            Tutup Sesi &amp; Cek Mutasi QRIS
          </DialogTitle>
          <DialogDescription>
            Cocokkan total omzet POS dengan mutasi QRIS masuk di aplikasi merchant sebelum menutup
            sesi jualan.
          </DialogDescription>
        </DialogHeader>

        <div className="space-y-4">
          <div className="space-y-2 rounded-2xl bg-secondary/70 p-3.5 text-sm">
            <div className="flex justify-between text-xs text-muted-foreground">
              <span>Event / Lokasi</span>
              <span className="font-semibold text-foreground">
                {session.location_note || "Jualan Langsung"}
              </span>
            </div>
            <div className="flex justify-between text-xs text-muted-foreground">
              <span>Transaksi Selesai</span>
              <span className="font-semibold text-foreground">
                {rekap.completedCount} struk ({rekap.totalCups} cup)
                {rekap.voidedCount > 0 ? ` · ${rekap.voidedCount} void` : ""}
              </span>
            </div>
            <div className="flex justify-between border-t pt-2 font-heading font-bold text-foreground">
              <span>Total Omzet QRIS (POS)</span>
              <span className="text-primary tabular-nums">{rupiah(rekap.totalOmzet)}</span>
            </div>
          </div>

          <div className="space-y-2">
            <label htmlFor="pos-actual-qris" className="block text-xs font-semibold">
              Total Mutasi QRIS Masuk (Rp · Opsional)
            </label>
            <Input
              id="pos-actual-qris"
              type="text"
              inputMode="numeric"
              placeholder={`Sesuai POS (${rupiah(rekap.totalOmzet)})`}
              value={formatAngkaRibuan(actualQrisText)}
              onChange={(e) => setActualQrisText(e.target.value.replace(/\D/g, ""))}
              className="h-12 rounded-xl text-lg font-bold tabular-nums"
            />
            <div className="flex items-center justify-between gap-2">
              <button
                type="button"
                onClick={() => setActualQrisText(String(rekap.totalOmzet))}
                className="text-xs font-semibold text-primary hover:underline"
              >
                Samakan dengan POS ({rupiah(rekap.totalOmzet)})
              </button>
              {hasActualInput && (
                <button
                  type="button"
                  onClick={() => setActualQrisText("")}
                  className="text-xs text-muted-foreground hover:underline"
                >
                  Lewati cek mutasi
                </button>
              )}
            </div>
          </div>

          {actualNum !== null && (
            <div
              className={cn(
                "flex items-center justify-between rounded-xl border px-3.5 py-2.5 text-sm font-bold",
                diff === 0
                  ? "border-emerald-300 bg-emerald-50 text-emerald-950"
                  : diff > 0
                    ? "border-sky-300 bg-sky-50 text-sky-950"
                    : "border-red-300 bg-red-50 text-red-950",
              )}
            >
              <span>
                {diff === 0 ? "Mutasi QRIS: Cocok" : diff > 0 ? "Selisih Lebih" : "Selisih Kurang"}
              </span>
              <span className="tabular-nums">
                {diff > 0 ? `+${rupiah(diff)}` : rupiah(diff)}
              </span>
            </div>
          )}

          <div className="space-y-1.5">
            <label htmlFor="pos-close-notes" className="block text-xs font-semibold">
              Catatan Tutup Sesi (Opsional)
            </label>
            <Input
              id="pos-close-notes"
              placeholder="Mis. Sold out jam 16.00, mutasi cocok"
              value={closeNotes}
              onChange={(e) => setCloseNotes(e.target.value)}
              className="h-11 rounded-xl"
            />
          </div>
        </div>

        <DialogFooter>
          <Button
            type="button"
            variant="outline"
            onClick={() => onOpenChange(false)}
            disabled={submitting}
            className="min-h-11 rounded-xl"
          >
            Batal
          </Button>
          <Button
            type="button"
            onClick={() => void handleSubmit()}
            disabled={submitting}
            className="min-h-11 rounded-xl font-bold"
          >
            {submitting ? <Loader2 className="size-4 animate-spin" /> : "Tutup Sesi & Lihat Rekap"}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}

/* ==================== 3. PENGATURAN HARGA POS ==================== */

export function PosSettingsPanel({
  settings,
  onSaveSettings,
}: {
  settings: PosSettings;
  onSaveSettings: (values: {
    store_name: string;
    base_price: number;
    free_topping_limit: number;
    extra_topping_price: number;
  }) => Promise<boolean>;
}) {
  const [storeName, setStoreName] = useState(settings.store_name);
  const [basePriceText, setBasePriceText] = useState(String(settings.base_price));
  const [freeLimitText, setFreeLimitText] = useState(String(settings.free_topping_limit));
  const [extraPriceText, setExtraPriceText] = useState(String(settings.extra_topping_price));
  const [saving, setSaving] = useState(false);

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    const parsed = posSettingsSchema.safeParse({
      store_name: storeName,
      base_price: Number(basePriceText.replace(/\D/g, "")) || 0,
      free_topping_limit: Number(freeLimitText.replace(/\D/g, "")) || 0,
      extra_topping_price: Number(extraPriceText.replace(/\D/g, "")) || 0,
    });
    if (!parsed.success) {
      toast.error(parsed.error.issues[0]?.message ?? "Pengaturan harga tidak valid.");
      return;
    }
    setSaving(true);
    await onSaveSettings(parsed.data);
    setSaving(false);
  }

  return (
    <form
      onSubmit={(e) => void handleSubmit(e)}
      className="mx-auto max-w-xl space-y-5 rounded-3xl border bg-card p-5 shadow-xs sm:p-6"
    >
      <div>
        <h3 className="font-heading text-lg font-bold text-foreground">
          Pengaturan Harga &amp; Extra Topping POS
        </h3>
        <p className="text-xs text-muted-foreground sm:text-sm">
          Perubahan harga hanya berlaku untuk transaksi kasir (POS) berikutnya dan tidak memengaruhi
          harga batch Pre-Order online.
        </p>
      </div>

      <div className="space-y-4">
        <div>
          <label htmlFor="pos-set-store" className="mb-1 block text-xs font-semibold">
            Nama Toko di Struk WhatsApp
          </label>
          <Input
            id="pos-set-store"
            value={storeName}
            onChange={(e) => setStoreName(e.target.value)}
            className="h-11 rounded-xl"
          />
        </div>

        <div className="grid gap-4 sm:grid-cols-3">
          <div>
            <label htmlFor="pos-set-base" className="mb-1 block text-xs font-semibold">
              Harga Dasar / Cup (Rp)
            </label>
            <Input
              id="pos-set-base"
              type="text"
              inputMode="numeric"
              value={formatAngkaRibuan(basePriceText)}
              onChange={(e) => setBasePriceText(e.target.value.replace(/\D/g, ""))}
              className="h-11 rounded-xl font-semibold tabular-nums"
            />
          </div>

          <div>
            <label htmlFor="pos-set-limit" className="mb-1 block text-xs font-semibold">
              Topping Gratis Maks.
            </label>
            <Input
              id="pos-set-limit"
              type="text"
              inputMode="numeric"
              value={formatAngkaRibuan(freeLimitText)}
              onChange={(e) => setFreeLimitText(e.target.value.replace(/\D/g, ""))}
              className="h-11 rounded-xl font-semibold tabular-nums"
            />
          </div>

          <div>
            <label htmlFor="pos-set-extra" className="mb-1 block text-xs font-semibold">
              Biaya Extra Topping (Rp)
            </label>
            <Input
              id="pos-set-extra"
              type="text"
              inputMode="numeric"
              value={formatAngkaRibuan(extraPriceText)}
              onChange={(e) => setExtraPriceText(e.target.value.replace(/\D/g, ""))}
              className="h-11 rounded-xl font-semibold tabular-nums"
            />
          </div>
        </div>

        <div className="rounded-2xl bg-secondary/70 p-3.5 text-xs text-muted-foreground">
          <strong>Simulasi:</strong> Dengan pengaturan di atas, cup dengan{" "}
          {(Number(freeLimitText) || 0) + 1} topping akan dikenakan harga{" "}
          <strong className="text-foreground">
            {rupiah((Number(basePriceText) || 0) + (Number(extraPriceText) || 0))}
          </strong>
          .
        </div>
      </div>

      <Button type="submit" disabled={saving} className="min-h-11 rounded-2xl px-6 font-bold">
        {saving ? <Loader2 className="size-4 animate-spin" /> : <Save className="size-4" />}
        Simpan Pengaturan POS
      </Button>
    </form>
  );
}

/* ==================== 4. MODAL QRIS PEMBELI ==================== */

export function QrisDisplayDialog({
  open,
  total,
  storeName,
  onOpenChange,
}: {
  open: boolean;
  total: number;
  storeName: string;
  onOpenChange: (open: boolean) => void;
}) {
  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="sm:max-w-sm">
        <DialogHeader>
          <DialogTitle className="flex items-center justify-center gap-2 text-center text-lg font-bold">
            <QrCode className="size-5 text-primary" aria-hidden /> Scan QRIS {storeName}
          </DialogTitle>
          <DialogDescription className="text-center">
            Tunjukkan layar ini ke pembeli untuk melakukan pembayaran QRIS.
          </DialogDescription>
        </DialogHeader>

        <div className="flex flex-col items-center space-y-3">
          <div className="w-full rounded-2xl bg-accent/60 p-3 text-center">
            <p className="text-xs font-medium text-muted-foreground">Total yang harus dibayar</p>
            <p className="font-heading text-2xl font-extrabold text-primary tabular-nums">
              {rupiah(total)}
            </p>
          </div>
          <div className="overflow-hidden rounded-2xl border bg-white p-2 shadow-xs">
            <Image
              src={qrisImg}
              alt={`Kode QRIS ${storeName}`}
              width={280}
              height={340}
              className="h-auto w-64 object-contain"
            />
          </div>
        </div>

        <DialogFooter>
          <Button
            type="button"
            onClick={() => onOpenChange(false)}
            className="min-h-11 w-full rounded-xl font-bold"
          >
            Tutup Layar QRIS
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
