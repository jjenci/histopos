import { HuecosOhm } from "@/components/admin/HuecosOhm";

/** /admin/huecos-ohm. La cabecera (con su pestaña «Huecos de OHM») la pone `app/(es)/admin/layout.tsx`. */
export default function HuecosOhmPage() {
  return (
    <main className="flex-1 overflow-auto p-4 max-w-6xl w-full">
      <HuecosOhm />
    </main>
  );
}
