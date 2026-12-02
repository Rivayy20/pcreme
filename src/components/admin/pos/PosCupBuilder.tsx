"use client";

import { Check, Eraser, IceCreamCone, Minus, Plus, ShoppingBag, Utensils } from "lucide-react";
import { useMemo, useState } from "react";
import { toast } from "sonner";
import { getFlavorVisual, getToppingVisual } from "@/components/public/FlavorToppingVisuals";
import { Button } from "@/components/ui/button";
import { rupiah } from "@/lib/format";
import { formatLabelRasaPos, hitungHargaItemPos } from "@/lib/pos";
import type { PosCartItem, PosSettings } from "@/lib/types";
import { cn } from "@/lib/utils";

interface PosCupBuilderProps {
  rasaOptions: string[];
  toppingOptions: string[];
  settings: PosSettings;
  onAddToCart: (item: Omit<PosCartItem, "id">) => void;
}

interface FlavorPickerSectionProps {
  stepTitle: string;
  icon: "pudding" | "eskrim";
  selectedValues: string[];
  rasaOptions: string[];
  onToggle: (nama: string) => void;
  onSelectAll: () => void;
  onReset: () => void;
}

function formatFlavorLabel(selectedValues: string[]): string {
  if (selectedValues.length === 0) return "Belum dipilih";
  if (selectedValues.length === 1) return selectedValues[0];
  return `Mix (${selectedValues.join(" + ")})`;
}

function FlavorPickerSection({
  stepTitle,
  icon,
  selectedValues,
  rasaOptions,
  onToggle,
  onSelectAll,
  onReset,
}: FlavorPickerSectionProps) {
  const previewLabel = formatFlavorLabel(selectedValues);
  const SectionIcon = icon === "eskrim" ? IceCreamCone : Utensils;
  const isMix = selectedValues.length >= 2;

  return (
    <div className="space-y-2.5 rounded-2xl border bg-background/60 p-3.5">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex items-center gap-2">
          <span className="flex size-7 items-center justify-center rounded-lg bg-accent text-accent-foreground">
            <SectionIcon className="size-4" aria-hidden />
          </span>
          <div>
            <span className="block text-xs font-bold uppercase tracking-wider text-foreground">
              {stepTitle}
            </span>
            <span className="block text-[11px] text-muted-foreground">
              Tap 1 rasa atau beberapa rasa sekaligus untuk mix
            </span>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-1.5">
          {rasaOptions.length >= 2 && selectedValues.length < rasaOptions.length && (
            <button
              type="button"
              onClick={onSelectAll}
              className="min-h-8 rounded-full border border-primary/30 bg-accent/50 px-2.5 text-xs font-semibold text-accent-foreground hover:bg-accent"
            >
              Mix Semua
            </button>
          )}
          {selectedValues.length > 0 && (
            <button
              type="button"
              onClick={onReset}
              className="min-h-8 rounded-full border px-2.5 text-xs font-medium text-muted-foreground hover:bg-muted hover:text-foreground"
            >
              Reset
            </button>
          )}
          <span
            className={cn(
              "rounded-full px-2.5 py-0.5 text-xs font-semibold",
              selectedValues.length === 0
                ? "bg-muted text-muted-foreground"
                : "bg-secondary text-foreground",
            )}
          >
            {previewLabel}
          </span>
        </div>
      </div>

      {/* Grid Pilihan Rasa */}
      <div className="grid grid-cols-2 gap-2.5 sm:grid-cols-3">
        {rasaOptions.map((nama) => {
          const vis = getFlavorVisual(nama);
          const selected = selectedValues.includes(nama);
          const urutanMix = isMix ? selectedValues.indexOf(nama) + 1 : 0;

          return (
            <button
              key={nama}
              type="button"
              onClick={() => onToggle(nama)}
              aria-pressed={selected}
              className={cn(
                "relative flex min-h-14 flex-col justify-between rounded-2xl border p-3 text-left transition-all outline-none active:scale-[0.98] focus-visible:ring-3 focus-visible:ring-ring/60",
                selected
                  ? `${vis.selectedBorderClass} ${vis.selectedBgClass}`
                  : "bg-card hover:bg-muted/40",
              )}
            >
              <div className="flex w-full items-center justify-between gap-2">
                <span
                  aria-hidden
                  className="inline-flex size-6 items-center justify-center rounded-full border text-[11px] font-bold"
                  style={{
                    backgroundColor: vis.swatchHex,
                    borderColor: vis.swatchBorderHex,
                  }}
                >
                  {vis.inisial}
                </span>
                {selected && (
                  <span className="inline-flex size-5 items-center justify-center rounded-full bg-primary text-[11px] font-bold text-primary-foreground">
                    {isMix ? urutanMix : <Check className="size-3" />}
                  </span>
                )}
              </div>
              <span className="mt-1.5 font-heading text-sm font-bold text-foreground">
                {nama}
              </span>
            </button>
          );
        })}
      </div>
    </div>
  );
}

