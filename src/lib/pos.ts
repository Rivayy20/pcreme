import { rupiah, tanggalJam, tanggalPanjang } from "@/lib/format";
import type {
  PosCartItem,
  PosPaymentMethod,
  PosSession,
  PosSettings,
  PosTransactionWithItems,
} from "@/lib/types";

export const DEFAULT_POS_SETTINGS: PosSettings = {
  id: 1,
  base_price: 15000,
  free_topping_limit: 2,
  extra_topping_price: 2000,
  store_name: "P'crème",
  updated_at: "",
};

export const POS_PAYMENT_LABEL: Record<PosPaymentMethod, string> = {
  cash: "Tunai",
  qris: "QRIS",
  transfer: "Transfer Mandiri",
};

export interface HargaItemPos {
  extraToppingCount: number;
  extraToppingFee: number;
  unitPrice: number;
  subtotal: number;
}

/** Hitung harga 1 baris item POS termasuk biaya topping tambahan di atas batas gratis. */
export function hitungHargaItemPos(params: {
  toppingCount: number;
  qty: number;
  basePrice: number;
  freeToppingLimit: number;
  extraToppingPrice: number;
}): HargaItemPos {
  const safeQty = Math.max(0, Math.floor(params.qty));
  const safeTop = Math.max(0, Math.floor(params.toppingCount));
  const safeLimit = Math.max(0, Math.floor(params.freeToppingLimit));
  const safeBase = Math.max(0, Math.floor(params.basePrice));
  const safeExtraPrice = Math.max(0, Math.floor(params.extraToppingPrice));

  const extraToppingCount = Math.max(0, safeTop - safeLimit);
  const extraToppingFee = extraToppingCount * safeExtraPrice;
  const unitPrice = safeBase + extraToppingFee;
  const subtotal = unitPrice * safeQty;

  return {
    extraToppingCount,
    extraToppingFee,
    unitPrice,
    subtotal,
  };
}

export interface RingkasanKeranjangPos {
  totalCups: number;
  subtotal: number;
  discountApplied: number;
  total: number;
}

/** Hitung total cup, subtotal, diskon (di-clamp ke subtotal), dan total akhir keranjang POS. */
export function hitungRingkasanKeranjangPos(
  items: Pick<PosCartItem, "topping" | "qty">[],
  discount: number,
  settings: Pick<PosSettings, "base_price" | "free_topping_limit" | "extra_topping_price">,
): RingkasanKeranjangPos {
  let totalCups = 0;
  let subtotal = 0;

  for (const item of items) {
    const qty = Math.max(0, Math.floor(item.qty));
    const harga = hitungHargaItemPos({
      toppingCount: item.topping.length,
      qty,
      basePrice: settings.base_price,
      freeToppingLimit: settings.free_topping_limit,
      extraToppingPrice: settings.extra_topping_price,
    });
    totalCups += qty;
    subtotal += harga.subtotal;
  }

  const safeDiscount = Number.isFinite(discount) ? Math.max(0, Math.floor(discount)) : 0;
  const discountApplied = Math.min(subtotal, safeDiscount);
  const total = subtotal - discountApplied;

  return {
    totalCups,
    subtotal,
    discountApplied,
    total,
  };
}

/** Validasi pembayaran dan hitung kembalian sesuai metode pembayaran POS. */
export function hitungKembalianPos(
  total: number,
  amountPaid: number,
  paymentMethod: PosPaymentMethod,
): { valid: boolean; change: number; kurang: number } {
  const safeTotal = Math.max(0, Math.floor(total));
  if (paymentMethod !== "cash") {
    return { valid: true, change: 0, kurang: 0 };
  }
  const safePaid = Number.isFinite(amountPaid) ? Math.max(0, Math.floor(amountPaid)) : 0;
  if (safePaid < safeTotal) {
    return { valid: false, change: 0, kurang: safeTotal - safePaid };
  }
  return { valid: true, change: safePaid - safeTotal, kurang: 0 };
}

