"use client";

import { Button, Field, Input, Select } from "@agencyos/ui";
import { Upload } from "lucide-react";
import { useRouter } from "next/navigation";
import { useState } from "react";
import { toast } from "@/lib/toast";

const KINDS = [
  ["forex", "Forex"],
  ["future", "Futuro"],
  ["crypto", "Cripto"],
  ["index", "Índice"],
  ["stock", "Acción"],
  ["commodity", "Materia prima"],
  ["rate", "Tasa o bono"],
  ["other", "Otro"],
] as const;
const PRICE_TYPES = [
  ["last", "Último precio operado"],
  ["mid", "Precio medio (compra/venta)"],
  ["settlement", "Precio de ajuste"],
  ["close", "Cierre diario publicado"],
] as const;

/**
 * Importa velas propias (de tu broker o proveedor). Se manda por /api/trading/importar porque los archivos de 1 minuto
 * pesan decenas de MB. Lo importado queda solo en tu espacio y siempre se etiqueta como «Importado por vos (CSV)».
 */
export function CsvImport() {
  const router = useRouter();
  const [busy, setBusy] = useState(false);
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [kind, setKind] = useState("forex");

  async function submit(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const form = e.currentTarget;
    setBusy(true);
    setErrors({});
    try {
      const res = await fetch("/api/trading/importar", { method: "POST", body: new FormData(form) });
      const r = (await res.json()) as { ok: boolean; data?: { bars?: number; tf?: string }; error?: { message: string; fields?: Record<string, string> } };
      if (r.ok) {
        toast.success("Velas importadas. Ya las podés abrir en el terminal.");
        form.reset();
        router.refresh();
      } else {
        setErrors(r.error?.fields ?? {});
        toast.error(r.error?.message ?? "No se pudo importar.");
      }
    } catch {
      toast.error("No se pudo subir el archivo. Revisá la conexión.");
    } finally {
      setBusy(false);
    }
  }

  return (
    <form onSubmit={submit} className="grid gap-3 md:grid-cols-2">
      <Field label="Archivo CSV" name="file" error={errors.file} className="md:col-span-2" required>
        <Input id="file" name="file" type="file" accept=".csv,.txt,text/csv,text/plain" required />
      </Field>
      <Field label="Nombre" name="label" error={errors.label} required>
        <Input id="label" name="label" placeholder="EUR/USD de mi broker" required maxLength={80} />
      </Field>
      <Field label="Símbolo" name="symbol" error={errors.symbol} hint="Letras y números, sin espacios (ej. EURUSD, ESZ6)." required>
        <Input id="symbol" name="symbol" required maxLength={30} pattern="[A-Za-z0-9._\-]+" />
      </Field>
      <Field label="Mercado" name="kind" error={errors.kind}>
        <Select id="kind" name="kind" value={kind} onChange={(e) => setKind(e.target.value)}>
          {KINDS.map(([v, l]) => (
            <option key={v} value={v}>
              {l}
            </option>
          ))}
        </Select>
      </Field>
      <Field label="Tipo de precio" name="priceType" error={errors.priceType} hint="Qué representa el precio del archivo (decilo como lo da tu fuente).">
        <Select id="priceType" name="priceType" defaultValue={kind === "forex" ? "mid" : "last"}>
          {PRICE_TYPES.map(([v, l]) => (
            <option key={v} value={v}>
              {l}
            </option>
          ))}
        </Select>
      </Field>
      <Field label="Zona horaria de las fechas" name="tz" error={errors.tz} hint="Si el archivo no la dice, suele ser UTC o la hora del servidor del broker.">
        <Input id="tz" name="tz" defaultValue="UTC" maxLength={60} />
      </Field>
      {kind === "future" ? (
        <Field label="Contrato" name="contract" error={errors.contract} hint="Vencimiento concreto (ej. ESZ6). Sin esto, la serie se trata como continua.">
          <Input id="contract" name="contract" maxLength={30} />
        </Field>
      ) : null}
      <div className="flex items-end md:col-span-2">
        <Button type="submit" variant="primary" loading={busy}>
          <Upload /> Importar velas
        </Button>
      </div>
    </form>
  );
}
