"use client";

import {
  BarChart3,
  LockKeyhole,
  Settings2,
  ShoppingCart,
  Store,
} from "lucide-react";
import { useCallback, useEffect, useMemo, useState } from "react";
import { toast } from "sonner";
import { PosCartPanel } from "@/components/admin/pos/PosCartPanel";
import { PosCupBuilder } from "@/components/admin/pos/PosCupBuilder";
import { PosHistoryPanel } from "@/components/admin/pos/PosHistoryPanel";
import { PosReceiptDialog } from "@/components/admin/pos/PosReceiptDialog";
import {
  CloseShiftDialog,
  OpenShiftCard,
  PosSettingsPanel,
  QrisDisplayDialog,
} from "@/components/admin/pos/PosShiftDialogs";
import { Button } from "@/components/ui/button";
import {
  Sheet,
  SheetContent,
  SheetDescription,
  SheetHeader,
  SheetTitle,
} from "@/components/ui/sheet";
import { rupiah, tanggalJam } from "@/lib/format";
import {
  hitungRekapShiftPos,
  hitungRingkasanKeranjangPos,
  rentangTanggalWib,
  tanggalHariIniWib,
} from "@/lib/pos";
import { createClient } from "@/lib/supabase/client";
import type {
  PosCartItem,
  PosCreateItemPayload,
  PosSession,
  PosSettings,
  PosTransactionWithItems,
} from "@/lib/types";
import { cn } from "@/lib/utils";

interface PosTerminalProps {
  initialSettings: PosSettings;
  initialActiveSession: PosSession | null;
  initialClosedSessions: PosSession[];
  initialSessionTransactions: PosTransactionWithItems[];
  initialDailyTransactions: PosTransactionWithItems[];
  initialTodayYmd: string;
  rasaOptions: string[];
  toppingOptions: string[];
  adminEmail: string;
}

type PosTab = "kasir" | "rekap" | "pengaturan";

