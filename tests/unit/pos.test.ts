import { describe, test } from "node:test";
import assert from "node:assert/strict";
import {
  DEFAULT_POS_SETTINGS,
  buatCsvTransaksiPos,
  formatLabelRasaPos,
  formatLaporanHarianWaPos,
  formatStrukWaPos,
  geserTanggalYmd,
  hitungHargaItemPos,
  hitungKembalianPos,
  hitungRekapHarianPos,
  hitungRekapShiftPos,
  hitungRingkasanKeranjangPos,
  isPosSchemaMissingError,
  nominalCepatTunai,
  parseLabelRasaPos,
  rentangTanggalWib,
} from "@/lib/pos";
import {
  posCloseSessionSchema,
  posOpenSessionSchema,
  posSettingsSchema,
  posVoidSchema,
} from "@/lib/schemas";
import type { PosTransactionWithItems } from "@/lib/types";

describe("POS Cashier Business Logic", () => {
  test("hitungHargaItemPos() calculates base price and extra topping fees accurately", () => {
    const base = {
      basePrice: 15000,
      freeToppingLimit: 2,
      extraToppingPrice: 2000,
    };

    // 0, 1, 2 toppings -> no extra fee
    assert.deepEqual(hitungHargaItemPos({ ...base, toppingCount: 0, qty: 1 }), {
      extraToppingCount: 0,
      extraToppingFee: 0,
      unitPrice: 15000,
      subtotal: 15000,
    });
    assert.deepEqual(hitungHargaItemPos({ ...base, toppingCount: 2, qty: 2 }), {
      extraToppingCount: 0,
      extraToppingFee: 0,
      unitPrice: 15000,
      subtotal: 30000,
    });

    // 3 toppings -> +1 extra (+2000)
    assert.deepEqual(hitungHargaItemPos({ ...base, toppingCount: 3, qty: 1 }), {
      extraToppingCount: 1,
      extraToppingFee: 2000,
      unitPrice: 17000,
      subtotal: 17000,
    });

    // 4 toppings x 2 qty -> +2 extra (+4000/cup = 19000/cup, subtotal 38000)
    assert.deepEqual(hitungHargaItemPos({ ...base, toppingCount: 4, qty: 2 }), {
      extraToppingCount: 2,
      extraToppingFee: 4000,
      unitPrice: 19000,
      subtotal: 38000,
    });

    // Custom configuration
    assert.deepEqual(
      hitungHargaItemPos({
        toppingCount: 3,
        qty: 1,
        basePrice: 18000,
        freeToppingLimit: 1,
        extraToppingPrice: 3000,
      }),
      {
        extraToppingCount: 2,
        extraToppingFee: 6000,
        unitPrice: 24000,
        subtotal: 24000,
      },
    );
  });

  test("hitungRingkasanKeranjangPos() sums multiple items and clamps discount to subtotal", () => {
    const items = [
      { topping: ["Oreo"], qty: 2 }, // 2 * 15000 = 30000
      { topping: ["Oreo", "Nyam-nyam", "Sprinkle"], qty: 1 }, // 1 * 17000 = 17000
    ];

    const normal = hitungRingkasanKeranjangPos(items, 5000, DEFAULT_POS_SETTINGS);
    assert.deepEqual(normal, {
      totalCups: 3,
      subtotal: 47000,
      discountApplied: 5000,
      total: 42000,
    });

    const overDiscount = hitungRingkasanKeranjangPos(items, 100000, DEFAULT_POS_SETTINGS);
    assert.deepEqual(overDiscount, {
      totalCups: 3,
      subtotal: 47000,
      discountApplied: 47000,
      total: 0,
    });
  });

  test("hitungKembalianPos() validates cash payment and ignores cash amount for QRIS/Transfer", () => {
    assert.deepEqual(hitungKembalianPos(30000, 30000, "cash"), {
      valid: true,
      change: 0,
      kurang: 0,
    });
    assert.deepEqual(hitungKembalianPos(32000, 50000, "cash"), {
      valid: true,
      change: 18000,
      kurang: 0,
    });
    assert.deepEqual(hitungKembalianPos(32000, 20000, "cash"), {
      valid: false,
      change: 0,
      kurang: 12000,
    });
    assert.deepEqual(hitungKembalianPos(32000, 0, "qris"), {
      valid: true,
      change: 0,
      kurang: 0,
    });
    assert.deepEqual(hitungKembalianPos(32000, 0, "transfer"), {
      valid: true,
      change: 0,
      kurang: 0,
    });
  });

  test("nominalCepatTunai() always starts with exact total followed by sorted larger denominations", () => {
    const list1 = nominalCepatTunai(17000);
    assert.equal(list1[0], 17000);
    assert.ok(list1.includes(20000));
    assert.ok(list1.includes(50000));
    assert.equal(new Set(list1).size, list1.length);

    const list2 = nominalCepatTunai(50000);
    assert.equal(list2[0], 50000);
    assert.ok(list2.every((val, idx) => idx === 0 || val > list2[idx - 1]));
  });

  test("hitungRekapShiftPos() excludes voided transactions and aggregates flavor & topping counts", () => {
    const txs: PosTransactionWithItems[] = [
      {
        id: "tx-1",
        receipt_no: "POS-20261202-0001",
        session_id: "sess-1",
        cashier_email: "admin@pcreme.id",
        customer_name: "Rani",
        payment_method: "cash",
        subtotal: 32000,
        discount: 0,
        total: 32000,
        amount_paid: 50000,
        change_amount: 18000,
        total_cups: 2,
        status: "completed",
        void_reason: null,
        voided_at: null,
        voided_by: null,
        notes: null,
        created_at: "2026-12-02T05:00:00Z",
        pos_transaction_items: [
          {
            id: "i-1",
            transaction_id: "tx-1",
            rasa: "Vanilla",
            is_mix: false,
            rasa_mix: [],
            topping: ["Oreo"],
            extra_topping_count: 0,
            extra_topping_fee: 0,
            base_price: 15000,
            unit_price: 15000,
            qty: 1,
            subtotal: 15000,
          },
          {
            id: "i-2",
            transaction_id: "tx-1",
            rasa: "Mix (Vanilla + Stroberi)",
            is_mix: true,
            rasa_mix: ["Vanilla", "Stroberi"],
            topping: ["Oreo", "Nyam-nyam", "Sprinkle"],
            extra_topping_count: 1,
            extra_topping_fee: 2000,
            base_price: 15000,
            unit_price: 17000,
            qty: 1,
            subtotal: 17000,
          },
        ],
      },
      {
        id: "tx-2",
        receipt_no: "POS-20261202-0002",
        session_id: "sess-1",
        cashier_email: "admin@pcreme.id",
        customer_name: "Budi",
        payment_method: "qris",
        subtotal: 15000,
        discount: 0,
        total: 15000,
        amount_paid: 15000,
        change_amount: 0,
        total_cups: 1,
        status: "completed",
        void_reason: null,
        voided_at: null,
        voided_by: null,
        notes: null,
        created_at: "2026-12-02T05:10:00Z",
        pos_transaction_items: [
          {
            id: "i-3",
            transaction_id: "tx-2",
            rasa: "Cokelat",
            is_mix: false,
            rasa_mix: [],
            topping: ["Choco Crunch"],
            extra_topping_count: 0,
            extra_topping_fee: 0,
            base_price: 15000,
            unit_price: 15000,
            qty: 1,
            subtotal: 15000,
          },
        ],
      },
      {
        id: "tx-3",
        receipt_no: "POS-20261202-0003",
        session_id: "sess-1",
        cashier_email: "admin@pcreme.id",
        customer_name: "Salah Input",
        payment_method: "cash",
        subtotal: 15000,
        discount: 0,
        total: 15000,
        amount_paid: 15000,
        change_amount: 0,
        total_cups: 1,
        status: "voided",
        void_reason: "Salah rasa",
        voided_at: "2026-12-02T05:15:00Z",
        voided_by: "admin@pcreme.id",
        notes: null,
        created_at: "2026-12-02T05:14:00Z",
        pos_transaction_items: [
          {
            id: "i-4",
            transaction_id: "tx-3",
            rasa: "Vanilla",
            is_mix: false,
            rasa_mix: [],
            topping: [],
            extra_topping_count: 0,
            extra_topping_fee: 0,
            base_price: 15000,
            unit_price: 15000,
            qty: 1,
            subtotal: 15000,
          },
        ],
      },
    ];

    const rekap = hitungRekapShiftPos({ opening_cash: 100000 }, txs);
    assert.equal(rekap.completedCount, 2);
    assert.equal(rekap.voidedCount, 1);
    assert.equal(rekap.totalCups, 3);
    assert.equal(rekap.totalOmzet, 47000);
    assert.equal(rekap.cashOmzet, 32000);
    assert.equal(rekap.qrisOmzet, 15000);
    assert.equal(rekap.transferOmzet, 0);
    assert.equal(rekap.expectedCash, 132000);

    const oreoCount = rekap.rekapTopping.find((t) => t.topping === "Oreo")?.qty;
    assert.equal(oreoCount, 2);
  });

  test("formatStrukWaPos() and buatCsvTransaksiPos() protect formulas and format receipts cleanly", () => {
    const tx: PosTransactionWithItems = {
      id: "tx-1",
      receipt_no: "POS-20261202-0001",
      session_id: "sess-1",
      cashier_email: "admin@pcreme.id",
      customer_name: "=SUM(A1:A2)",
      payment_method: "cash",
      subtotal: 17000,
      discount: 2000,
      total: 15000,
      amount_paid: 20000,
      change_amount: 5000,
      total_cups: 1,
      status: "completed",
      void_reason: null,
      voided_at: null,
      voided_by: null,
      notes: null,
      created_at: "2026-12-02T06:00:00Z",
      pos_transaction_items: [
        {
          id: "i-1",
          transaction_id: "tx-1",
          rasa: "Vanilla",
          is_mix: false,
          rasa_mix: [],
          topping: ["Oreo", "Nyam-nyam", "Sprinkle"],
          extra_topping_count: 1,
          extra_topping_fee: 2000,
          base_price: 15000,
          unit_price: 17000,
          qty: 1,
          subtotal: 17000,
        },
      ],
    };

    const waText = formatStrukWaPos(tx, "P'crème");
    assert.match(waText, /POS-20261202-0001/);
    assert.match(waText, /\+1 extra topping/);
    assert.match(waText, /Kembalian: Rp5\.000/);

    const csv = buatCsvTransaksiPos([tx]);
    assert.ok(csv.startsWith("\uFEFF"));
    assert.ok(csv.includes("'=SUM(A1:A2)"));
  });

  test("isPosSchemaMissingError() detects missing tables/RPC errors accurately", () => {
    assert.equal(isPosSchemaMissingError({ code: "42P01", message: "relation does not exist" }), true);
    assert.equal(isPosSchemaMissingError({ code: "PGRST205", message: "Could not find the table" }), true);
    assert.equal(isPosSchemaMissingError({ code: "23505", message: "duplicate key" }), false);
    assert.equal(isPosSchemaMissingError(null), false);
  });

  test("POS Zod schemas enforce valid input boundaries", () => {
    assert.equal(
      posSettingsSchema.safeParse({
        base_price: 15000,
        free_topping_limit: 2,
        extra_topping_price: 2000,
        store_name: "P'crème",
      }).success,
      true,
    );
    assert.equal(
      posSettingsSchema.safeParse({
        base_price: 500, // too low (< 1000)
        free_topping_limit: 2,
        extra_topping_price: 2000,
        store_name: "P'crème",
      }).success,
      false,
    );
    assert.equal(
      posOpenSessionSchema.safeParse({ location_note: "Market Day" }).success,
      true,
    );
    assert.equal(
      posCloseSessionSchema.safeParse({ actual_qris: null, close_notes: "Cocok" }).success,
      true,
    );
    assert.equal(
      posCloseSessionSchema.safeParse({ actual_qris: -100, close_notes: "" }).success,
      false,
    );
    assert.equal(posVoidSchema.safeParse({ reason: "ok" }).success, false);
    assert.equal(posVoidSchema.safeParse({ reason: "Salah input topping" }).success, true);
  });

  test("hitungRekapHarianPos() and formatLaporanHarianWaPos() aggregate detailed daily breakdown", () => {
    const txs: PosTransactionWithItems[] = [
      {
        id: "d-1",
        receipt_no: "POS-20261202-0001",
        session_id: "sess-1",
        cashier_email: "admin@pcreme.id",
        customer_name: "Rani",
        payment_method: "qris",
        subtotal: 34000,
        discount: 2000,
        total: 32000,
        amount_paid: 32000,
        change_amount: 0,
        total_cups: 2,
        status: "completed",
        void_reason: null,
        voided_at: null,
        voided_by: null,
        notes: null,
        created_at: "2026-12-02T03:15:00Z", // 10:15 WIB
        pos_transaction_items: [
          {
            id: "di-1",
            transaction_id: "d-1",
            rasa: "Vanilla",
            is_mix: false,
            rasa_mix: [],
            topping: ["Oreo", "Nyam-nyam", "Sprinkle"],
            extra_topping_count: 1,
            extra_topping_fee: 2000,
            base_price: 15000,
            unit_price: 17000,
            qty: 2,
            subtotal: 34000,
          },
        ],
      },
      {
        id: "d-2",
        receipt_no: "POS-20261202-0002",
        session_id: "sess-1",
        cashier_email: "admin@pcreme.id",
        customer_name: null,
        payment_method: "qris",
        subtotal: 15000,
        discount: 0,
        total: 15000,
        amount_paid: 15000,
        change_amount: 0,
        total_cups: 1,
        status: "completed",
        void_reason: null,
        voided_at: null,
        voided_by: null,
        notes: null,
        created_at: "2026-12-02T04:05:00Z", // 11:05 WIB
        pos_transaction_items: [
          {
            id: "di-2",
            transaction_id: "d-2",
            rasa: "Mix (Vanilla + Stroberi + Cokelat)",
            is_mix: true,
            rasa_mix: ["Vanilla", "Stroberi", "Cokelat"],
            topping: [],
            extra_topping_count: 0,
            extra_topping_fee: 0,
            base_price: 15000,
            unit_price: 15000,
            qty: 1,
            subtotal: 15000,
          },
        ],
      },
      {
        id: "d-3",
        receipt_no: "POS-20261202-0003",
        session_id: "sess-1",
        cashier_email: "admin@pcreme.id",
        customer_name: "Batal",
        payment_method: "qris",
        subtotal: 15000,
        discount: 0,
        total: 15000,
        amount_paid: 15000,
        change_amount: 0,
        total_cups: 1,
        status: "voided",
        void_reason: "Salah pencet",
        voided_at: "2026-12-02T04:10:00Z",
        voided_by: "admin@pcreme.id",
        notes: null,
        created_at: "2026-12-02T04:08:00Z",
        pos_transaction_items: [
          {
            id: "di-3",
            transaction_id: "d-3",
            rasa: "Cokelat",
            is_mix: false,
            rasa_mix: [],
            topping: ["Oreo"],
            extra_topping_count: 0,
            extra_topping_fee: 0,
            base_price: 15000,
            unit_price: 15000,
            qty: 1,
            subtotal: 15000,
          },
        ],
      },
    ];

    const rekap = hitungRekapHarianPos(txs);
    assert.equal(rekap.completedCount, 2);
    assert.equal(rekap.voidedCount, 1);
    assert.equal(rekap.totalCups, 3);
    assert.equal(rekap.totalSubtotal, 49000);
    assert.equal(rekap.totalDiscount, 2000);
    assert.equal(rekap.totalOmzet, 47000);
    assert.equal(rekap.totalExtraToppingCount, 2); // 1 extra * 2 qty
    assert.equal(rekap.totalExtraToppingFee, 4000);
    assert.equal(rekap.tanpaToppingCups, 1);
    assert.equal(rekap.avgOrderValue, 23500);
    assert.equal(rekap.avgCupsPerOrder, 1.5);

    assert.equal(rekap.rekapRasa[0].rasa, "Vanilla");
    assert.equal(rekap.rekapRasa[0].qty, 2);
    assert.equal(rekap.rekapRasa[1].rasa, "Mix (Vanilla + Stroberi + Cokelat)");
    assert.equal(rekap.rekapKombinasi.length, 2);
    assert.equal(rekap.rekapPerJam.map((j) => j.jam).join(","), "10,11");

    const laporanWa = formatLaporanHarianWaPos("2026-12-02", rekap, "P'crème");
    assert.match(laporanWa, /Omzet QRIS Bersih: \*Rp47\.000\*/);
    assert.match(laporanWa, /Total Cup Terjual: \*3 cup\*/);
    assert.match(laporanWa, /Vanilla: 2 cup/);
    assert.match(laporanWa, /Jam paling ramai: \*10\.00 WIB\*/);
  });

  test("geserTanggalYmd() and rentangTanggalWib() shift dates accurately across months", () => {
    assert.equal(geserTanggalYmd("2026-12-01", -1), "2026-11-30");
    assert.equal(geserTanggalYmd("2026-12-31", 1), "2027-01-01");
    assert.deepEqual(rentangTanggalWib("2026-12-02"), {
      startIso: "2026-12-02T00:00:00+07:00",
      endIso: "2026-12-03T00:00:00+07:00",
    });
  });

  test("formatLabelRasaPos() and parseLabelRasaPos() handle pudding + ice cream and legacy formats", () => {
    const label = formatLabelRasaPos("Vanilla", "Mix (Stroberi + Cokelat)");
    assert.equal(label, "Pudding: Vanilla · Es Krim: Mix (Stroberi + Cokelat)");
    assert.deepEqual(parseLabelRasaPos(label), {
      pudding: "Vanilla",
      esKrim: "Mix (Stroberi + Cokelat)",
    });

    assert.deepEqual(parseLabelRasaPos("Mix (Vanilla + Stroberi)"), {
      pudding: "Mix (Vanilla + Stroberi)",
      esKrim: null,
    });
  });

  test("hitungRekapHarianPos() aggregates pudding and ice cream separately when structured", () => {
    const txs: PosTransactionWithItems[] = [
      {
        id: "pi-1",
        receipt_no: "POS-20261203-0001",
        session_id: "sess-1",
        cashier_email: "admin@pcreme.id",
        customer_name: "Nadia",
        payment_method: "qris",
        subtotal: 30000,
        discount: 0,
        total: 30000,
        amount_paid: 30000,
        change_amount: 0,
        total_cups: 2,
        status: "completed",
        void_reason: null,
        voided_at: null,
        voided_by: null,
        notes: null,
        created_at: "2026-12-03T04:00:00Z",
        pos_transaction_items: [
          {
            id: "pii-1",
            transaction_id: "pi-1",
            rasa: formatLabelRasaPos("Vanilla", "Stroberi"),
            is_mix: false,
            rasa_mix: ["Vanilla", "Stroberi"],
            topping: ["Oreo"],
            extra_topping_count: 0,
            extra_topping_fee: 0,
            base_price: 15000,
            unit_price: 15000,
            qty: 1,
            subtotal: 15000,
          },
          {
            id: "pii-2",
            transaction_id: "pi-1",
            rasa: formatLabelRasaPos("Vanilla", "Mix (Vanilla + Cokelat)"),
            is_mix: true,
            rasa_mix: ["Vanilla", "Vanilla", "Cokelat"],
            topping: ["Sprinkle"],
            extra_topping_count: 0,
            extra_topping_fee: 0,
            base_price: 15000,
            unit_price: 15000,
            qty: 1,
            subtotal: 15000,
          },
        ],
      },
    ];

    const rekap = hitungRekapHarianPos(txs);
    assert.equal(rekap.rekapRasa.length, 1);
    assert.equal(rekap.rekapRasa[0].rasa, "Vanilla");
    assert.equal(rekap.rekapRasa[0].qty, 2);

    assert.equal(rekap.rekapEsKrim.length, 2);
    assert.equal(rekap.rekapEsKrim[0].qty, 1);

    const wa = formatLaporanHarianWaPos("2026-12-03", rekap, "P'crème");
    assert.match(wa, /\*Rincian Rasa Pudding Terjual:\*/);
    assert.match(wa, /\*Rincian Rasa Es Krim Terjual:\*/);
  });
});