export function PosCupBuilder({
  rasaOptions,
  toppingOptions,
  settings,
  onAddToCart,
}: PosCupBuilderProps) {
  const [puddingSelected, setPuddingSelected] = useState<string[]>([]);
  const [esKrimSelected, setEsKrimSelected] = useState<string[]>([]);
  const [topping, setTopping] = useState<string[]>([]);
  const [qty, setQty] = useState<number>(1);

  const harga = useMemo(
    () =>
      hitungHargaItemPos({
        toppingCount: topping.length,
        qty,
        basePrice: settings.base_price,
        freeToppingLimit: settings.free_topping_limit,
        extraToppingPrice: settings.extra_topping_price,
      }),
    [topping.length, qty, settings],
  );

  function sortByRasaOptions(list: string[]): string[] {
    return [...list].sort((a, b) => {
      const idxA = rasaOptions.indexOf(a);
      const idxB = rasaOptions.indexOf(b);
      if (idxA !== -1 && idxB !== -1) return idxA - idxB;
      return a.localeCompare(b);
    });
  }

  function togglePudding(nama: string) {
    setPuddingSelected((prev) =>
      sortByRasaOptions(
        prev.includes(nama) ? prev.filter((item) => item !== nama) : [...prev, nama],
      ),
    );
  }

  function toggleEsKrim(nama: string) {
    setEsKrimSelected((prev) =>
      sortByRasaOptions(
        prev.includes(nama) ? prev.filter((item) => item !== nama) : [...prev, nama],
      ),
    );
  }

  function toggleTopping(nama: string) {
    setTopping((prev) =>
      prev.includes(nama) ? prev.filter((item) => item !== nama) : [...prev, nama],
    );
  }

  const bisaTambah = puddingSelected.length >= 1 && esKrimSelected.length >= 1;

  function handleTambah() {
    if (puddingSelected.length === 0) {
      toast.error("Pilih minimal 1 rasa pudding terlebih dahulu.");
      return;
    }
    if (esKrimSelected.length === 0) {
      toast.error("Pilih minimal 1 rasa es krim terlebih dahulu.");
      return;
    }

    const puddingLabel = formatFlavorLabel(puddingSelected);
    const esKrimLabel = formatFlavorLabel(esKrimSelected);

    onAddToCart({
      rasa: formatLabelRasaPos(puddingLabel, esKrimLabel),
      isMix: puddingSelected.length >= 2 || esKrimSelected.length >= 2,
      rasaMix: [...puddingSelected, ...esKrimSelected],
      topping,
      qty,
    });

    setPuddingSelected([]);
    setEsKrimSelected([]);
    setTopping([]);
    setQty(1);
  }

  return (
    <div className="space-y-4 rounded-3xl border bg-card p-4 shadow-xs sm:p-5">
      {/* Header */}
      <div>
        <h2 className="font-heading text-lg font-bold text-foreground">Racik Pesanan Cup</h2>
        <p className="text-xs text-muted-foreground">
          Harga dasar {rupiah(settings.base_price)}/cup · Gratis {settings.free_topping_limit} topping ·
          Ekstra +{rupiah(settings.extra_topping_price)}/topping
        </p>
      </div>

      {/* 1. Pilihan Rasa Pudding */}
      <FlavorPickerSection
        stepTitle="1. Pilihan Rasa Pudding"
        icon="pudding"
        selectedValues={puddingSelected}
        rasaOptions={rasaOptions}
        onToggle={togglePudding}
        onSelectAll={() => setPuddingSelected([...rasaOptions])}
        onReset={() => setPuddingSelected([])}
      />

      {/* 2. Pilihan Rasa Es Krim */}
      <FlavorPickerSection
        stepTitle="2. Pilihan Rasa Es Krim"
        icon="eskrim"
        selectedValues={esKrimSelected}
        rasaOptions={rasaOptions}
        onToggle={toggleEsKrim}
        onSelectAll={() => setEsKrimSelected([...rasaOptions])}
        onReset={() => setEsKrimSelected([])}
      />

      {/* 3. Pilihan Topping */}
      <div className="space-y-2.5 rounded-2xl border bg-background/60 p-3.5">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <span className="text-xs font-bold uppercase tracking-wider text-foreground">
            3. Pilihan Topping ({topping.length} dipilih)
          </span>
          {topping.length > 0 && (
            <button
              type="button"
              onClick={() => setTopping([])}
              className="inline-flex min-h-8 items-center gap-1 rounded-full border px-3 text-xs font-medium text-muted-foreground hover:bg-muted hover:text-foreground"
            >
              <Eraser className="size-3.5" aria-hidden /> Tanpa Topping
            </button>
          )}
        </div>

        <div className="grid grid-cols-2 gap-2 sm:grid-cols-4">
          {toppingOptions.map((nama) => {
            const vis = getToppingVisual(nama);
            const active = topping.includes(nama);
            const urutan = topping.indexOf(nama) + 1;
            const isExtra = active && urutan > settings.free_topping_limit;

            return (
              <button
                key={nama}
                type="button"
                onClick={() => toggleTopping(nama)}
                aria-pressed={active}
                className={cn(
                  "flex min-h-12 items-center justify-between gap-2 rounded-2xl border px-3 py-2.5 text-left text-sm font-semibold transition-all outline-none active:scale-[0.98] focus-visible:ring-3 focus-visible:ring-ring/60",
                  active
                    ? isExtra
                      ? "border-amber-600 bg-amber-50 text-amber-950 ring-2 ring-amber-500/20"
                      : "border-primary bg-accent/60 text-foreground ring-2 ring-primary/20"
                    : `${vis.badgeBgClass} opacity-85 hover:opacity-100`,
                )}
              >
                <span className="truncate">{nama}</span>
                {active && (
                  <span
                    className={cn(
                      "shrink-0 rounded-full px-1.5 py-0.5 text-[10px] font-bold",
                      isExtra
                        ? "bg-amber-600 text-white"
                        : "bg-primary text-primary-foreground",
                    )}
                  >
                    {isExtra ? `+${rupiah(settings.extra_topping_price)}` : "Gratis"}
                  </span>
                )}
              </button>
            );
          })}
        </div>

        {harga.extraToppingCount > 0 && (
          <p className="rounded-xl border border-amber-300 bg-amber-50 px-3 py-2 text-xs font-medium text-amber-950">
            Menggunakan <strong>{topping.length} topping</strong>: {settings.free_topping_limit} gratis +{" "}
            <strong>
              {harga.extraToppingCount} ekstra (+{rupiah(harga.extraToppingFee)}/cup)
            </strong>
          </p>
        )}
      </div>

      {/* Ringkasan Harga Item, Qty Stepper & Tombol Tambah */}
      <div className="flex flex-col gap-3 rounded-2xl border bg-secondary/50 p-3.5 sm:flex-row sm:items-center sm:justify-between">
        <div className="flex items-center justify-between gap-4 sm:justify-start">
          <div>
            <p className="text-xs text-muted-foreground">Harga satuan cup</p>
            <p className="font-heading text-base font-bold text-foreground">
              {rupiah(harga.unitPrice)}
              {harga.extraToppingCount > 0 && (
                <span className="ml-1.5 text-xs font-normal text-amber-800">
                  (termasuk {harga.extraToppingCount} extra)
                </span>
              )}
            </p>
          </div>

          <div className="flex items-center gap-2">
            <Button
              type="button"
              variant="outline"
              size="icon"
              className="size-11 rounded-xl"
              onClick={() => setQty((q) => Math.max(1, q - 1))}
              aria-label="Kurangi jumlah"
            >
              <Minus className="size-4" />
            </Button>
            <span className="w-8 text-center font-heading text-lg font-bold tabular-nums">
              {qty}
            </span>
            <Button
              type="button"
              variant="outline"
              size="icon"
              className="size-11 rounded-xl"
              onClick={() => setQty((q) => Math.min(99, q + 1))}
              aria-label="Tambah jumlah"
            >
              <Plus className="size-4" />
            </Button>
          </div>
        </div>

        <Button
          type="button"
          onClick={handleTambah}
          disabled={!bisaTambah}
          className="min-h-12 w-full rounded-2xl px-6 text-sm font-bold shadow-xs sm:w-auto"
        >
          <ShoppingBag className="size-4" aria-hidden />
          Tambah · {rupiah(harga.subtotal)}
        </Button>
      </div>
    </div>
  );
}
