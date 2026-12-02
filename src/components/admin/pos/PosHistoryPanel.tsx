"use client";

import {
  Ban,
  Calendar,
  Check,
  Clock,
  Copy,
  Download,
  Eye,
  Loader2,
  MessageCircle,
  Search,
  Sparkles,
} from "lucide-react";
import { useMemo, useState } from "react";
import { toast } from "sonner";
import { StatCard } from "@/components/admin/StatCard";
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
import { unduhCsv } from "@/lib/csv";
import { rupiah, tanggalJam, tanggalPanjang } from "@/lib/format";
import {
  POS_PAYMENT_LABEL,
  buatCsvTransaksiPos,
  formatLaporanHarianWaPos,
  geserTanggalYmd,
  hitungRekapHarianPos,
  tanggalHariIniWib,
} from "@/lib/pos";
import { posVoidSchema } from "@/lib/schemas";
import type { PosSession, PosTransactionWithItems } from "@/lib/types";
import { cn } from "@/lib/utils";
import { linkBagikanWa } from "@/lib/wa";

interface PosHistoryPanelProps {
  selectedDate: string;
  loadingDate: boolean;
  dailyTransactions: PosTransactionWithItems[];
  activeSession: PosSession | null;
  closedSessions: PosSession[];
  storeName: string;
  onDateChange: (ymd: string) => void;
  onViewReceipt: (tx: PosTransactionWithItems) => void;
  onVoidTransaction: (txId: string, reason: string) => Promise<boolean>;
}

interface FlavorBreakdownCardProps {
  title: string;
  columnLabel: string;
  rows: { rasa: string; qty: number; omzet: number; persenCup: number }[];
  emptyText: string;
  footerTotal?: { label: string; cups: number; subtotal: number };
}

function FlavorBreakdownCard({
  title,
  columnLabel,
  rows,
  emptyText,
  footerTotal,
}: FlavorBreakdownCardProps) {
  return (
    <section className="rounded-3xl border bg-card p-4 sm:p-5">
      <div className="flex items-center justify-between gap-2">
        <h3 className="font-heading text-base font-bold text-foreground">{title}</h3>
        <span className="text-xs text-muted-foreground">{rows.length} varian</span>
      </div>

      {rows.length === 0 ? (
        <p className="mt-4 rounded-2xl border border-dashed p-5 text-center text-xs text-muted-foreground">
          {emptyText}
        </p>
      ) : (
        <div className="mt-3 overflow-x-auto">
          <table className="w-full text-sm">
            <thead>
              <tr className="border-b text-xs text-muted-foreground">
                <th className="py-2 pr-2 text-left font-semibold">{columnLabel}</th>
                <th className="py-2 px-2 text-right font-semibold">Cup</th>
                <th className="py-2 px-2 text-right font-semibold">Porsi %</th>
                <th className="py-2 pl-2 text-right font-semibold">Omzet Item</th>
              </tr>
            </thead>
            <tbody className="divide-y">
              {rows.map((r, idx) => (
                <tr key={r.rasa}>
                  <td className="py-2.5 pr-2 font-medium text-foreground">
                    <span className="wrap-break-word">{r.rasa}</span>
                    {idx === 0 && (
                      <span className="ml-1.5 inline-flex items-center gap-0.5 rounded-full bg-accent px-2 py-0.5 text-[10px] font-bold text-accent-foreground">
                        <Sparkles className="size-2.5" aria-hidden /> Terlaris
                      </span>
                    )}
                  </td>
                  <td className="py-2.5 px-2 text-right font-bold tabular-nums">{r.qty}</td>
                  <td className="py-2.5 px-2 text-right text-xs text-muted-foreground tabular-nums">
                    {r.persenCup}%
                  </td>
                  <td className="py-2.5 pl-2 text-right font-semibold tabular-nums">
                    {rupiah(r.omzet)}
                  </td>
                </tr>
              ))}
            </tbody>
            {footerTotal && (
              <tfoot>
                <tr className="border-t-2 font-bold">
                  <td className="py-2.5 pr-2">{footerTotal.label}</td>
                  <td className="py-2.5 px-2 text-right tabular-nums">{footerTotal.cups}</td>
                  <td className="py-2.5 px-2 text-right tabular-nums">100%</td>
                  <td className="py-2.5 pl-2 text-right tabular-nums">
                    {rupiah(footerTotal.subtotal)}
                  </td>
                </tr>
              </tfoot>
            )}
          </table>
        </div>
      )}
    </section>
  );
}

