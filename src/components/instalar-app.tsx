"use client";

import { useEffect, useState, useSyncExternalStore } from "react";
import { usePathname } from "next/navigation";
import { Download, Smartphone } from "lucide-react";
import { alAbrir } from "@/components/diferido";
import { t, type Locale } from "@/lib/i18n";
import { enSuperApp } from "@/lib/superapp-cliente";

/**
 * Botón «Instalar app» (FM-04). Cómo se instala una PWA depende del aparato, y el botón se adapta:
 *
 * - Android, y Chrome/Edge en el computador: el navegador avisa con `beforeinstallprompt` cuando la app se puede instalar.
 *   Se guarda ese aviso (y se silencia el cartelito automático) y, al pulsar, se abre el cuadro de instalación del sistema.
 * - iPhone y iPad: Safari NO deja instalar desde un botón; la única vía es «Compartir → Agregar a pantalla de inicio». Aquí el
 *   botón abre una guía con los pasos EXACTOS de su versión de Safari (en iOS 26 el botón Compartir quedó detrás de «•••»), con un
 *   dibujo de cada botón y una flecha hacia la barra de Safari, que en el iPhone está abajo y en el iPad arriba.
 * - iPhone dentro de WhatsApp, Facebook, Instagram…: ese navegador interno NO puede instalar nada; la guía pide copiar el enlace
 *   y abrirlo en Safari (ahí se perdía la mayoría).
 * - Ya instalada (abierta como app) o navegador sin soporte (Firefox de escritorio…): no se muestra nada.
 *
 * El aviso del navegador llega una sola vez y puede llegar antes de que el botón se pinte; por eso se captura al cargar
 * el módulo y los botones solo se suscriben al estado.
 */
type AvisoInstalacion = Event & { prompt: () => Promise<void>; userChoice: Promise<{ outcome: "accepted" | "dismissed" }> };
type Estado = "no" | "navegador" | "ios";

// La guía de iPhone y iPad se pide aparte, y solo en esos aparatos.
const Guia = alAbrir(() => import("@/components/guia-instalar").then((m) => m.GuiaInstalar));

let aviso: AvisoInstalacion | null = null;
let instalada = false;
const oyentes = new Set<() => void>();
const notificar = () => oyentes.forEach((f) => f());

if (typeof window !== "undefined") {
  window.addEventListener("beforeinstallprompt", (e) => {
    e.preventDefault();
    aviso = e as AvisoInstalacion;
    notificar();
  });
  window.addEventListener("appinstalled", () => {
    aviso = null;
    instalada = true;
    notificar();
  });
}

// La app ya está abierta como aplicación instalada (pantalla de inicio o ventana propia).
function yaInstalada(): boolean {
  const nav = navigator as Navigator & { standalone?: boolean };
  return window.matchMedia("(display-mode: standalone)").matches || window.matchMedia("(display-mode: window-controls-overlay)").matches || nav.standalone === true;
}

// iPhone, iPod y iPad (el iPad moderno se presenta como un Mac con pantalla táctil).
function esIos(): boolean {
  const ua = navigator.userAgent;
  return /iphone|ipad|ipod/i.test(ua) || (navigator.platform === "MacIntel" && navigator.maxTouchPoints > 1);
}

// Qué ofrecer en este aparato ahora mismo.
function estado(): Estado {
  if (instalada || yaInstalada()) return "no";
  if (aviso) return "navegador";
  return esIos() ? "ios" : "no";
}

// Suscripción al estado de instalación.
function suscribir(f: () => void) {
  oyentes.add(f);
  return () => void oyentes.delete(f);
}

// Cuánto se respeta un «Ahora no» del aviso: tres semanas.
const CLAVE_NO = "cg:instalar-no";
const ESPERA_NO_MS = 21 * 24 * 3600_000;

function descartado(): boolean {
  try {
    return Date.now() - Number(localStorage.getItem(CLAVE_NO) ?? 0) < ESPERA_NO_MS;
  } catch {
    return false;
  }
}

// El aviso de instalación va DESPUÉS de los de medición y ubicación (un aviso a la vez): espera a que la persona haya decidido ambos.
function avisosPrevios(): boolean {
  return /(?:^|;\s*)cg_med=/.test(document.cookie) && /(?:^|;\s*)cg_loc=/.test(document.cookie);
}