/**
 * Menghasilkan daftar tombol nominal cepat tunai untuk kasir.
 * Selalu diawali nominal pas (`total`), lalu diikuti pecahan umum di atasnya (maks 5 tombol).
 */
export function nominalCepatTunai(total: number): number[] {
  const safeTotal = Math.max(0, Math.floor(total));
  if (safeTotal === 0) return [0];

  const hasil: number[] = [safeTotal];
  const kandidat = new Set<number>();

  // Kelipatan 5.000 & 10.000 terdekat di atas total
  const naik5k = Math.ceil((safeTotal + 1) / 5000) * 5000;
  const naik10k = Math.ceil((safeTotal + 1) / 10000) * 10000;
  kandidat.add(naik5k);
  kandidat.add(naik10k);

  // Pecahan uang kertas Rupiah standar
  for (const pecahan of [20000, 30000, 50000, 100000, 150000, 200000]) {
    if (pecahan > safeTotal) kandidat.add(pecahan);
  }

  const tambahan = Array.from(kandidat)
    .filter((n) => n > safeTotal)
    .sort((a, b) => a - b)
    .slice(0, 4);

  return [...hasil, ...tambahan];
}

export interface RekapShiftPos {
  completedCount: number;
  voidedCount: number;
  totalCups: number;
  totalOmzet: number;
  cashOmzet: number;
  qrisOmzet: number;
  transferOmzet: number;
  expectedCash: number;
  rekapRasa: { rasa: string; qty: number }[];
  rekapTopping: { topping: string; qty: number }[];
}

/** Hitung ringkasan omzet, kas laci, dan rekap produk untuk 1 shift kasir (mengabaikan void). */
export function hitungRekapShiftPos(
  session: Pick<PosSession, "opening_cash">,
  transactions: PosTransactionWithItems[],
): RekapShiftPos {
  let completedCount = 0;
  let voidedCount = 0;
  let totalCups = 0;
  let totalOmzet = 0;
  let cashOmzet = 0;
  let qrisOmzet = 0;
  let transferOmzet = 0;

  const rasaMap = new Map<string, number>();
  const toppingMap = new Map<string, number>();

  for (const tx of transactions) {
    if (tx.status === "voided") {
      voidedCount += 1;
      continue;
    }

    completedCount += 1;
    totalCups += tx.total_cups;
    totalOmzet += tx.total;

    if (tx.payment_method === "cash") cashOmzet += tx.total;
    else if (tx.payment_method === "qris") qrisOmzet += tx.total;
    else if (tx.payment_method === "transfer") transferOmzet += tx.total;

    for (const item of tx.pos_transaction_items ?? []) {
      rasaMap.set(item.rasa, (rasaMap.get(item.rasa) ?? 0) + item.qty);
      for (const top of item.topping ?? []) {
        toppingMap.set(top, (toppingMap.get(top) ?? 0) + item.qty);
      }
    }
  }

  const rekapRasa = Array.from(rasaMap.entries())
    .map(([rasa, qty]) => ({ rasa, qty }))
    .sort((a, b) => b.qty - a.qty || a.rasa.localeCompare(b.rasa));

  const rekapTopping = Array.from(toppingMap.entries())
    .map(([topping, qty]) => ({ topping, qty }))
    .sort((a, b) => b.qty - a.qty || a.topping.localeCompare(b.topping));

  return {
    completedCount,
    voidedCount,
    totalCups,
    totalOmzet,
    cashOmzet,
    qrisOmzet,
    transferOmzet,
    expectedCash: Math.max(0, session.opening_cash) + cashOmzet,
    rekapRasa,
    rekapTopping,
  };
}

const jamWibFormatter = new Intl.DateTimeFormat("en-GB", {
  timeZone: "Asia/Jakarta",
  hour: "2-digit",
  hour12: false,
});

/** Tanggal hari ini dalam kalender WIB (YYYY-MM-DD). */
export function tanggalHariIniWib(now: Date = new Date()): string {
  return now.toLocaleDateString("en-CA", { timeZone: "Asia/Jakarta" });
}