export function PosHistoryPanel({
  selectedDate,
  loadingDate,
  dailyTransactions,
  activeSession,
  closedSessions,
  storeName,
  onDateChange,
  onViewReceipt,
  onVoidTransaction,
}: PosHistoryPanelProps) {
  const [cari, setCari] = useState("");
  const [copiedReport, setCopiedReport] = useState(false);
  const [voidTarget, setVoidTarget] = useState<PosTransactionWithItems | null>(null);
  const [voidReason, setVoidReason] = useState("");
  const [voiding, setVoiding] = useState(false);

  const todayWib = tanggalHariIniWib();
  const yesterdayWib = geserTanggalYmd(todayWib, -1);

  const rekap = useMemo(
    () => hitungRekapHarianPos(dailyTransactions),
    [dailyTransactions],
  );

  const maxJamCups = useMemo(
    () => Math.max(1, ...rekap.rekapPerJam.map((j) => j.cups)),
    [rekap.rekapPerJam],
  );

  const filteredTx = useMemo(() => {
    const q = cari.trim().toLowerCase();
    if (!q) return dailyTransactions;
    return dailyTransactions.filter((tx) => {
      if (tx.receipt_no.toLowerCase().includes(q)) return true;
      if ((tx.customer_name ?? "").toLowerCase().includes(q)) return true;
      return (tx.pos_transaction_items ?? []).some(
        (it) =>
          it.rasa.toLowerCase().includes(q) ||
          it.topping.some((t) => t.toLowerCase().includes(q)),
      );
    });
  }, [dailyTransactions, cari]);

  function handleExportCsv() {
    if (dailyTransactions.length === 0) {
      toast.error("Belum ada transaksi pada tanggal ini untuk diekspor.");
      return;
    }
    unduhCsv(`pos-harian-${selectedDate}.csv`, buatCsvTransaksiPos(dailyTransactions));
    toast.success(`CSV laporan ${selectedDate} berhasil diunduh.`);
  }

  async function handleCopyReportWa() {
    if (rekap.completedCount === 0) {
      toast.error("Belum ada transaksi selesai pada tanggal ini.");
      return;
    }
    try {
      await navigator.clipboard.writeText(
        formatLaporanHarianWaPos(selectedDate, rekap, storeName),
      );
      setCopiedReport(true);
      toast.success("Ringkasan laporan harian disalin.");
      setTimeout(() => setCopiedReport(false), 2000);
    } catch {
      toast.error("Gagal menyalin laporan.");
    }
  }

  function handleShareReportWa() {
    if (rekap.completedCount === 0) {
      toast.error("Belum ada transaksi selesai pada tanggal ini.");
      return;
    }
    const teks = formatLaporanHarianWaPos(selectedDate, rekap, storeName);
    window.open(linkBagikanWa(teks), "_blank", "noopener,noreferrer");
  }

  async function handleConfirmVoid() {
    if (!voidTarget) return;
    const parsed = posVoidSchema.safeParse({ reason: voidReason });
    if (!parsed.success) {
      toast.error(parsed.error.issues[0]?.message ?? "Alasan void tidak valid.");
      return;
    }
    setVoiding(true);
    const ok = await onVoidTransaction(voidTarget.id, parsed.data.reason);
    setVoiding(false);
    if (ok) {
      setVoidTarget(null);
      setVoidReason("");
    }
  }

  return (
    <div className="space-y-6">
      {/* Filter Tanggal & Aksi Laporan Harian */}
      <section className="flex flex-col gap-3 rounded-3xl border bg-card p-4 shadow-2xs lg:flex-row lg:items-center lg:justify-between">
        <div className="space-y-1">
          <div className="flex items-center gap-2">
            <Calendar className="size-4 text-primary" aria-hidden />
            <h2 className="font-heading text-base font-bold text-foreground">
              Rekap Penjualan Harian · {tanggalPanjang(selectedDate)}
            </h2>
          </div>
          <p className="text-xs text-muted-foreground">
            Data tersimpan permanen per tanggal WIB meski sesi jualan sudah ditutup.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <div className="flex items-center gap-1.5">
            <button
              type="button"
              onClick={() => onDateChange(todayWib)}
              className={cn(
                "min-h-10 rounded-xl border px-3 text-xs font-semibold transition-colors",
                selectedDate === todayWib
                  ? "border-primary bg-primary text-primary-foreground"
                  : "bg-background hover:bg-muted",
              )}
            >
              Hari Ini
            </button>
            <button
              type="button"
              onClick={() => onDateChange(yesterdayWib)}
              className={cn(
                "min-h-10 rounded-xl border px-3 text-xs font-semibold transition-colors",
                selectedDate === yesterdayWib
                  ? "border-primary bg-primary text-primary-foreground"
                  : "bg-background hover:bg-muted",
              )}
            >
              Kemarin
            </button>
          </div>

          <Input
            type="date"
            aria-label="Pilih tanggal rekap"
            value={selectedDate}
            onChange={(e) => {
              if (e.target.value) onDateChange(e.target.value);
            }}
            className="h-10 w-auto rounded-xl text-xs font-semibold"
          />

          <Button
            type="button"
            variant="outline"
            onClick={() => void handleCopyReportWa()}
            className="h-10 rounded-xl text-xs font-semibold"
          >
            {copiedReport ? <Check className="size-3.5" /> : <Copy className="size-3.5" />}
            {copiedReport ? "Tersalin" : "Salin Laporan"}
          </Button>

          <Button
            type="button"
            variant="outline"
            onClick={handleShareReportWa}
            className="h-10 rounded-xl border-emerald-200 bg-emerald-50 text-xs font-semibold text-emerald-800 hover:bg-emerald-100"
          >
            <MessageCircle className="size-3.5" aria-hidden /> Kirim WA
          </Button>

          <Button
            type="button"
            variant="outline"
            onClick={handleExportCsv}
            className="h-10 rounded-xl text-xs font-semibold"
          >
            <Download className="size-3.5" aria-hidden /> CSV
          </Button>
        </div>
      </section>

      {loadingDate ? (
        <div className="flex items-center justify-center gap-2 rounded-3xl border bg-card p-10 text-sm text-muted-foreground">
          <Loader2 className="size-5 animate-spin text-primary" aria-hidden />
          Memuat data penjualan tanggal {tanggalPanjang(selectedDate)}…
        </div>
      ) : (
        <>
          {/* KPI Utama Hari Ini */}
          <section aria-label="Ringkasan penjualan harian" className="grid grid-cols-2 gap-3 lg:grid-cols-4">
            <StatCard
              label="Omzet QRIS Bersih"
              value={rupiah(rekap.totalOmzet)}
              hint={`${rekap.completedCount} transaksi selesai${rekap.voidedCount > 0 ? ` (${rekap.voidedCount} void)` : ""}`}
              tone="pink"
            />
            <StatCard
              label="Total Cup Terjual"
              value={`${rekap.totalCups} cup`}
              hint={`Rata-rata ${rekap.avgCupsPerOrder} cup / transaksi`}
            />
            <StatCard
              label="Rata-rata Transaksi"
              value={rupiah(rekap.avgOrderValue)}
              hint="Nilai belanja rata-rata / struk"
            />
            <StatCard
              label="Extra Topping & Diskon"
              value={`+${rupiah(rekap.totalExtraToppingFee)}`}
              hint={`${rekap.totalExtraToppingCount} extra topping · Diskon ${rupiah(rekap.totalDiscount)}`}
            />
          </section>

          {/* Breakdown Rasa Pudding & Rasa Es Krim */}
          <div className="grid gap-4 lg:grid-cols-2">
            <FlavorBreakdownCard
              title="Penjualan per Rasa Pudding"
              columnLabel="Rasa Pudding"
              rows={rekap.rekapRasa}
              emptyText="Belum ada varian pudding terjual pada tanggal ini."
              footerTotal={{
                label: "Total Item (Sebelum Diskon)",
                cups: rekap.totalCups,
                subtotal: rekap.totalSubtotal,
              }}
            />

            <FlavorBreakdownCard
              title="Penjualan per Rasa Es Krim"
              columnLabel="Rasa Es Krim"
              rows={rekap.rekapEsKrim}
              emptyText="Belum ada data rasa es krim pada tanggal ini."
            />
          </div>

          {/* Pemakaian Topping & Rincian Kombinasi Menu */}
          <div className="grid gap-4 lg:grid-cols-2">
            <section className="rounded-3xl border bg-card p-4 sm:p-5">
              <div className="flex items-center justify-between gap-2">
                <h3 className="font-heading text-base font-bold text-foreground">
                  Pemakaian Topping
                </h3>
                <span className="text-xs text-muted-foreground">
                  {rekap.rekapTopping.reduce((n, t) => n + t.qty, 0)} total porsi
                </span>
              </div>

              {rekap.rekapTopping.length === 0 && rekap.tanpaToppingCups === 0 ? (
                <p className="mt-4 rounded-2xl border border-dashed p-5 text-center text-xs text-muted-foreground">
                  Belum ada pemakaian topping pada tanggal ini.
                </p>
              ) : (
                <div className="mt-3 space-y-3">
                  <ul className="divide-y text-sm">
                    {rekap.rekapTopping.map((t) => (
                      <li key={t.topping} className="flex items-center justify-between py-2.5">
                        <span className="font-medium text-foreground">{t.topping}</span>
                        <span className="font-bold tabular-nums">{t.qty} porsi</span>
                      </li>
                    ))}
                  </ul>
                  <div className="space-y-1 rounded-2xl bg-secondary/70 p-3 text-xs">
                    <div className="flex justify-between text-muted-foreground">
                      <span>Cup tanpa topping</span>
                      <span className="font-semibold text-foreground tabular-nums">
                        {rekap.tanpaToppingCups} cup
                      </span>
                    </div>
                    <div className="flex justify-between text-muted-foreground">
                      <span>Porsi extra topping (&gt; batas gratis)</span>
                      <span className="font-semibold text-amber-900 tabular-nums">
                        {rekap.totalExtraToppingCount} porsi (+{rupiah(rekap.totalExtraToppingFee)})
                      </span>
                    </div>
                  </div>
                </div>
              )}
            </section>

            <section className="rounded-3xl border bg-card p-4 sm:p-5">
              <h3 className="font-heading text-base font-bold text-foreground">
                Rincian Kombinasi Menu Terjual ({rekap.rekapKombinasi.length})
              </h3>
              <p className="text-xs text-muted-foreground">
                Kombinasi pudding, es krim &amp; topping yang paling sering dipesan pembeli hari ini.
              </p>

              {rekap.rekapKombinasi.length === 0 ? (
                <p className="mt-4 rounded-2xl border border-dashed p-5 text-center text-xs text-muted-foreground">
                  Belum ada menu terjual.
                </p>
              ) : (
                <ul className="mt-3 max-h-80 divide-y overflow-y-auto pr-1 text-sm">
                  {rekap.rekapKombinasi.map((k, idx) => (
                    <li key={k.key} className="flex items-start justify-between gap-3 py-2.5">
                      <div className="min-w-0">
                        <p className="wrap-break-word font-semibold text-foreground">
                          <span className="mr-1.5 text-xs font-bold text-muted-foreground">
                            #{idx + 1}
                          </span>
                          {k.rasa}
                        </p>
                        <p className="wrap-break-word text-xs text-muted-foreground">
                          {k.toppingText}
                          {k.hasExtra && (
                            <span className="ml-1.5 rounded-full bg-amber-100 px-1.5 py-0.5 text-[10px] font-bold text-amber-900">
                              +Extra
                            </span>
                          )}
                        </p>
                      </div>
                      <div className="shrink-0 text-right tabular-nums">
                        <p className="font-bold text-foreground">{k.qty} cup</p>
                        <p className="text-xs text-muted-foreground">{rupiah(k.omzet)}</p>
                      </div>
                    </li>
                  ))}
                </ul>
              )}
            </section>
          </div>

          {/* Distribusi Jam Ramai (WIB) */}
          <section className="rounded-3xl border bg-card p-4 sm:p-5">
              <div className="flex items-center gap-2">
                <Clock className="size-4 text-primary" aria-hidden />
                <h3 className="font-heading text-base font-bold text-foreground">
                  Distribusi Jam Ramai (WIB)
                </h3>
              </div>
              <p className="text-xs text-muted-foreground">
                Perbandingan jumlah cup dan omzet per jam pada tanggal ini.
              </p>

              {rekap.rekapPerJam.length === 0 ? (
                <p className="mt-4 rounded-2xl border border-dashed p-5 text-center text-xs text-muted-foreground">
                  Belum ada aktivitas penjualan.
                </p>
              ) : (
                <ul className="mt-4 space-y-3">
                  {rekap.rekapPerJam.map((j) => {
                    const pct = Math.max(8, Math.round((j.cups / maxJamCups) * 100));
                    return (
                      <li key={j.jam} className="space-y-1">
                        <div className="flex items-center justify-between text-xs">
                          <span className="font-semibold text-foreground">{j.label}</span>
                          <span className="text-muted-foreground tabular-nums">
                            <strong className="text-foreground">{j.cups} cup</strong> ({j.txCount} struk) ·{" "}
                            {rupiah(j.omzet)}
                          </span>
                        </div>
                        <div className="h-2.5 overflow-hidden rounded-full bg-muted">
                          <div
                            className="h-full rounded-full bg-brand-pink transition-all"
                            style={{ width: `${pct}%` }}
                          />
                        </div>
                      </li>
                    );
                  })}
                </ul>
              )}
          </section>
        </>
      )}

      {/* Daftar Lengkap Transaksi Tanggal Terpilih */}
      <section className="space-y-3 rounded-3xl border bg-card p-4 sm:p-5">
        <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
          <div>
            <h3 className="font-heading text-base font-bold text-foreground">
              Daftar Transaksi ({filteredTx.length})
            </h3>
            <p className="text-xs text-muted-foreground">
              Klik <strong>Struk</strong> untuk melihat rincian/kirim ulang WA. Void hanya tersedia
              untuk transaksi di sesi yang masih buka.
            </p>
          </div>
          <div className="relative w-full sm:w-64">
            <Search
              className="pointer-events-none absolute top-1/2 left-3 size-4 -translate-y-1/2 text-muted-foreground"
              aria-hidden
            />
            <Input
              placeholder="Cari no. struk, nama, atau menu…"
              value={cari}
              onChange={(e) => setCari(e.target.value)}
              className="h-10 rounded-xl pl-9 text-sm"
            />
          </div>
        </div>

        {filteredTx.length === 0 ? (
          <p className="rounded-2xl border border-dashed p-6 text-center text-sm text-muted-foreground">
            Tidak ada transaksi ditemukan pada tanggal {tanggalPanjang(selectedDate)}.
          </p>
        ) : (
          <ul className="space-y-2.5">
            {filteredTx.map((tx) => {
              const isVoid = tx.status === "voided";
              const canVoid =
                !isVoid &&
                activeSession?.status === "open" &&
                tx.session_id === activeSession.id;
              const ringkasItem = (tx.pos_transaction_items ?? [])
                .map((it) => {
                  const top = it.topping.length > 0 ? ` (${it.topping.join(", ")})` : "";
                  return `${it.qty}x ${it.rasa}${top}`;
                })
                .join("; ");

              return (
                <li
                  key={tx.id}
                  className={cn(
                    "flex flex-col justify-between gap-3 rounded-2xl border p-3.5 sm:flex-row sm:items-center",
                    isVoid ? "border-red-200 bg-red-50/50" : "bg-background",
                  )}
                >
                  <div className="min-w-0 space-y-1">
                    <div className="flex flex-wrap items-center gap-2">
                      <span className="font-mono text-sm font-bold text-foreground">
                        {tx.receipt_no}
                      </span>
                      <span
                        className={cn(
                          "rounded-full border px-2 py-0.5 text-[11px] font-bold",
                          isVoid
                            ? "border-red-200 bg-red-100 text-red-900"
                            : "border-emerald-200 bg-emerald-100 text-emerald-900",
                        )}
                      >
                        {isVoid ? "VOID" : POS_PAYMENT_LABEL[tx.payment_method]}
                      </span>
                      {tx.customer_name && (
                        <span className="text-xs font-semibold text-foreground">
                          · {tx.customer_name}
                        </span>
                      )}
                      <span className="text-xs text-muted-foreground">
                        · {tanggalJam(tx.created_at)}
                      </span>
                    </div>
                    <p className="wrap-break-word text-xs text-muted-foreground">
                      <strong className={cn("text-foreground", isVoid && "line-through")}>
                        {tx.total_cups} cup · {rupiah(tx.total)}
                      </strong>
                      {ringkasItem ? ` — ${ringkasItem}` : ""}
                    </p>
                    {isVoid && tx.void_reason && (
                      <p className="text-xs font-medium text-red-800">
                        Alasan void: {tx.void_reason}
                      </p>
                    )}
                  </div>

                  <div className="flex shrink-0 flex-wrap items-center gap-2">
                    <Button
                      type="button"
                      variant="outline"
                      size="sm"
                      onClick={() => onViewReceipt(tx)}
                      className="min-h-10 rounded-xl px-3 font-semibold"
                    >
                      <Eye className="size-4" aria-hidden /> Struk
                    </Button>
                    {canVoid && (
                      <Button
                        type="button"
                        variant="outline"
                        size="sm"
                        onClick={() => {
                          setVoidTarget(tx);
                          setVoidReason("");
                        }}
                        className="min-h-10 rounded-xl border-red-200 px-3 font-semibold text-red-700 hover:bg-red-50 hover:text-red-800"
                      >
                        <Ban className="size-4" aria-hidden /> Void
                      </Button>
                    )}
                  </div>
                </li>
              );
            })}
          </ul>
        )}
      </section>

      {/* Arsip Sesi Jualan Terakhir (Tanpa Modal / Laci Tunai) */}
      <section className="space-y-3 rounded-3xl border bg-card p-4 sm:p-5">
        <h3 className="font-heading text-base font-bold text-foreground">
          Arsip Sesi Jualan Terakhir ({closedSessions.length})
        </h3>
        {closedSessions.length === 0 ? (
          <p className="text-xs text-muted-foreground">
            Belum ada riwayat sesi jualan yang pernah ditutup.
          </p>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full min-w-[540px] text-left text-xs sm:text-sm">
              <thead>
                <tr className="border-b text-muted-foreground">
                  <th className="py-2 pr-3 font-semibold">Waktu Buka / Tutup</th>
                  <th className="py-2 pr-3 font-semibold">Event / Lokasi</th>
                  <th className="py-2 pr-3 text-right font-semibold">Omzet POS</th>
                  <th className="py-2 pr-3 text-right font-semibold">Mutasi QRIS</th>
                  <th className="py-2 text-right font-semibold">Selisih</th>
                </tr>
              </thead>
              <tbody className="divide-y">
                {closedSessions.map((s) => {
                  const diff = s.cash_difference ?? 0;
                  return (
                    <tr key={s.id}>
                      <td className="py-2.5 pr-3">
                        <p className="font-medium text-foreground">{tanggalJam(s.opened_at)}</p>
                        <p className="text-[11px] text-muted-foreground">
                          s.d. {s.closed_at ? tanggalJam(s.closed_at) : "-"}
                        </p>
                      </td>
                      <td className="py-2.5 pr-3">
                        <p className="font-medium">{s.location_note || "Jualan Langsung"}</p>
                        <p className="text-[11px] text-muted-foreground">{s.opened_by}</p>
                      </td>
                      <td className="py-2.5 pr-3 text-right tabular-nums">
                        {rupiah(s.expected_cash ?? 0)}
                      </td>
                      <td className="py-2.5 pr-3 text-right font-semibold tabular-nums">
                        {rupiah(s.actual_cash ?? 0)}
                      </td>
                      <td
                        className={cn(
                          "py-2.5 text-right font-bold tabular-nums",
                          diff === 0
                            ? "text-emerald-700"
                            : diff > 0
                              ? "text-sky-700"
                              : "text-red-700",
                        )}
                      >
                        {diff > 0 ? `+${rupiah(diff)}` : rupiah(diff)}
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
      </section>

      {/* Dialog Void Transaksi */}
      <Dialog open={Boolean(voidTarget)} onOpenChange={(open) => !open && setVoidTarget(null)}>
        <DialogContent className="sm:max-w-md">
          <DialogHeader>
            <DialogTitle>Void Transaksi {voidTarget?.receipt_no}</DialogTitle>
            <DialogDescription>
              Transaksi yang di-void tidak akan dihitung dalam omzet maupun rekap harian, namun tetap
              tercatat sebagai riwayat audit.
            </DialogDescription>
          </DialogHeader>
          <div className="space-y-2">
            <label htmlFor="pos-void-reason" className="block text-xs font-semibold">
              Alasan Pembatalan (Wajib)
            </label>
            <Input
              id="pos-void-reason"
              placeholder="Mis. Salah input rasa / pembeli batal"
              value={voidReason}
              onChange={(e) => setVoidReason(e.target.value)}
              className="h-11 rounded-xl"
            />
          </div>
          <DialogFooter>
            <Button
              type="button"
              variant="outline"
              onClick={() => setVoidTarget(null)}
              disabled={voiding}
              className="min-h-11 rounded-xl"
            >
              Batal
            </Button>
            <Button
              type="button"
              variant="destructive"
              onClick={() => void handleConfirmVoid()}
              disabled={voiding}
              className="min-h-11 rounded-xl font-bold"
            >
              {voiding ? <Loader2 className="size-4 animate-spin" /> : "Konfirmasi Void"}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  );
}
