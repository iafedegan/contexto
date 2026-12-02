// Notas borradas: quién borró qué y cuándo. Solo para administradores (la bitácora se llena en `deleteArticle`).
import Link from "next/link";
import { desc } from "drizzle-orm";
import { db } from "@/db";
import { articleDeletions } from "@/db/schema";
import { requireRole } from "@/lib/auth";
import { ESTADO_LABEL } from "@/lib/estados";
import { nfCO } from "@/lib/format";

export const dynamic = "force-dynamic";
export const metadata = { title: "Notas borradas" };

const hora = (d: Date) => new Intl.DateTimeFormat("es-CO", { day: "numeric", month: "short", year: "numeric", hour: "numeric", minute: "2-digit", hour12: true, timeZone: "America/Bogota" }).format(d);

export default async function NotasBorradas() {
  await requireRole("administrador");
  const filas = await db.select().from(articleDeletions).orderBy(desc(articleDeletions.deletedAt)).limit(500);
  return (
    <div className="flex flex-col gap-5">
      <header className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <p className="lx-kicker text-[var(--accent)]">Contenido</p>
          <h1 className="lx-display text-2xl font-semibold tracking-tight">Notas borradas</h1>
          <p className="mt-1 max-w-2xl text-sm text-[var(--fg-muted)]">Quién borró cada nota y cuándo, con un resumen de lo que era. Muestra las últimas 500; el contenido de la nota no se guarda. Hora de Colombia.</p>
        </div>
        <Link href="/panel/articulos" className="lx-link text-sm">← Artículos</Link>
      </header>
      <div className="overflow-x-auto rounded-[var(--radius)] border border-[var(--border)] bg-[var(--surface)]">
        <table className="w-full min-w-[44rem] text-left text-sm">
          <thead>
            <tr className="lx-kicker border-b border-[var(--border)] text-[var(--fg-muted)]">
              <th className="px-4 py-3">Nota</th>
              <th className="px-4 py-3">Estado</th>
              <th className="px-4 py-3">Borrada por</th>
              <th className="px-4 py-3">Cuándo</th>
            </tr>
          </thead>
          <tbody>
            {filas.map((f) => (
              <tr key={f.id} className="border-b border-[var(--border)] align-top last:border-0">
                <td className="px-4 py-3">
                  <p className="font-semibold">{f.title}</p>
                  <p className="text-xs text-[var(--fg-muted)]">
                    {[f.categoria, f.firma && `Por ${f.firma}`, f.status === "publicado" && `${nfCO.format(f.views)} lecturas`].filter(Boolean).join(" · ")}
                  </p>
                  <p className="break-all text-xs text-[var(--fg-muted)]">/{f.slug}</p>
                </td>
                <td className="px-4 py-3">{ESTADO_LABEL[f.status as keyof typeof ESTADO_LABEL] ?? f.status}{f.publishedAt ? <span className="block text-xs text-[var(--fg-muted)]">salió el {hora(f.publishedAt)}</span> : null}</td>
                <td className="px-4 py-3">{f.deletedByName}<span className="block text-xs capitalize text-[var(--fg-muted)]">{f.deletedByRole}</span></td>
                <td className="whitespace-nowrap px-4 py-3">{hora(f.deletedAt)}</td>
              </tr>
            ))}
            {filas.length === 0 && (
              <tr>
                <td colSpan={4} className="px-4 py-10 text-center text-[var(--fg-muted)]">Todavía no se ha borrado ninguna nota.</td>
              </tr>
            )}
          </tbody>
        </table>
      </div>
    </div>
  );
}
