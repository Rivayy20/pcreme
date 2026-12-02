-- ============================================================================
-- Migrasi: Sistem POS Kasir P'crème (Terpisah dari Sistem Pre-Order)
-- Tanggal: 2 Desember 2026
--
-- Tabel yang ditambahkan:
--   1. public.pos_settings          (konfigurasi harga dasar & biaya extra topping)
--   2. public.pos_sessions          (sesi buka/tutup kasir & rekonsiliasi laci kas)
--   3. public.pos_daily_seq         (counter atomik nomor struk harian POS-YYYYMMDD-XXXX)
--   4. public.pos_transactions      (transaksi penjualan langsung di kasir)
--   5. public.pos_transaction_items (rincian cup per transaksi POS)
--
-- RPC Atomik (hanya untuk admin terverifikasi via public.is_admin()):
--   - public.pos_create_transaction
--   - public.pos_void_transaction
--   - public.pos_close_session
--
-- Jalankan file ini di Supabase SQL Editor:
-- Dashboard Supabase -> SQL Editor -> New Query -> Tempel dan Run.
-- ============================================================================

-- 1. Tabel konfigurasi POS (single-row, id = 1)
CREATE TABLE IF NOT EXISTS public.pos_settings (
  id integer PRIMARY KEY DEFAULT 1 CHECK (id = 1),
  base_price integer NOT NULL DEFAULT 15000 CHECK (base_price >= 0),
  free_topping_limit integer NOT NULL DEFAULT 2 CHECK (free_topping_limit >= 0),
  extra_topping_price integer NOT NULL DEFAULT 2000 CHECK (extra_topping_price >= 0),
  store_name text NOT NULL DEFAULT 'P''crème',
  updated_at timestamptz NOT NULL DEFAULT now()
);

INSERT INTO public.pos_settings (id)
VALUES (1)
ON CONFLICT (id) DO NOTHING;

-- 2. Tabel sesi/shift kasir
CREATE TABLE IF NOT EXISTS public.pos_sessions (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  opened_by text NOT NULL,
  location_note text,
  opened_at timestamptz NOT NULL DEFAULT now(),
  closed_at timestamptz,
  opening_cash integer NOT NULL DEFAULT 0 CHECK (opening_cash >= 0),
  expected_cash integer,
  actual_cash integer,
  cash_difference integer,
  status text NOT NULL DEFAULT 'open' CHECK (status IN ('open', 'closed')),
  close_notes text
);

-- Pastikan hanya ada maksimal 1 sesi berstatus 'open' pada satu waktu
CREATE UNIQUE INDEX IF NOT EXISTS pos_sessions_one_open_idx
  ON public.pos_sessions ((true))
  WHERE status = 'open';

-- 3. Tabel counter harian nomor struk (WIB)
CREATE TABLE IF NOT EXISTS public.pos_daily_seq (
  tanggal date PRIMARY KEY,
  last_seq integer NOT NULL DEFAULT 0
);