export function PosTerminal({
  initialSettings,
  initialActiveSession,
  initialClosedSessions,
  initialSessionTransactions,
  initialDailyTransactions,
  initialTodayYmd,
  rasaOptions,
  toppingOptions,
  adminEmail,
}: PosTerminalProps) {
  const supabase = useMemo(() => createClient(), []);

  const [tab, setTab] = useState<PosTab>("kasir");
  const [settings, setSettings] = useState<PosSettings>(initialSettings);
  const [activeSession, setActiveSession] = useState<PosSession | null>(initialActiveSession);
  const [closedSessions, setClosedSessions] = useState<PosSession[]>(initialClosedSessions);
  const [sessionTransactions, setSessionTransactions] = useState<PosTransactionWithItems[]>(
    initialSessionTransactions,
  );
  const [selectedDate, setSelectedDate] = useState<string>(initialTodayYmd);
  const [loadingDate, setLoadingDate] = useState(false);
  const [dailyTransactions, setDailyTransactions] = useState<PosTransactionWithItems[]>(
    initialDailyTransactions,
  );

  // State Keranjang & Checkout (QRIS Only)
  const [cart, setCart] = useState<PosCartItem[]>([]);
  const [customerName, setCustomerName] = useState("");
  const [discountText, setDiscountText] = useState("");
  const [notes, setNotes] = useState("");
  const [submitting, setSubmitting] = useState(false);

  // Dialog & Sheet State
  const [mobileCartOpen, setMobileCartOpen] = useState(false);
  const [qrisOpen, setQrisOpen] = useState(false);
  const [closeShiftOpen, setCloseShiftOpen] = useState(false);
  const [receiptTx, setReceiptTx] = useState<PosTransactionWithItems | null>(null);

  const reloadSessionTransactions = useCallback(
    async (sessionId: string) => {
      const { data, error } = await supabase
        .from("pos_transactions")
        .select("*, pos_transaction_items(*)")
        .eq("session_id", sessionId)
        .order("created_at", { ascending: false })
        .returns<PosTransactionWithItems[]>();

      if (!error && data) {
        setSessionTransactions(data);
      }
    },
    [supabase],
  );

  const loadDailyTransactions = useCallback(
    async (ymd: string, showLoader = false) => {
      if (showLoader) setLoadingDate(true);
      const { startIso, endIso } = rentangTanggalWib(ymd);
      const { data, error } = await supabase
        .from("pos_transactions")
        .select("*, pos_transaction_items(*)")
        .gte("created_at", startIso)
        .lt("created_at", endIso)
        .order("created_at", { ascending: false })
        .returns<PosTransactionWithItems[]>();

      if (showLoader) setLoadingDate(false);
      if (error) {
        if (showLoader) toast.error(`Gagal memuat rekap: ${error.message}`);
        return;
      }
      setDailyTransactions(data ?? []);
    },
    [supabase],
  );

  // Realtime listener untuk sinkronisasi antar perangkat bila ada 2 tablet/HP login
  useEffect(() => {
    const channel = supabase
      .channel("pos-tx-sync")
      .on(
        "postgres_changes",
        {
          event: "*",
          schema: "public",
          table: "pos_transactions",
        },
        () => {
          if (activeSession?.id) {
            void reloadSessionTransactions(activeSession.id);
          }
          void loadDailyTransactions(selectedDate, false);
        },
      )
      .subscribe();

    return () => {
      void supabase.removeChannel(channel);
    };
  }, [supabase, activeSession?.id, selectedDate, reloadSessionTransactions, loadDailyTransactions]);

  const rekapShift = useMemo(
    () =>
      hitungRekapShiftPos(
        activeSession ?? { opening_cash: 0 },
        sessionTransactions,
      ),
    [activeSession, sessionTransactions],
  );

  const cartSummary = useMemo(
    () =>
      hitungRingkasanKeranjangPos(
        cart,
        Number(discountText.replace(/\D/g, "")) || 0,
        settings,
      ),
    [cart, discountText, settings],
  );

  function addToCart(newItem: Omit<PosCartItem, "id">) {
    setCart((prev) => {
      const topSorted = [...newItem.topping].sort().join("|");
      const existingIdx = prev.findIndex(
        (it) =>
          it.rasa === newItem.rasa &&
          it.isMix === newItem.isMix &&
          [...it.topping].sort().join("|") === topSorted,
      );

      if (existingIdx >= 0) {
        return prev.map((it, idx) =>
          idx === existingIdx ? { ...it, qty: it.qty + newItem.qty } : it,
        );
      }

      return [
        ...prev,
        {
          ...newItem,
          id: crypto.randomUUID(),
        },
      ];
    });
    toast.success(`${newItem.qty}x ${newItem.rasa} ditambahkan ke keranjang.`);
  }

  function updateCartQty(id: string, delta: number) {
    setCart((prev) =>
      prev
        .map((it) => (it.id === id ? { ...it, qty: it.qty + delta } : it))
        .filter((it) => it.qty > 0),
    );
  }

  function removeCartItem(id: string) {
    setCart((prev) => prev.filter((it) => it.id !== id));
  }

  function resetCheckoutForm() {
    setCart([]);
    setCustomerName("");
    setDiscountText("");
    setNotes("");
    setMobileCartOpen(false);
  }

  async function handleOpenShift(locationNote: string): Promise<boolean> {
    const { data, error } = await supabase
      .from("pos_sessions")
      .insert({
        opened_by: adminEmail || "admin",
        opening_cash: 0,
        location_note: locationNote.trim() || null,
        status: "open",
      })
      .select("*")
      .single<PosSession>();

    if (error) {
      toast.error(error.message);
      return false;
    }

    setActiveSession(data);
    setSessionTransactions([]);
    toast.success("Sesi jualan berhasil dibuka! Selamat berjualan.");
    return true;
  }

  async function handleCheckoutSubmit() {
    if (!activeSession || cart.length === 0 || submitting) return;

    setSubmitting(true);
    try {
      const payloadItems: PosCreateItemPayload[] = cart.map((item) => ({
        rasa: item.rasa,
        is_mix: item.isMix,
        rasa_mix: item.rasaMix,
        topping: item.topping,
        qty: item.qty,
      }));

      const discountNum = Number(discountText.replace(/\D/g, "")) || 0;

      const { data, error } = await supabase.rpc("pos_create_transaction", {
        p_session_id: activeSession.id,
        p_customer_name: customerName.trim() || null,
        p_payment_method: "qris",
        p_discount: discountNum,
        p_amount_paid: cartSummary.total,
        p_notes: notes.trim() || null,
        p_items: payloadItems,
      });

      if (error) {
        toast.error(error.message);
        return;
      }

      const createdTx = data as PosTransactionWithItems;
      setSessionTransactions((prev) => [createdTx, ...prev]);

      const todayWib = tanggalHariIniWib();
      if (selectedDate === todayWib) {
        setDailyTransactions((prev) => [createdTx, ...prev]);
      }

      resetCheckoutForm();
      setReceiptTx(createdTx);
      toast.success(`Transaksi ${createdTx.receipt_no} (QRIS) tersimpan!`);
    } finally {
      setSubmitting(false);
    }
  }

  async function handleVoidTransaction(txId: string, reason: string): Promise<boolean> {
    const { error } = await supabase.rpc("pos_void_transaction", {
      p_transaction_id: txId,
      p_reason: reason,
    });

    if (error) {
      toast.error(error.message);
      return false;
    }

    if (activeSession) {
      await reloadSessionTransactions(activeSession.id);
    }
    await loadDailyTransactions(selectedDate, false);
    toast.success("Transaksi berhasil di-void.");
    return true;
  }

  async function handleCloseShift(actualQris: number | null, closeNotes: string): Promise<boolean> {
    if (!activeSession) return false;
    const { data, error } = await supabase.rpc("pos_close_session", {
      p_session_id: activeSession.id,
      p_actual_cash: actualQris,
      p_notes: closeNotes.trim() || null,
    });

    if (error) {
      toast.error(error.message);
      return false;
    }

    const closed = data as PosSession;
    setClosedSessions((prev) => [closed, ...prev]);
    setActiveSession(null);
    setSessionTransactions([]);
    resetCheckoutForm();

    const todayWib = tanggalHariIniWib();
    setSelectedDate(todayWib);
    await loadDailyTransactions(todayWib, true);

    toast.success("Sesi jualan ditutup. Menampilkan rekap penjualan hari ini.");
    setTab("rekap");
    return true;
  }

  async function handleDateChange(ymd: string) {
    setSelectedDate(ymd);
    await loadDailyTransactions(ymd, true);
  }

  async function handleSaveSettings(values: {
    store_name: string;
    base_price: number;
    free_topping_limit: number;
    extra_topping_price: number;
  }): Promise<boolean> {
    const { data, error } = await supabase
      .from("pos_settings")
      .update({
        store_name: values.store_name,
        base_price: values.base_price,
        free_topping_limit: values.free_topping_limit,
        extra_topping_price: values.extra_topping_price,
        updated_at: new Date().toISOString(),
      })
      .eq("id", 1)
      .select("*")
      .single<PosSettings>();

    if (error) {
      toast.error(error.message);
      return false;
    }

    setSettings(data);
    toast.success("Pengaturan harga POS berhasil diperbarui.");
    return true;
  }

  const cartPanelNode = (
    <PosCartPanel
      cart={cart}
      settings={settings}
      customerName={customerName}
      discountText={discountText}
      notes={notes}
      submitting={submitting}
      onCustomerNameChange={setCustomerName}
      onDiscountTextChange={setDiscountText}
      onNotesChange={setNotes}
      onUpdateQty={updateCartQty}
      onRemoveItem={removeCartItem}
      onClearCart={() => setCart([])}
      onShowQris={() => setQrisOpen(true)}
      onSubmit={() => void handleCheckoutSubmit()}
    />
  );

  return (
    <div className={cn("space-y-5", cart.length > 0 && tab === "kasir" && activeSession && "pb-20 lg:pb-0")}>
      {/* Header & Navigasi Tab POS */}
      <div className="flex flex-col gap-3 lg:flex-row lg:items-center lg:justify-between">
        <div>
          <span className="text-xs font-semibold uppercase tracking-wider text-primary">
            Point of Sale · QRIS Only
          </span>
          <h1 className="font-heading text-2xl font-bold text-foreground">
            Kasir {settings.store_name}
          </h1>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <div className="inline-flex rounded-2xl border bg-muted/60 p-1">
            {[
              { id: "kasir" as const, label: "Kasir", icon: Store },
              { id: "rekap" as const, label: "Rekap Harian", icon: BarChart3 },
              { id: "pengaturan" as const, label: "Harga POS", icon: Settings2 },
            ].map(({ id, label, icon: Icon }) => (
              <button
                key={id}
                type="button"
                onClick={() => setTab(id)}
                className={cn(
                  "flex min-h-10 items-center gap-1.5 whitespace-nowrap rounded-xl px-3 text-xs font-semibold transition-colors sm:text-sm",
                  tab === id
                    ? "bg-card text-foreground shadow-2xs"
                    : "text-muted-foreground hover:text-foreground",
                )}
              >
                <Icon className="size-4 shrink-0" aria-hidden />
                {label}
              </button>
            ))}
          </div>

          {activeSession && (
            <Button
              type="button"
              variant="outline"
              onClick={() => setCloseShiftOpen(true)}
              className="min-h-11 rounded-2xl border-primary/30 font-semibold text-primary hover:bg-accent"
            >
              <LockKeyhole className="size-4" aria-hidden /> Tutup Sesi
            </Button>
          )}
        </div>
      </div>

      {/* Status Bar Sesi Kasir Aktif (Tanpa Modal Laci Tunai) */}
      {activeSession && (
        <div className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-emerald-200 bg-emerald-50/80 px-4 py-3 text-xs text-emerald-950 sm:text-sm">
          <div className="flex flex-wrap items-center gap-2">
            <span className="inline-flex items-center gap-1.5 rounded-full bg-emerald-600 px-2.5 py-0.5 text-xs font-bold text-white">
              ● Kasir Buka
            </span>
            <span>
              {activeSession.location_note ? <strong>{activeSession.location_note} · </strong> : null}
              Dibuka {tanggalJam(activeSession.opened_at)} · Pembayaran QRIS
            </span>
          </div>
          <div className="flex flex-wrap items-center gap-3 font-semibold tabular-nums">
            <span>{rekapShift.totalCups} cup terjual</span>
            <span>·</span>
            <span className="text-emerald-800">Omzet {rupiah(rekapShift.totalOmzet)}</span>
          </div>
        </div>
      )}

      {/* Konten Tab Kasir */}
      {tab === "kasir" && (
        <>
          {!activeSession ? (
            <OpenShiftCard onOpenShift={handleOpenShift} />
          ) : (
            <div className="grid items-start gap-5 lg:grid-cols-[minmax(0,1fr)_380px] xl:grid-cols-[minmax(0,1fr)_420px]">
              <PosCupBuilder
                rasaOptions={rasaOptions}
                toppingOptions={toppingOptions}
                settings={settings}
                onAddToCart={addToCart}
              />

              {/* Kolom Keranjang Desktop/Tablet */}
              <div className="hidden lg:sticky lg:top-6 lg:block">{cartPanelNode}</div>
            </div>
          )}
        </>
      )}

      {/* Konten Tab Rekap Harian Rinci */}
      {tab === "rekap" && (
        <PosHistoryPanel
          selectedDate={selectedDate}
          loadingDate={loadingDate}
          dailyTransactions={dailyTransactions}
          activeSession={activeSession}
          closedSessions={closedSessions}
          storeName={settings.store_name}
          onDateChange={(ymd) => void handleDateChange(ymd)}
          onViewReceipt={(tx) => setReceiptTx(tx)}
          onVoidTransaction={handleVoidTransaction}
        />
      )}

      {/* Konten Tab Pengaturan Harga */}
      {tab === "pengaturan" && (
        <PosSettingsPanel
          key={settings.updated_at || "default"}
          settings={settings}
          onSaveSettings={handleSaveSettings}
        />
      )}

      {/* Floating Cart Bar (Khusus Mobile / Tablet kecil < lg saat ada item) */}
      {tab === "kasir" && activeSession && cart.length > 0 && (
        <div className="fixed inset-x-3 bottom-16 z-30 lg:hidden">
          <button
            type="button"
            onClick={() => setMobileCartOpen(true)}
            className="flex min-h-14 w-full items-center justify-between gap-3 rounded-2xl bg-primary px-4 py-2.5 text-primary-foreground shadow-lg transition-transform active:scale-[0.99]"
          >
            <span className="flex items-center gap-2.5">
              <span className="flex size-8 items-center justify-center rounded-xl bg-primary-foreground/15">
                <ShoppingCart className="size-4" aria-hidden />
              </span>
              <span className="text-left">
                <span className="block text-xs opacity-85">{cartSummary.totalCups} cup di keranjang</span>
                <span className="block font-heading text-sm font-bold">Lihat &amp; Bayar QRIS</span>
              </span>
            </span>
            <span className="font-heading text-lg font-extrabold tabular-nums">
              {rupiah(cartSummary.total)}
            </span>
          </button>
        </div>
      )}

      {/* Sheet Keranjang & Pembayaran Mobile */}
      <Sheet open={mobileCartOpen} onOpenChange={setMobileCartOpen}>
        <SheetContent side="bottom" className="max-h-[90vh] overflow-y-auto rounded-t-3xl p-0 sm:max-w-none">
          <SheetHeader className="sr-only">
            <SheetTitle>Keranjang &amp; Pembayaran QRIS POS</SheetTitle>
            <SheetDescription>Periksa cup dan selesaikan pembayaran QRIS.</SheetDescription>
          </SheetHeader>
          <div className="p-3">{cartPanelNode}</div>
        </SheetContent>
      </Sheet>

      {/* Dialog Struk Digital */}
      <PosReceiptDialog
        key={receiptTx?.id ?? "empty"}
        transaction={receiptTx}
        storeName={settings.store_name}
        onClose={() => setReceiptTx(null)}
      />

      {/* Dialog Tutup Sesi & Rekonsiliasi QRIS */}
      <CloseShiftDialog
        key={closeShiftOpen ? `${activeSession?.id}-${rekapShift.totalOmzet}` : "closed-dlg"}
        open={closeShiftOpen}
        session={activeSession}
        rekap={rekapShift}
        onOpenChange={setCloseShiftOpen}
        onConfirmClose={handleCloseShift}
      />

      {/* Dialog Layar QRIS */}
      <QrisDisplayDialog
        open={qrisOpen}
        total={cartSummary.total}
        storeName={settings.store_name}
        onOpenChange={setQrisOpen}
      />
    </div>
  );
}
