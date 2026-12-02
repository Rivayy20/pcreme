-- ============================================================================
-- Patch SQL: Penyesuaian POS Kasir ke QRIS-Only (Tutup Sesi & Rekonsiliasi QRIS)
-- Tanggal: 2 Desember 2026
--
-- Aman dijalankan langsung pada database Supabase yang sudah menjalankan
-- migrasi awal 20261202_pos_cashier_system.sql tanpa menghapus data sesi/transaksi.
-- ============================================================================

CREATE OR REPLACE FUNCTION public.pos_close_session(
  p_session_id uuid,
  p_actual_cash integer DEFAULT NULL,
  p_notes text DEFAULT NULL
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_session public.pos_sessions%ROWTYPE;
  v_total_sales integer;
  v_expected integer;
  v_actual integer;
  v_diff integer;
BEGIN
  IF NOT public.is_admin() THEN
    RAISE EXCEPTION 'Akses ditolak: hanya admin yang dapat menutup sesi kasir POS.';
  END IF;

  IF p_actual_cash IS NOT NULL AND p_actual_cash < 0 THEN
    RAISE EXCEPTION 'Nominal mutasi QRIS tidak valid.';
  END IF;

  SELECT * INTO v_session
  FROM public.pos_sessions
  WHERE id = p_session_id
  FOR UPDATE;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'Sesi kasir tidak ditemukan.';
  END IF;

  IF v_session.status <> 'open' THEN
    RAISE EXCEPTION 'Sesi kasir ini sudah ditutup sebelumnya.';
  END IF;

  SELECT COALESCE(SUM(total), 0)::integer
  INTO v_total_sales
  FROM public.pos_transactions
  WHERE session_id = p_session_id
    AND status = 'completed';

  v_expected := v_total_sales;
  v_actual := COALESCE(p_actual_cash, v_expected);
  v_diff := v_actual - v_expected;

  UPDATE public.pos_sessions
  SET
    status = 'closed',
    closed_at = now(),
    expected_cash = v_expected,
    actual_cash = v_actual,
    cash_difference = v_diff,
    close_notes = NULLIF(TRIM(COALESCE(p_notes, '')), '')
  WHERE id = p_session_id
  RETURNING * INTO v_session;

  RETURN to_jsonb(v_session);
END;
$$;