-- 4. Tabel transaksi POS
CREATE TABLE IF NOT EXISTS public.pos_transactions (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  receipt_no text NOT NULL UNIQUE,
  session_id uuid NOT NULL REFERENCES public.pos_sessions(id) ON DELETE RESTRICT,
  cashier_email text NOT NULL,
  customer_name text,
  payment_method text NOT NULL CHECK (payment_method IN ('cash', 'qris', 'transfer')),
  subtotal integer NOT NULL CHECK (subtotal >= 0),
  discount integer NOT NULL DEFAULT 0 CHECK (discount >= 0),
  total integer NOT NULL CHECK (total >= 0),
  amount_paid integer NOT NULL CHECK (amount_paid >= 0),
  change_amount integer NOT NULL DEFAULT 0 CHECK (change_amount >= 0),
  total_cups integer NOT NULL CHECK (total_cups > 0),
  status text NOT NULL DEFAULT 'completed' CHECK (status IN ('completed', 'voided')),
  void_reason text,
  voided_at timestamptz,
  voided_by text,
  notes text,
  created_at timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS pos_transactions_session_created_idx
  ON public.pos_transactions (session_id, created_at DESC);

CREATE INDEX IF NOT EXISTS pos_transactions_created_idx
  ON public.pos_transactions (created_at DESC);

-- 5. Tabel rincian item transaksi POS
CREATE TABLE IF NOT EXISTS public.pos_transaction_items (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  transaction_id uuid NOT NULL REFERENCES public.pos_transactions(id) ON DELETE CASCADE,
  rasa text NOT NULL,
  is_mix boolean NOT NULL DEFAULT false,
  rasa_mix text[] NOT NULL DEFAULT '{}',
  topping text[] NOT NULL DEFAULT '{}',
  extra_topping_count integer NOT NULL DEFAULT 0 CHECK (extra_topping_count >= 0),
  extra_topping_fee integer NOT NULL DEFAULT 0 CHECK (extra_topping_fee >= 0),
  base_price integer NOT NULL CHECK (base_price >= 0),
  unit_price integer NOT NULL CHECK (unit_price >= 0),
  qty integer NOT NULL CHECK (qty > 0),
  subtotal integer NOT NULL CHECK (subtotal >= 0)
);

CREATE INDEX IF NOT EXISTS pos_transaction_items_tx_idx
  ON public.pos_transaction_items (transaction_id);

-- 6. Row Level Security (RLS) - hanya admin terverifikasi
ALTER TABLE public.pos_settings ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.pos_sessions ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.pos_daily_seq ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.pos_transactions ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.pos_transaction_items ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "Admin akses penuh pos_settings" ON public.pos_settings;
CREATE POLICY "Admin akses penuh pos_settings"
  ON public.pos_settings FOR ALL TO authenticated
  USING (public.is_admin())
  WITH CHECK (public.is_admin());

DROP POLICY IF EXISTS "Admin akses penuh pos_sessions" ON public.pos_sessions;
CREATE POLICY "Admin akses penuh pos_sessions"
  ON public.pos_sessions FOR ALL TO authenticated
  USING (public.is_admin())
  WITH CHECK (public.is_admin());

DROP POLICY IF EXISTS "Admin akses penuh pos_daily_seq" ON public.pos_daily_seq;
CREATE POLICY "Admin akses penuh pos_daily_seq"
  ON public.pos_daily_seq FOR ALL TO authenticated
  USING (public.is_admin())
  WITH CHECK (public.is_admin());

DROP POLICY IF EXISTS "Admin akses penuh pos_transactions" ON public.pos_transactions;
CREATE POLICY "Admin akses penuh pos_transactions"
  ON public.pos_transactions FOR ALL TO authenticated
  USING (public.is_admin())
  WITH CHECK (public.is_admin());

DROP POLICY IF EXISTS "Admin akses penuh pos_transaction_items" ON public.pos_transaction_items;
CREATE POLICY "Admin akses penuh pos_transaction_items"
  ON public.pos_transaction_items FOR ALL TO authenticated
  USING (public.is_admin())
  WITH CHECK (public.is_admin());

-- 7. RPC Atomik: Buat Transaksi POS Baru
CREATE OR REPLACE FUNCTION public.pos_create_transaction(
  p_session_id uuid,
  p_customer_name text,
  p_payment_method text,
  p_discount integer,
  p_amount_paid integer,
  p_notes text,
  p_items jsonb
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_email text;
  v_session public.pos_sessions%ROWTYPE;
  v_settings public.pos_settings%ROWTYPE;
  v_item jsonb;
  v_toppings text[];
  v_rasa_mix text[];
  v_rasa text;
  v_is_mix boolean;
  v_qty integer;
  v_extra_count integer;
  v_extra_fee integer;
  v_unit_price integer;
  v_item_sub integer;
  v_subtotal integer := 0;
  v_total_cups integer := 0;
  v_discount integer;
  v_total integer;
  v_paid integer;
  v_change integer;
  v_today date;
  v_seq integer;
  v_receipt_no text;
  v_tx public.pos_transactions%ROWTYPE;
  v_items_out jsonb;
BEGIN
  IF NOT public.is_admin() THEN
    RAISE EXCEPTION 'Akses ditolak: hanya admin yang dapat menggunakan kasir POS.';
  END IF;

  v_email := COALESCE(NULLIF(TRIM(auth.jwt() ->> 'email'), ''), 'admin');

  IF p_payment_method NOT IN ('cash', 'qris', 'transfer') THEN
    RAISE EXCEPTION 'Metode pembayaran tidak valid.';
  END IF;

  IF p_items IS NULL OR jsonb_typeof(p_items) <> 'array' OR jsonb_array_length(p_items) = 0 THEN
    RAISE EXCEPTION 'Keranjang transaksi tidak boleh kosong.';
  END IF;

  -- Pastikan sesi kasir masih buka dan kunci baris sesi agar tidak ditutup bersamaan
  SELECT * INTO v_session
  FROM public.pos_sessions
  WHERE id = p_session_id
  FOR SHARE;

  IF NOT FOUND OR v_session.status <> 'open' THEN
    RAISE EXCEPTION 'Sesi kasir tidak ditemukan atau sudah ditutup. Silakan buka sesi kasir terlebih dahulu.';
  END IF;

  -- Ambil konfigurasi harga POS terbaru dari DB
  SELECT * INTO v_settings
  FROM public.pos_settings
  WHERE id = 1;

  IF NOT FOUND THEN
    INSERT INTO public.pos_settings (id) VALUES (1) ON CONFLICT (id) DO NOTHING;
    SELECT * INTO v_settings FROM public.pos_settings WHERE id = 1;
  END IF;

  -- Hitung subtotal & total cup terlebih dahulu (validasi seluruh item sebelum insert)
  FOR v_item IN SELECT * FROM jsonb_array_elements(p_items)
  LOOP
    v_rasa := TRIM(COALESCE(v_item ->> 'rasa', ''));
    v_qty := COALESCE((v_item ->> 'qty')::integer, 0);

    IF v_rasa = '' THEN
      RAISE EXCEPTION 'Nama rasa item tidak boleh kosong.';
    END IF;
    IF v_qty <= 0 THEN
      RAISE EXCEPTION 'Jumlah cup per item minimal 1.';
    END IF;

    SELECT COALESCE(array_agg(t), '{}')
    INTO v_toppings
    FROM jsonb_array_elements_text(COALESCE(v_item -> 'topping', '[]'::jsonb)) AS t;

    v_extra_count := GREATEST(0, COALESCE(array_length(v_toppings, 1), 0) - v_settings.free_topping_limit);
    v_extra_fee := v_extra_count * v_settings.extra_topping_price;
    v_unit_price := v_settings.base_price + v_extra_fee;
    v_item_sub := v_unit_price * v_qty;

    v_subtotal := v_subtotal + v_item_sub;
    v_total_cups := v_total_cups + v_qty;
  END LOOP;

  v_discount := COALESCE(p_discount, 0);
  IF v_discount < 0 THEN
    RAISE EXCEPTION 'Diskon tidak boleh bernilai negatif.';
  END IF;
  IF v_discount > v_subtotal THEN
    RAISE EXCEPTION 'Diskon tidak boleh melebihi subtotal transaksi.';
  END IF;

  v_total := v_subtotal - v_discount;

  IF p_payment_method = 'cash' THEN
    v_paid := COALESCE(p_amount_paid, 0);
    IF v_paid < v_total THEN
      RAISE EXCEPTION 'Uang tunai yang diterima kurang dari total tagihan.';
    END IF;
    v_change := v_paid - v_total;
  ELSE
    v_paid := v_total;
    v_change := 0;
  END IF;

  -- Generate nomor struk harian atomik berdasarkan tanggal WIB
  v_today := (now() AT TIME ZONE 'Asia/Jakarta')::date;

  INSERT INTO public.pos_daily_seq (tanggal, last_seq)
  VALUES (v_today, 1)
  ON CONFLICT (tanggal)
  DO UPDATE SET last_seq = public.pos_daily_seq.last_seq + 1
  RETURNING last_seq INTO v_seq;

  v_receipt_no := 'POS-' || to_char(v_today, 'YYYYMMDD') || '-' || lpad(v_seq::text, 4, '0');

  INSERT INTO public.pos_transactions (
    receipt_no,
    session_id,
    cashier_email,
    customer_name,
    payment_method,
    subtotal,
    discount,
    total,
    amount_paid,
    change_amount,
    total_cups,
    status,
    notes
  )
  VALUES (
    v_receipt_no,
    p_session_id,
    v_email,
    NULLIF(TRIM(COALESCE(p_customer_name, '')), ''),
    p_payment_method,
    v_subtotal,
    v_discount,
    v_total,
    v_paid,
    v_change,
    v_total_cups,
    'completed',
    NULLIF(TRIM(COALESCE(p_notes, '')), '')
  )
  RETURNING * INTO v_tx;

  -- Insert semua rincian item
  FOR v_item IN SELECT * FROM jsonb_array_elements(p_items)
  LOOP
    v_rasa := TRIM(COALESCE(v_item ->> 'rasa', ''));
    v_is_mix := COALESCE((v_item ->> 'is_mix')::boolean, false);
    v_qty := (v_item ->> 'qty')::integer;

    SELECT COALESCE(array_agg(r), '{}')
    INTO v_rasa_mix
    FROM jsonb_array_elements_text(COALESCE(v_item -> 'rasa_mix', '[]'::jsonb)) AS r;

    SELECT COALESCE(array_agg(t), '{}')
    INTO v_toppings
    FROM jsonb_array_elements_text(COALESCE(v_item -> 'topping', '[]'::jsonb)) AS t;

    v_extra_count := GREATEST(0, COALESCE(array_length(v_toppings, 1), 0) - v_settings.free_topping_limit);
    v_extra_fee := v_extra_count * v_settings.extra_topping_price;
    v_unit_price := v_settings.base_price + v_extra_fee;
    v_item_sub := v_unit_price * v_qty;

    INSERT INTO public.pos_transaction_items (
      transaction_id,
      rasa,
      is_mix,
      rasa_mix,
      topping,
      extra_topping_count,
      extra_topping_fee,
      base_price,
      unit_price,
      qty,
      subtotal
    )
    VALUES (
      v_tx.id,
      v_rasa,
      v_is_mix,
      v_rasa_mix,
      v_toppings,
      v_extra_count,
      v_extra_fee,
      v_settings.base_price,
      v_unit_price,
      v_qty,
      v_item_sub
    );
  END LOOP;

  SELECT COALESCE(
    jsonb_agg(
      jsonb_build_object(
        'id', i.id,
        'transaction_id', i.transaction_id,
        'rasa', i.rasa,
        'is_mix', i.is_mix,
        'rasa_mix', i.rasa_mix,
        'topping', i.topping,
        'extra_topping_count', i.extra_topping_count,
        'extra_topping_fee', i.extra_topping_fee,
        'base_price', i.base_price,
        'unit_price', i.unit_price,
        'qty', i.qty,
        'subtotal', i.subtotal
      )
      ORDER BY i.id
    ),
    '[]'::jsonb
  )
  INTO v_items_out
  FROM public.pos_transaction_items i
  WHERE i.transaction_id = v_tx.id;

  RETURN to_jsonb(v_tx) || jsonb_build_object('pos_transaction_items', v_items_out);
END;
$$;

-- 8. RPC Atomik: Void Transaksi POS
CREATE OR REPLACE FUNCTION public.pos_void_transaction(
  p_transaction_id uuid,
  p_reason text
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_email text;
  v_clean_reason text;
  v_tx public.pos_transactions%ROWTYPE;
  v_session public.pos_sessions%ROWTYPE;
BEGIN
  IF NOT public.is_admin() THEN
    RAISE EXCEPTION 'Akses ditolak: hanya admin yang dapat membatalkan transaksi POS.';
  END IF;

  v_clean_reason := TRIM(COALESCE(p_reason, ''));
  IF v_clean_reason = '' THEN
    RAISE EXCEPTION 'Alasan pembatalan (void) wajib diisi.';
  END IF;

  v_email := COALESCE(NULLIF(TRIM(auth.jwt() ->> 'email'), ''), 'admin');

  SELECT * INTO v_tx
  FROM public.pos_transactions
  WHERE id = p_transaction_id
  FOR UPDATE;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'Transaksi POS tidak ditemukan.';
  END IF;

  IF v_tx.status = 'voided' THEN
    RAISE EXCEPTION 'Transaksi ini sudah pernah dibatalkan (void).';
  END IF;

  SELECT * INTO v_session
  FROM public.pos_sessions
  WHERE id = v_tx.session_id;

  IF v_session.status <> 'open' THEN
    RAISE EXCEPTION 'Transaksi pada shift yang sudah ditutup tidak dapat di-void.';
  END IF;

  UPDATE public.pos_transactions
  SET
    status = 'voided',
    void_reason = v_clean_reason,
    voided_at = now(),
    voided_by = v_email
  WHERE id = p_transaction_id
  RETURNING * INTO v_tx;

  RETURN to_jsonb(v_tx);
END;
$$;

-- 9. RPC Atomik: Tutup Sesi Kasir & Rekonsiliasi Omzet QRIS POS vs Mutasi Merchant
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

-- 10. Aktifkan Realtime untuk tabel pos_transactions (abaikan jika sudah terdaftar)
DO $$
BEGIN
  IF EXISTS (SELECT 1 FROM pg_publication WHERE pubname = 'supabase_realtime') THEN
    BEGIN
      ALTER PUBLICATION supabase_realtime ADD TABLE public.pos_transactions;
    EXCEPTION WHEN duplicate_object THEN
      NULL;
    END;
  END IF;
END $$;