/** Geser tanggal kalender YYYY-MM-DD sebanyak deltaHari secara aman di UTC. */
export function geserTanggalYmd(ymd: string, deltaHari: number): string {
  const m = ymd.match(/^(\d{4})-(\d{2})-(\d{2})$/);
  if (!m) return tanggalHariIniWib();
  const dt = new Date(Date.UTC(Number(m[1]), Number(m[2]) - 1, Number(m[3]) + deltaHari));
  return dt.toISOString().slice(0, 10);
}

/** Rentang ISO 8601 awal sampai akhir hari WIB untuk query transaksi harian. */
export function rentangTanggalWib(ymd: string): { startIso: string; endIso: string } {
  const aman = /^\d{4}-\d{2}-\d{2}$/.test(ymd) ? ymd : tanggalHariIniWib();
  return {
    startIso: `${aman}T00:00:00+07:00`,
    endIso: `${geserTanggalYmd(aman, 1)}T00:00:00+07:00`,
  };
}

/** Format label rasa POS gabungan Pudding + Es Krim untuk disimpan ke kolom `rasa`. */
export function formatLabelRasaPos(
  puddingLabel: string,
  esKrimLabel?: string | null,
): string {
  const p = puddingLabel.trim();
  const e = esKrimLabel?.trim();
  if (!e) return p;
  return `Pudding: ${p} · Es Krim: ${e}`;
}

/** Parse label rasa POS menjadi bagian Pudding dan Es Krim (fallback aman untuk data lama). */
export function parseLabelRasaPos(rawRasa: string): {
  pudding: string;
  esKrim: string | null;
} {
  const clean = rawRasa.trim();
  const match = clean.match(/^Pudding:\s*(.+?)\s*·\s*Es Krim:\s*(.+)$/i);
  if (match) {
    return {
      pudding: match[1].trim(),
      esKrim: match[2].trim(),
    };
  }
  return {
    pudding: clean,
    esKrim: null,
  };
}

export interface RekapHarianPos {
  completedCount: number;
  voidedCount: number;
  totalCups: number;
  totalSubtotal: number;
  totalDiscount: number;
  totalOmzet: number;
  totalExtraToppingCount: number;
  totalExtraToppingFee: number;
  avgOrderValue: number;
  avgCupsPerOrder: number;
  tanpaToppingCups: number;
  rekapRasa: { rasa: string; qty: number; omzet: number; persenCup: number }[];
  rekapEsKrim: { rasa: string; qty: number; omzet: number; persenCup: number }[];
  rekapTopping: { topping: string; qty: number }[];
  rekapKombinasi: {
    key: string;
    rasa: string;
    toppingText: string;
    hasExtra: boolean;
    qty: number;
    omzet: number;
  }[];
  rekapPerJam: {
    jam: string;
    label: string;
    txCount: number;
    cups: number;
    omzet: number;
  }[];
}

