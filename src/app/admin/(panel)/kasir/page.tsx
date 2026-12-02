import { Database } from "lucide-react";
import { PosTerminal } from "@/components/admin/pos/PosTerminal";
import {
  gabungDaftarRasa,
  gabungDaftarTopping,
} from "@/lib/order-meta";
import {
  DEFAULT_POS_SETTINGS,
  isPosSchemaMissingError,
  rentangTanggalWib,
  tanggalHariIniWib,
} from "@/lib/pos";
import { createClient } from "@/lib/supabase/server";
import type {
  MenuItem,
  PosSession,
  PosSettings,
  PosTransactionWithItems,
} from "@/lib/types";

export const metadata = { title: "Kasir (POS)" };
export const dynamic = "force-dynamic";

export default async function AdminKasirPage() {
  const supabase = await createClient();
  const todayWib = tanggalHariIniWib();
  const { startIso, endIso } = rentangTanggalWib(todayWib);

  const [
    userRes,
    settingsRes,
    openSessionRes,
    closedSessionsRes,
    menuRes,
    dailyTxRes,
  ] = await Promise.all([
    supabase.auth.getUser(),
    supabase.from("pos_settings").select("*").eq("id", 1).maybeSingle<PosSettings>(),
    supabase
      .from("pos_sessions")
      .select("*")
      .eq("status", "open")
      .order("opened_at", { ascending: false })
      .limit(1)
      .maybeSingle<PosSession>(),
    supabase
      .from("pos_sessions")
      .select("*")
      .eq("status", "closed")
      .order("closed_at", { ascending: false })
      .limit(10)
      .returns<PosSession[]>(),
    supabase
      .from("menu_items")
      .select("*")
      .eq("is_active", true)
      .order("urutan", { ascending: true })
      .returns<MenuItem[]>(),
    supabase
      .from("pos_transactions")
      .select("*, pos_transaction_items(*)")
      .gte("created_at", startIso)
      .lt("created_at", endIso)
      .order("created_at", { ascending: false })
      .returns<PosTransactionWithItems[]>(),
  ]);

  const schemaMissing =
    isPosSchemaMissingError(settingsRes.error) ||
    isPosSchemaMissingError(openSessionRes.error) ||
    isPosSchemaMissingError(closedSessionsRes.error) ||
    isPosSchemaMissingError(dailyTxRes.error);

  if (schemaMissing) {
    return (
      <div className="mx-auto max-w-2xl space-y-4 rounded-3xl border border-amber-300 bg-amber-50/70 p-6 text-amber-950">
        <div className="flex items-start gap-3">
          <span className="flex size-11 shrink-0 items-center justify-center rounded-2xl bg-amber-200/70 text-amber-900">
            <Database className="size-5" aria-hidden />
          </span>
          <div className="space-y-1">
            <h1 className="font-heading text-xl font-bold">
              Setup Database POS Kasir Diperlukan
            </h1>
            <p className="text-sm text-amber-900">
              Tabel sistem POS kasir belum tersedia di database Supabase kamu.
            </p>
          </div>
        </div>
        <ol className="list-decimal space-y-1.5 pl-5 text-sm text-amber-950">
          <li>Buka <strong>Supabase Dashboard → SQL Editor → New Query</strong>.</li>
          <li>
            Salin seluruh isi file{" "}
            <code className="rounded bg-amber-200/60 px-1.5 py-0.5 font-mono text-xs">
              supabase/migrations/20261202_pos_cashier_system.sql
            </code>{" "}
            lalu klik <strong>Run</strong>.
          </li>
          <li>Muat ulang halaman ini setelah migrasi selesai dijalankan.</li>
        </ol>
      </div>
    );
  }

  const queryError =
    settingsRes.error ||
    openSessionRes.error ||
    closedSessionsRes.error ||
    menuRes.error ||
    dailyTxRes.error;
  if (queryError) {
    return (
      <p
        role="alert"
        className="rounded-2xl border border-destructive/30 bg-destructive/10 p-4 text-sm text-destructive"
      >
        Gagal memuat data kasir POS: {queryError.message}
      </p>
    );
  }

  const activeSession = openSessionRes.data ?? null;
  let initialSessionTransactions: PosTransactionWithItems[] = [];

  if (activeSession) {
    const txRes = await supabase
      .from("pos_transactions")
      .select("*, pos_transaction_items(*)")
      .eq("session_id", activeSession.id)
      .order("created_at", { ascending: false })
      .returns<PosTransactionWithItems[]>();

    if (!txRes.error && txRes.data) {
      initialSessionTransactions = txRes.data;
    }
  }

  const menuItems = menuRes.data ?? [];
  const rasaOptions = gabungDaftarRasa(
    menuItems.filter((m) => m.tipe === "rasa").map((m) => m.nama),
  );
  const toppingOptions = gabungDaftarTopping(
    menuItems.filter((m) => m.tipe === "topping").map((m) => m.nama),
  );

  return (
    <PosTerminal
      initialSettings={settingsRes.data ?? DEFAULT_POS_SETTINGS}
      initialActiveSession={activeSession}
      initialClosedSessions={closedSessionsRes.data ?? []}
      initialSessionTransactions={initialSessionTransactions}
      initialDailyTransactions={dailyTxRes.data ?? []}
      initialTodayYmd={todayWib}
      rasaOptions={rasaOptions}
      toppingOptions={toppingOptions}
      adminEmail={userRes.data.user?.email ?? "admin"}
    />
  );
}
