import { EnlaceNota as Link } from "@/components/ui/enlace-nota";
import { t } from "@/lib/i18n";
import { LogoContexto } from "@/components/logo-contexto";

/**
 * 404 — plantilla «Sepia & Ámbar» (completamente estática, 0 consultas). Es ligero a propósito: Next incrusta este árbol en los datos de
 * TODAS las páginas, así que una cabecera y un pie completos aquí los paga cada nota guardada.
 */
export default function NotFoundPage() {
  return (
    <div data-theme="archivo" className="lx-shell lx-grain lx-aurora flex min-h-dvh flex-col justify-between">
      <header className="shell flex justify-center py-6">
        <Link href="/" aria-label="CONtexto Ganadero Media">
          <LogoContexto id="404" className="block h-16 w-auto" />
        </Link>
      </header>
      <main id="contenido" className="shell flex-1 py-16 text-center">
        <p className="lx-display text-[7rem] font-normal leading-none text-[var(--accent)] opacity-30">404</p>
        <h1 className="lx-display -mt-6 text-3xl tracking-[0.12em] uppercase md:text-4xl">{t("es", "notFound.title")}</h1>
        <p className="mx-auto mt-6 max-w-lg text-sm leading-relaxed text-[var(--fg-muted)]">{t("es", "notFound.text")}</p>
        <div className="mt-10 flex flex-wrap justify-center gap-3">
          <Link href="/" className="lx-btn">{t("es", "notFound.home")}</Link>
          <Link href="/buscar" className="lx-btn lx-btn-ghost">{t("es", "notFound.search")}</Link>
        </div>
      </main>
      <footer className="shell py-8 text-center text-xs text-[var(--fg-muted)]">CONtexto Ganadero Media</footer>
    </div>
  );
}