/** Hitung rekap penjualan harian rinci dari daftar transaksi pada tanggal tertentu. */
export function hitungRekapHarianPos(transactions: PosTransactionWithItems[]): RekapHarianPos {
  let completedCount = 0;
  let voidedCount = 0;
  let totalCups = 0;
  let totalSubtotal = 0;
  let totalDiscount = 0;
  let totalOmzet = 0;
  let totalExtraToppingCount = 0;
  let totalExtraToppingFee = 0;
  let tanpaToppingCups = 0;
  let totalEsKrimCups = 0;

  const rasaMap = new Map<string, { qty: number; omzet: number }>();
  const esKrimMap = new Map<string, { qty: number; omzet: number }>();
  const toppingMap = new Map<string, number>();
  const kombiMap = new Map<
    string,
    { key: string; rasa: string; toppingText: string; hasExtra: boolean; qty: number; omzet: number }
  >();
  const jamMap = new Map<string, { txCount: number; cups: number; omzet: number }>();

  for (const tx of transactions) {
    if (tx.status === "voided") {
      voidedCount += 1;
      continue;
    }

    completedCount += 1;
    totalCups += tx.total_cups;
    totalSubtotal += tx.subtotal;
    totalDiscount += tx.discount;
    totalOmzet += tx.total;

    const jamStr = jamWibFormatter.format(new Date(tx.created_at)).padStart(2, "0");
    const jamEntry = jamMap.get(jamStr) ?? { txCount: 0, cups: 0, omzet: 0 };
    jamEntry.txCount += 1;
    jamEntry.cups += tx.total_cups;
    jamEntry.omzet += tx.total;
    jamMap.set(jamStr, jamEntry);

    for (const item of tx.pos_transaction_items ?? []) {
      totalExtraToppingCount += item.extra_topping_count * item.qty;
      totalExtraToppingFee += item.extra_topping_fee * item.qty;

      const parsedRasa = parseLabelRasaPos(item.rasa);

      const rasaEntry = rasaMap.get(parsedRasa.pudding) ?? { qty: 0, omzet: 0 };
      rasaEntry.qty += item.qty;
      rasaEntry.omzet += item.subtotal;
      rasaMap.set(parsedRasa.pudding, rasaEntry);

      if (parsedRasa.esKrim) {
        totalEsKrimCups += item.qty;
        const esEntry = esKrimMap.get(parsedRasa.esKrim) ?? { qty: 0, omzet: 0 };
        esEntry.qty += item.qty;
        esEntry.omzet += item.subtotal;
        esKrimMap.set(parsedRasa.esKrim, esEntry);
      }

      const tops = item.topping ?? [];
      if (tops.length === 0) {
        tanpaToppingCups += item.qty;
      } else {
        for (const top of tops) {
          toppingMap.set(top, (toppingMap.get(top) ?? 0) + item.qty);
        }
      }

      const sortedTops = [...tops].sort((a, b) => a.localeCompare(b));
      const toppingText = sortedTops.length > 0 ? sortedTops.join(", ") : "Tanpa topping";
      const key = `${item.rasa}__${toppingText}`;
      const existingKombi = kombiMap.get(key) ?? {
        key,
        rasa: item.rasa,
        toppingText,
        hasExtra: item.extra_topping_count > 0,
        qty: 0,
        omzet: 0,
      };
      existingKombi.qty += item.qty;
      existingKombi.omzet += item.subtotal;
      if (item.extra_topping_count > 0) existingKombi.hasExtra = true;
      kombiMap.set(key, existingKombi);
    }
  }

  const rekapRasa = Array.from(rasaMap.entries())
    .map(([rasa, info]) => ({
      rasa,
      qty: info.qty,
      omzet: info.omzet,
      persenCup: totalCups > 0 ? Math.round((info.qty / totalCups) * 1000) / 10 : 0,
    }))
    .sort((a, b) => b.qty - a.qty || b.omzet - a.omzet || a.rasa.localeCompare(b.rasa));

  const rekapEsKrim = Array.from(esKrimMap.entries())
    .map(([rasa, info]) => ({
      rasa,
      qty: info.qty,
      omzet: info.omzet,
      persenCup: totalEsKrimCups > 0 ? Math.round((info.qty / totalEsKrimCups) * 1000) / 10 : 0,
    }))
    .sort((a, b) => b.qty - a.qty || b.omzet - a.omzet || a.rasa.localeCompare(b.rasa));

  const rekapTopping = Array.from(toppingMap.entries())
    .map(([topping, qty]) => ({ topping, qty }))
    .sort((a, b) => b.qty - a.qty || a.topping.localeCompare(b.topping));

  const rekapKombinasi = Array.from(kombiMap.values()).sort(
    (a, b) => b.qty - a.qty || b.omzet - a.omzet || a.rasa.localeCompare(b.rasa),
  );

  const rekapPerJam = Array.from(jamMap.entries())
    .map(([jam, info]) => ({
      jam,
      label: `${jam}.00 WIB`,
      txCount: info.txCount,
      cups: info.cups,
      omzet: info.omzet,
    }))
    .sort((a, b) => a.jam.localeCompare(b.jam));

  const avgOrderValue = completedCount > 0 ? Math.round(totalOmzet / completedCount) : 0;
  const avgCupsPerOrder =
    completedCount > 0 ? Math.round((totalCups / completedCount) * 10) / 10 : 0;

  return {
    completedCount,
    voidedCount,
    totalCups,
    totalSubtotal,
    totalDiscount,
    totalOmzet,
    totalExtraToppingCount,
    totalExtraToppingFee,
    avgOrderValue,
    avgCupsPerOrder,
    tanpaToppingCups,
    rekapRasa,
    rekapEsKrim,
    rekapTopping,
    rekapKombinasi,
    rekapPerJam,
  };
}