export function InstalarApp({ locale: localeProp, variante = "pildora" }: { locale: Locale; variante?: "pildora" | "mini" | "banda" | "aviso" }) {
  const actual = useSyncExternalStore(suscribir, estado, () => "no" as Estado);
  const [guiaAbierta, setGuiaAbierta] = useState(false);
  const [avisoVisible, setAvisoVisible] = useState(false);
  const ruta = usePathname();
  // El aviso se monta una sola vez para todo el portal, así que el idioma lo da la dirección.
  const locale: Locale = variante === "aviso" && (ruta === "/en" || ruta.startsWith("/en/")) ? "en" : localeProp;

  // Aviso flotante (solo en el celular, donde la cabecera no tiene sitio para el botón): aparece tras leer un rato y después
  // de los avisos de medición y de ubicación, y no vuelve a salir durante tres semanas si se descarta.
  useEffect(() => {
    if (variante !== "aviso" || actual === "no") return;
    // Dentro de la SuperApp de FEDEGÁN no tiene sentido ofrecer instalar el sitio.
    if (!window.matchMedia("(max-width: 767px)").matches || descartado() || enSuperApp()) return;
    let id: ReturnType<typeof setTimeout>;
    let intentos = 0;
    const probar = () => {
      if (avisosPrevios()) id = setTimeout(() => setAvisoVisible(true), 5000);
      else if (++intentos < 100) id = setTimeout(probar, 2500);
    };
    id = setTimeout(probar, 8000);
    return () => clearTimeout(id);
  }, [variante, actual]);

  if (actual === "no" || (variante === "aviso" && !avisoVisible)) return null;

  // Abre el cuadro del sistema (Android, Chrome, Edge) o la guía paso a paso (iPhone y iPad).
  async function instalar() {
    if (aviso) {
      const a = aviso;
      aviso = null; // el aviso solo se puede usar una vez
      notificar();
      await a.prompt();
      const { outcome } = await a.userChoice;
      if (outcome === "accepted") {
        instalada = true;
        notificar();
      }
      return;
    }
    setGuiaAbierta(true);
  }

  // «Ahora no» del aviso: se recuerda para no insistir.
  function noAhora() {
    try {
      localStorage.setItem(CLAVE_NO, String(Date.now()));
    } catch {
      /* sin almacenamiento: vuelve a salir en la próxima visita */
    }
    setAvisoVisible(false);
  }

  const texto = variante === "pildora" ? t(locale, "pwa.install") : t(locale, "pwa.installFull");
  const boton =
    variante === "mini" ? (
      <button
        type="button"
        onClick={instalar}
        aria-label={t(locale, "pwa.install")}
        title={t(locale, "pwa.install")}
        className="grid size-8 place-items-center rounded-full text-inherit transition hover:text-[var(--accent)] pointer-coarse:size-11"
      >
        <Download size={15} aria-hidden />
      </button>
    ) : variante === "pildora" ? (
      <button
        type="button"
        onClick={instalar}
        className="inline-flex min-h-8 items-center gap-1.5 rounded-full border border-[var(--border-strong)] px-3 text-[0.68rem] font-semibold uppercase tracking-[0.14em] text-[var(--accent)] transition hover:bg-[var(--accent)] hover:text-[var(--accent-fg)] pointer-coarse:min-h-11"
      >
        <Download size={13} aria-hidden /> {texto}
      </button>
    ) : (
      <button
        type="button"
        onClick={instalar}
        className="inline-flex min-h-12 shrink-0 items-center justify-center gap-2.5 rounded-full bg-[var(--accent)] px-6 text-sm font-semibold text-[var(--accent-fg)] transition hover:opacity-90"
      >
        <Download size={17} aria-hidden /> {texto}
      </button>
    );

  const contenido =
    variante === "banda" ? (
      <section aria-label={t(locale, "pwa.bandTitle")} className="cg-banda-instalar border-t border-[var(--border)] bg-[var(--bg)] text-[var(--fg)]">
        <div className="mx-auto flex max-w-7xl flex-col items-start gap-4 px-4 py-6 sm:flex-row sm:items-center sm:justify-between sm:px-6">
          <div className="flex items-start gap-4">
            <span className="grid size-12 shrink-0 place-items-center rounded-full border border-[var(--border-strong)] text-[var(--accent)]">
              <Smartphone size={22} aria-hidden />
            </span>
            <div>
              <p className="lx-display text-lg font-semibold leading-snug">{t(locale, "pwa.bandTitle")}</p>
              <p className="mt-1 max-w-xl text-sm leading-relaxed text-[var(--fg-muted)]">{t(locale, "pwa.bandText")}</p>
            </div>
          </div>
          {boton}
        </div>
      </section>
    ) : variante === "aviso" ? (
      // `cg-consent`: igual que los avisos de medición y ubicación, se oculta bajo un popup o el menú, y el toro se aparta para no taparlo.
      <div
        role="region"
        aria-label={t(locale, "pwa.avisoTitle")}
        className="cg-consent fixed inset-x-3 bottom-[calc(var(--cg-barra,0px)+0.5rem)] z-[89] mx-auto flex max-w-xl items-center gap-3 rounded-2xl border border-[#4a4234] bg-[#141210]/95 p-3 text-[#f7f4ee] shadow-2xl backdrop-blur"
      >
        <span className="grid size-10 shrink-0 place-items-center rounded-xl bg-[#a85a28]/25 text-[#d9a05b]">
          <Download size={20} aria-hidden />
        </span>
        <p className="min-w-0 flex-1 text-xs leading-snug text-[#d9d2c4]">
          <strong className="block text-sm text-[#f7f4ee]">{t(locale, "pwa.avisoTitle")}</strong>
          {t(locale, "pwa.avisoText")}
        </p>
        <div className="flex shrink-0 flex-col gap-1.5">
          <button type="button" onClick={() => void instalar()} className="min-h-10 rounded-full bg-[#a85a28] px-4 text-xs font-semibold text-white">
            {t(locale, "pwa.installShort")}
          </button>
          <button type="button" onClick={noAhora} className="min-h-9 rounded-full px-4 text-xs font-semibold text-[#d9d2c4]">
            {t(locale, "pwa.notNow")}
          </button>
        </div>
      </div>
    ) : (
      boton
    );

  return (
    <>
      {contenido}

      {actual === "ios" && (
        <Guia
          abierto={guiaAbierta}
          locale={locale}
          alCerrar={() => {
            setGuiaAbierta(false);
            if (variante === "aviso") setAvisoVisible(false);
          }}
        />
      )}
    </>
  );
}