/** Format ringkasan laporan penjualan harian POS untuk dibagikan ke WhatsApp tim. */
export function formatLaporanHarianWaPos(
  tanggalYmd: string,
  rekap: RekapHarianPos,
  storeName = "P'crème",
): string {
  const lines: string[] = [
    `*Laporan Penjualan Harian ${storeName} (POS)* 📊`,
    `Tanggal: *${tanggalPanjang(tanggalYmd)}*`,
    "",
    `• Omzet QRIS Bersih: *${rupiah(rekap.totalOmzet)}*`,
    `• Total Cup Terjual: *${rekap.totalCups} cup*`,
    `• Total Transaksi: *${rekap.completedCount} struk*${rekap.voidedCount > 0 ? ` (${rekap.voidedCount} void)` : ""}`,
  ];

  if (rekap.totalExtraToppingCount > 0) {
    lines.push(
      `• Extra Topping (>2): ${rekap.totalExtraToppingCount} porsi (+${rupiah(rekap.totalExtraToppingFee)})`,
    );
  }
  if (rekap.totalDiscount > 0) {
    lines.push(`• Total Diskon: -${rupiah(rekap.totalDiscount)}`);
  }

  if (rekap.rekapRasa.length > 0) {
    lines.push("", "*Rincian Rasa Pudding Terjual:*");
    for (const r of rekap.rekapRasa) {
      lines.push(`- ${r.rasa}: ${r.qty} cup (${r.persenCup}%) · ${rupiah(r.omzet)}`);
    }
  }

  if (rekap.rekapEsKrim.length > 0) {
    lines.push("", "*Rincian Rasa Es Krim Terjual:*");
    for (const e of rekap.rekapEsKrim) {
      lines.push(`- ${e.rasa}: ${e.qty} cup (${e.persenCup}%)`);
    }
  }

  if (rekap.rekapTopping.length > 0 || rekap.tanpaToppingCups > 0) {
    lines.push("", "*Pemakaian Topping:*");
    for (const t of rekap.rekapTopping) {
      lines.push(`- ${t.topping}: ${t.qty} porsi`);
    }
    if (rekap.tanpaToppingCups > 0) {
      lines.push(`- Tanpa topping: ${rekap.tanpaToppingCups} cup`);
    }
  }

  if (rekap.rekapPerJam.length > 0) {
    const jamPuncak = [...rekap.rekapPerJam].sort((a, b) => b.cups - a.cups || b.omzet - a.omzet)[0];
    lines.push(
      "",
      `⏰ Jam paling ramai: *${jamPuncak.label}* (${jamPuncak.cups} cup · ${rupiah(jamPuncak.omzet)})`,
    );
  }

  return lines.join("\n");
}

/** Format struk digital POS untuk dikirim via WhatsApp. */
export function formatStrukWaPos(
  tx: PosTransactionWithItems,
  storeName = "P'crème",
): string {
  const lines: string[] = [
    `*Struk Pembelian ${storeName}* 🍮`,
    `No. Struk: *${tx.receipt_no}*`,
    `Waktu: ${tanggalJam(tx.created_at)}`,
  ];

  if (tx.customer_name?.trim()) {
    lines.push(`Pelanggan: ${tx.customer_name.trim()}`);
  }

  lines.push("", "*Rincian Pesanan:*");

  for (const item of tx.pos_transaction_items ?? []) {
    const topTeks =
      item.topping.length > 0 ? item.topping.join(", ") : "Tanpa topping";
    const extraTeks =
      item.extra_topping_count > 0
        ? ` (+${item.extra_topping_count} extra topping)`
        : "";
    lines.push(
      `• ${item.qty}x ${item.rasa} (${topTeks})${extraTeks} — ${rupiah(item.subtotal)}`,
    );
  }

  lines.push("");
  if (tx.discount > 0) {
    lines.push(`Subtotal: ${rupiah(tx.subtotal)}`);
    lines.push(`Diskon: -${rupiah(tx.discount)}`);
  }
  lines.push(`*Total: ${rupiah(tx.total)}*`);
  lines.push(`Metode Bayar: ${POS_PAYMENT_LABEL[tx.payment_method]}`);

  if (tx.payment_method === "cash") {
    lines.push(`Dibayar: ${rupiah(tx.amount_paid)}`);
    lines.push(`Kembalian: ${rupiah(tx.change_amount)}`);
  }

  if (tx.status === "voided") {
    lines.push("", `⚠️ *STATUS: DIBATALKAN (VOID)* — ${tx.void_reason ?? "-"}`);
  } else {
    lines.push("", `Terima kasih sudah jajan di ${storeName}! 💗`);
  }

  return lines.join("\n");
}

function selCsv(nilai: string | number): string {
  let s = String(nilai);
  if (/^[=+\-@\t\r]/.test(s)) s = `'${s}`;
  return /[",\r\n]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
}

const POS_CSV_KOLOM = [
  "No Struk",
  "Waktu",
  "Kasir",
  "Pelanggan",
  "Status",
  "Rincian Item",
  "Jumlah Cup",
  "Subtotal",
  "Diskon",
  "Total",
  "Metode Pembayaran",
  "Dibayar",
  "Kembalian",
  "Alasan Void",
  "Catatan",
];

/** Buat string CSV transaksi POS dengan BOM UTF-8 dan proteksi anti formula injection. */
export function buatCsvTransaksiPos(transactions: PosTransactionWithItems[]): string {
  const baris = transactions.map((tx) => {
    const rincian = (tx.pos_transaction_items ?? [])
      .map((item) => {
        const top =
          item.topping.length > 0 ? ` (${item.topping.join(", ")})` : " (Tanpa topping)";
        const extra =
          item.extra_topping_count > 0 ? ` [+${item.extra_topping_count} extra]` : "";
        return `${item.qty}x ${item.rasa}${top}${extra}`;
      })
      .join("; ");

    return [
      selCsv(tx.receipt_no),
      selCsv(tanggalJam(tx.created_at)),
      selCsv(tx.cashier_email),
      selCsv(tx.customer_name ?? "-"),
      selCsv(tx.status === "voided" ? "VOID" : "Selesai"),
      selCsv(rincian),
      tx.total_cups,
      tx.subtotal,
      tx.discount,
      tx.total,
      selCsv(POS_PAYMENT_LABEL[tx.payment_method]),
      tx.amount_paid,
      tx.change_amount,
      selCsv(tx.void_reason ?? "-"),
      selCsv(tx.notes ?? "-"),
    ].join(",");
  });

  return `\uFEFF${[POS_CSV_KOLOM.join(","), ...baris].join("\r\n")}\r\n`;
}

/** Deteksi error PostgREST / PostgreSQL ketika tabel migrasi POS belum dijalankan di Supabase. */
export function isPosSchemaMissingError(
  err: { code?: string | null; message?: string | null } | null | undefined,
): boolean {
  if (!err) return false;
  if (err.code === "42P01" || err.code === "PGRST205" || err.code === "42883") {
    return true;
  }
  const msg = (err.message ?? "").toLowerCase();
  return (
    msg.includes("does not exist") ||
    msg.includes("could not find the table") ||
    msg.includes("could not find the function")
  );
}
