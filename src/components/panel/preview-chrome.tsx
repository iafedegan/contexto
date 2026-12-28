"use client";

import { useCallback, useEffect, useRef, useState, useMemo, useSyncExternalStore } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { Check, ChevronDown, GripHorizontal, Paintbrush, X } from "lucide-react";
import { publishHomeDraft, restoreHomeSnapshot, saveHomeDraft } from "@/app/panel/(app)/portada/actions";
import { ACCEPTED_KEY, ADS_EDIT_KEY, DRAFT_PING_KEY, ITEMS_EDIT_KEY, LAYOUT_EDIT_KEY, POPUP_EDIT_KEY, SECCIONES_KEY, type PortadaDraft } from "@/lib/portada-draft";
import { SeccionForm } from "@/components/panel/seccion-form";
import { TemplatePicker } from "@/components/panel/portada-controls";
import { PropiedadesCard, type Foco } from "@/components/panel/propiedades-card";
import { PublicarControles } from "@/components/panel/portada-publicar";
import type { Anterior } from "@/components/panel/portada-types";
import { REGIONS, type RegionId } from "@/lib/home-regions";
import { HOME_TEMPLATES } from "@/lib/home-layout";
import { PantallaEditada } from "@/components/panel/pantalla-editada";
import { conCambios, conEstiloEnPantalla, copiarDiseno, copiarEstilo, cssPorPantalla, estiloEnPantalla, layoutDePantalla, pantallaDeAncho } from "@/lib/pantallas";
import { SECTION_ELS, sectionElsCss } from "@/lib/section-els";
import type { HomeStyle, SectionElId } from "@/db/schema";
import { bloqueVisible, cleanupBlocks, enhanceBlocks, measureZone, type ZoneMapData } from "@/lib/block-tools";
import { installCanvasHints, type HintLabels } from "@/lib/canvas-hints";
import { countChanges, type ChangeLine } from "@/lib/portada-summary";
import type { ZoneStyle } from "@/db/schema";
import type { ZoneBundle } from "@/components/panel/block-style-editor";
import { SectionPanel } from "@/components/panel/section-panel";
import { AdsPanel } from "@/components/panel/ads-panel";
import { NotasLista } from "@/components/panel/notas-lista";
import type { SectionNode } from "@/components/panel/section-tree";
import { CintilloEditor } from "@/components/panel/cintillo-editor";
import { CarruselEditor, CarruselesExtra } from "@/components/panel/carrusel-editor";
import { resumenCarrusel } from "@/lib/carrusel";
import { PopupEditor } from "@/components/panel/popup-editor";
import { PartsEditor } from "@/components/panel/parts-editor";
import { resumenCintillo } from "@/lib/cintillo";
import type { PopupConfig } from "@/lib/popup-types";
import type { AdDraft, AdsZoneRow } from "@/components/panel/ads-zone-form";
import { recortar } from "@/lib/format";

/**
 * Marco de la pestaña «Vista previa»: barra con el estado y «Publicar cambios»
 * (igual que en el editor) y, debajo, la portada real (que llega como
 * `children`, renderizada en el servidor con el borrador aplicado). Se refresca
 * sola cuando el editor cambia algo en la otra pestaña. El formulario flotante
 * «Editar» es el mismo panel «Propiedades» del editor.
 */
// Hora actual para medir cuándo se editó por última vez (se llama desde manejadores y efectos, no al dibujar).
const ahora = () => Date.now();

export function PreviewChrome({
  changed,
  changes = [],
  anterior = null,
  hasDraft,
  draft,
  seccion = null,
  enNota = false,
  adsZones = [],
  sections = [],
  titles = {},
  canManagePauta = false,
  children,
}: {
  changed: boolean;
  /** Qué cambia al publicar (lista legible, calculada en el servidor). */
  changes?: ChangeLine[];
  /** Cómo está publicado ahora, para deshacer la publicación. */
  anterior?: Anterior | null;
  hasDraft: boolean;
  /** Borrador del editor: con él se habilita el formulario flotante. */
  draft?: PortadaDraft | null;
  /** Sección que se está viendo (null = la portada). */
  seccion?: { id: string; slug: string; name: string; description: string | null; sortOrder: number; articleCount: number } | null;
  /** Se está viendo una nota (no la portada ni una sección). */
  enNota?: boolean;
  /** Zonas de publicidad (para la pestaña Publicidad del formulario flotante). */
  adsZones?: AdsZoneRow[];
  canManagePauta?: boolean;
  /** Secciones del sitio (para «Menú y secciones» y para elegir una en el cintillo). */
  sections?: SectionNode[];
  /** Títulos de las notas por slug (para «Notas de la portada»). */
  titles?: Record<string, string>;
  children: React.ReactNode;
}) {
  const router = useRouter();
  const [layout, setLayout] = useState(draft?.layout ?? null);
  // En la vista previa la página ocupa la ventana: se edita la pantalla que corresponde a su ancho.
  const pantalla = useSyncExternalStore(
    (avisar) => {
      window.addEventListener("resize", avisar);
      return () => window.removeEventListener("resize", avisar);
    },
    () => pantallaDeAncho(window.innerWidth),
    () => "pc" as const,
  );
  const layoutVisible = useMemo(() => (layout ? layoutDePantalla(layout, pantalla) : null), [layout, pantalla]);
  const cssSeccion = layout ? cssPorPantalla(layout.sectionEls, (p) => layout.pantallas?.[p]?.sectionEls, (v) => sectionElsCss(v)) : "";
  const [panel, setPanel] = useState(false);
  const [region, setRegion] = useState<RegionId>("navbar");
  const [foco, setFoco] = useState<Foco>(null);
  const [flash, setFlash] = useState(0);
  const [secEl, setSecEl] = useState<SectionElId>(enNota ? "n-title" : "title");
  const [items, setItems] = useState<PortadaDraft["items"]>(draft?.items ?? []);
  const [adDrafts, setAdDrafts] = useState<Record<string, AdDraft>>(draft?.adDrafts ?? {});
  const adDraftsRef = useRef(adDrafts);
  const [popup, setPopup] = useState<PopupConfig | null>(draft?.popup ?? null);
  const popupRef = useRef(popup);
  const [selSlug, setSelSlug] = useState<string | null>(null);
  const [selTitle, setSelTitle] = useState("");
  const contentRef = useRef<HTMLDivElement>(null);
  const [zoneMap, setZoneMap] = useState<ZoneMapData | null>(null);
  const [zoneUp, setZoneUp] = useState(0);
  // Posición del formulario flotante: arrastrable y recordada entre visitas.
  const [pos, setPos] = useState<{ x: number; y: number } | null>(() => {
    if (typeof window === "undefined") return null;
    try {
      const v = JSON.parse(localStorage.getItem("cg:editor-flotante") ?? "null");
      if (v && typeof v.x === "number" && typeof v.y === "number") {
        return { x: Math.min(v.x, window.innerWidth - 80), y: Math.min(v.y, window.innerHeight - 60) };
      }
    } catch {
      /* sin almacenamiento */
    }
    return null;
  });
  const boxRef = useRef<HTMLDivElement>(null);
  // Empieza a arrastrar el panel de propiedades.
  function startDrag(e: React.PointerEvent) {
    const box = boxRef.current;
    if (!box) return;
    e.preventDefault();
    const r = box.getBoundingClientRect();
    const dx = e.clientX - r.left;
    const dy = e.clientY - r.top;
    let last = { x: r.left, y: r.top };
    // Mueve el panel durante el arrastre.
    const move = (ev: PointerEvent) => {
      last = {
        x: Math.max(0, Math.min(window.innerWidth - 120, ev.clientX - dx)),
        y: Math.max(0, Math.min(window.innerHeight - 60, ev.clientY - dy)),
      };
      setPos(last);
    };
    // Termina el arrastre.
    const up = () => {
      window.removeEventListener("pointermove", move);
      window.removeEventListener("pointerup", up);
      try {
        localStorage.setItem("cg:editor-flotante", JSON.stringify(last));
      } catch {
        /* sin almacenamiento */
      }
    };
    window.addEventListener("pointermove", move);
    window.addEventListener("pointerup", up);
  }
  const [msg, setMsg] = useState<{ ok: boolean; text: string; undo?: Anterior } | null>(null);
  const [saveState, setSaveState] = useState<"idle" | "saving" | "saved" | "error">("idle");
  const draftRef = useRef(draft);
  const layoutRef = useRef(layout);
  const itemsRef = useRef(items);
  useEffect(() => {
    // Publicar borra el borrador: se conserva el último para poder seguir editando sin recargar.
    if (draft) draftRef.current = draft;
  });
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null);
  // Cuándo se tocó algo por última vez aquí: el borrador que vuelve del servidor justo después no debe pisar lo que se está escribiendo.
  const editadoEn = useRef(0);

  // Cada ajuste se guarda en el borrador (y se avisa al editor) y la vista se refresca.
  function persist() {
    editadoEn.current = ahora();
    setSaveState("saving");
    if (timer.current) clearTimeout(timer.current);
    timer.current = setTimeout(async () => {
      timer.current = null;
      const base = draftRef.current;
      if (!base) return setSaveState("error");
      try {
        const res = await saveHomeDraft({ ...base, layout: layoutRef.current ?? base.layout, items: itemsRef.current, adDrafts: adDraftsRef.current, popup: popupRef.current ?? base.popup });
        if (!res.ok) return setSaveState("error");
        localStorage.setItem(LAYOUT_EDIT_KEY, JSON.stringify(layoutRef.current));
        localStorage.setItem(ITEMS_EDIT_KEY, JSON.stringify(itemsRef.current));
        localStorage.setItem(ADS_EDIT_KEY, JSON.stringify(adDraftsRef.current));
        localStorage.setItem(POPUP_EDIT_KEY, JSON.stringify(popupRef.current ?? base.popup));
        setSaveState("saved");
        router.refresh();
      } catch {
        setSaveState("error");
      }
    }, 600);
  }
  // Aplica un cambio de diseño hecho en la vista previa.
  function editVisual(cambio: Partial<NonNullable<typeof layout>>) {
    if (layoutRef.current) editLayout(conCambios(layoutRef.current, pantalla, cambio));
  }
  // Lleva lo visual de esta pantalla (diseño y estilo de las notas) a las otras dos.
  function copiarAOtrasPantallas() {
    if (layoutRef.current) {
      layoutRef.current = copiarDiseno(layoutRef.current, pantalla);
      setLayout(layoutRef.current);
    }
    itemsRef.current = itemsRef.current.map((i) => (i.homeStyle ? { ...i, homeStyle: copiarEstilo(i.homeStyle, pantalla) } : i));
    setItems(itemsRef.current);
    persist();
  }
  function editLayout(next: NonNullable<typeof layout>) {
    layoutRef.current = next;
    setLayout(next);
    persist();
  }
  // Aplica un cambio de anuncio hecho en la vista previa.
  function editAd(key: string, d: AdDraft) {
    adDraftsRef.current = { ...adDraftsRef.current, [key]: d };
    setAdDrafts(adDraftsRef.current);
    persist();
  }
  // Aplica un cambio de la ventana emergente hecho en la vista previa (se ve en la página si está activada).
  function editPopup(next: PopupConfig) {
    popupRef.current = next;
    setPopup(next);
    persist();
  }
  /** Cambia el estilo de un bloque (nota); `null` lo restablece. */
  function patchBlock(slug: string, partial: Partial<HomeStyle> | null) {
    const cur = itemsRef.current;
    // Aplica un estilo a una nota, solo en la pantalla que se está editando.
    const apply = (st: HomeStyle | null): HomeStyle | null => conEstiloEnPantalla(st, pantalla, partial);
    const next = cur.some((i) => i.slug === slug)
      ? cur.map((i) => (i.slug === slug ? { ...i, homeStyle: apply(i.homeStyle) } : i))
      : [...cur, { slug, homeStyle: apply(null) }];
    itemsRef.current = next;
    setItems(next);
    persist();
  }
  /** Cambia de sitio un bloque de la portada (índices de posición). */
  function moveBlock(from: number, to: number) {
    const next = itemsRef.current.slice();
    if (from < 0 || from >= next.length || to < 0 || to >= next.length) return;
    const [row] = next.splice(from, 1);
    next.splice(to, 0, row);
    itemsRef.current = next;
    setItems(next);
    persist();
  }

  // Si el editor cambia el diseño en la otra pestaña, el formulario lo refleja.
  useEffect(() => {
    if (!timer.current && draft && ahora() - editadoEn.current > 5000) {
      layoutRef.current = draft.layout;
      itemsRef.current = draft.items;
      adDraftsRef.current = draft.adDrafts;
      popupRef.current = draft.popup;
      setLayout(draft.layout);
      setItems(draft.items);
      setAdDrafts(draft.adDrafts);
      setPopup(draft.popup);
    }
  }, [draft]);

  // Mapa de la zona del bloque elegido (se mide tras cada refresco).
  useEffect(() => {
    const id = setTimeout(() => {
      const root = contentRef.current;
      if (!root || !selSlug || !/^[\w-]+$/.test(selSlug)) return setZoneMap(null);
      const el = bloqueVisible(root, selSlug);
      setZoneMap(el ? measureZone(el, zoneUp) : null);
    }, 900);
    return () => clearTimeout(id);
  }, [selSlug, children, zoneUp]);

  // Cambia el estilo de una zona.
  function setZone(key: string, z: ZoneStyle | undefined) {
    if (!layoutVisible) return;
    const zones = { ...(layoutVisible.zones ?? {}) };
    if (z && Object.keys(z).length) zones[key] = z;
    else delete zones[key];
    editVisual({ zones });
  }
  // Reúne los datos de las zonas.
  const zoneBundle = (): ZoneBundle => ({
    map: zoneMap,
    style: zoneMap?.key ? layoutVisible?.zones?.[zoneMap.key] : undefined,
    selectedSlug: selSlug,
    level: zoneUp,
    onLevel: setZoneUp,
    // setZone solo se ejecuta en un manejador de eventos (usa refs), no al renderizar.
    // eslint-disable-next-line react-hooks/refs
    onChange: (z) => zoneMap?.key && setZone(zoneMap.key, z),
    onSelect: (it) => {
      if (!it.slug) return;
      setSelSlug(it.slug);
      setSelTitle(it.label || it.slug);
      setFoco("nota");
    },
    onMoveBlock: (it, cell) => {
      if (!it.slug) return;
      // Solo se ejecuta en un manejador de eventos (usa refs), no al renderizar.
      // eslint-disable-next-line react-hooks/refs
      patchBlock(it.slug, { colStart: cell.col, rowStart: cell.row });
      setSelSlug(it.slug);
      setSelTitle(it.label || it.slug);
    },
  });

  // Asas de tamaño y arrastre sobre los bloques reales de la página.
  useEffect(() => {
    const root = contentRef.current;
    if (!root || !panel) return;
    const id = setTimeout(() => {
      enhanceBlocks(document, root, {
        onResize: (slug, patch) => {
          patchBlock(slug, patch);
          setSelSlug(slug);
        },
        onMove: (from, to) => moveBlock(from, to),
      });
    }, 400);
    return () => {
      clearTimeout(id);
      cleanupBlocks(root);
    };
    // patchBlock y moveBlock solo usan refs: no hace falta reinstalar por ellas.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [children, panel]);

  // Pistas al pasar el ratón: qué es cada parte y que se puede editar con un clic.
  useEffect(() => {
    // Título del elemento que coincide con un selector.
    const titulo = (sel: string) => document.querySelector(sel)?.querySelector("h1,h2,h3")?.textContent?.trim() ?? "";
    const labels: HintLabels = {
      region: (id) => (id === "encabezado" ? "Encabezado de la sección" : (REGIONS.find((r) => r.id === id)?.label ?? null)),
      piece: (id) => SECTION_ELS.find((x) => x.id === id)?.label ?? null,
      card: (i) => {
        const t = titulo(`[data-card-index="${i}"]`);
        return t ? `Nota ${i + 1} · ${recortar(t, 38)}` : `Nota ${i + 1}`;
      },
      note: (slug) => {
        if (!/^[\w-]+$/.test(slug)) return null;
        const t = titulo(`[data-bs-root="${slug}"]`);
        return t ? `Nota · ${recortar(t, 38)}` : "Nota";
      },
    };
    // Tras la hidratación: tocar el DOM antes provocaría errores.
    let limpiar: (() => void) | null = null;
    const id = setTimeout(() => {
      limpiar = installCanvasHints(document, labels, "clic para editar · doble clic para abrir la nota", 56);
    }, 1500);
    return () => {
      clearTimeout(id);
      limpiar?.();
    };
  }, []);

  useEffect(() => {
    // Reacciona a los cambios del editor en otra pestaña.
    const onStorage = (e: StorageEvent) => {
      if (e.key === DRAFT_PING_KEY) router.refresh();
    };
    window.addEventListener("storage", onStorage);
    return () => window.removeEventListener("storage", onStorage);
  }, [router]);

  // ---------------------------------------------------------------- Publicar
  const count = countChanges(changes);
  const prevRef = useRef<Anterior | null>(anterior);
  useEffect(() => {
    prevRef.current = anterior;
  });

  const publicar = useCallback(async (): Promise<{ ok: boolean; message?: string }> => {
    const previo = prevRef.current;
    const res = await publishHomeDraft();
    if (!res.ok) return { ok: false, message: res.message };
    try {
      localStorage.setItem(ACCEPTED_KEY, String(Date.now()));
    } catch {
      /* el editor se recargará a mano */
    }
    setMsg({ ok: true, text: "Publicado en el sitio ✓", undo: previo ?? undefined });
    router.refresh();
    return { ok: true };
  }, [router]);

  // Revierte la última publicación.
  async function deshacer(prev: Anterior) {
    try {
      const res = await restoreHomeSnapshot(prev);
      setMsg({ ok: res.ok, text: res.ok ? "Se volvió a la versión anterior del sitio ✓" : res.message });
      if (res.ok) {
        try {
          localStorage.setItem(ACCEPTED_KEY, String(Date.now()));
        } catch {
          /* sin almacenamiento */
        }
        router.refresh();
      }
    } catch {
      setMsg({ ok: false, text: "No se pudo deshacer la publicación. Inténtalo otra vez." });
    }
  }

  // Elige el tipo de elemento que se edita.
  function elegir(kind: Foco) {
    setFoco(kind);
    setFlash((n) => n + 1);
    setPanel(true);
  }

  // Elige una nota desde la lista del panel: se marca en la página y se lleva a la vista.
  function elegirNota(i: number) {
    const it = items[i];
    if (!it) return;
    setSelSlug(it.slug);
    setSelTitle(titles[it.slug] ?? it.slug);
    setRegion("body");
    elegir("nota");
    if (contentRef.current && /^[\w-]+$/.test(it.slug)) bloqueVisible(contentRef.current, it.slug)?.scrollIntoView({ block: "center", behavior: "smooth" });
  }
  const estiladas = items.filter((i) => i.homeStyle).length;
  const anunciosActivos = Object.values(adDrafts).filter((d) => d.active).length;

  const nota =
    selSlug !== null
      ? { index: items.findIndex((i) => i.slug === selSlug), title: selTitle || selSlug, style: estiloEnPantalla(items.find((i) => i.slug === selSlug)?.homeStyle, pantalla) }
      : null;

  return (
    <div className="fixed inset-0 z-[200] bg-white">
      <div
        data-theme="panel-ui"
        className="absolute inset-x-0 top-0 z-[140] flex h-14 items-center gap-3 border-b border-[var(--border)] bg-[var(--bg)] px-4 text-[var(--fg)] shadow-md"
      >
        <span className="rounded-full bg-[var(--accent)] px-2.5 py-1 text-[0.72rem] font-bold uppercase tracking-wider text-white">
          Vista previa
        </span>
        <p className="hidden min-w-0 flex-1 truncate text-xs text-[var(--fg-muted)] lg:block">
          {changed
            ? "Esta es la portada real con tus cambios sin publicar: así se verá en el sitio. Se actualiza sola al editar."
            : hasDraft
              ? "Sin cambios pendientes: esto es exactamente lo que está publicado."
              : "Abre el editor y cambia algo para verlo aquí antes de publicar."}
        </p>
        {!hasDraft && !layout && (
          <Link href="/panel/portada" className="inline-flex h-9 shrink-0 items-center rounded-full bg-[var(--accent)] px-3.5 text-xs font-semibold text-[var(--accent-fg)]">
            Abrir el editor
          </Link>
        )}
        <span className="flex-1 lg:hidden" />

        {msg && (
          <span className={`flex items-center gap-2 text-xs font-semibold ${msg.ok ? "text-[#15803d]" : "text-[var(--danger,#b4442e)]"}`} role="status">
            {msg.ok && <Check size={14} />} {msg.text}
            {msg.undo && (
              <button type="button" onClick={() => void deshacer(msg.undo!)} className="rounded-full border border-[var(--border-strong)] px-2.5 py-1 text-[var(--fg)] hover:border-[var(--accent)]">
                Deshacer
              </button>
            )}
            <a href="/" target="_blank" rel="noreferrer" className="rounded-full border border-[var(--border-strong)] px-2.5 py-1 text-[var(--fg)] hover:border-[var(--accent)]">
              Ver en el sitio
            </a>
          </span>
        )}

        <PublicarControles changes={changes} count={count} onPublish={publicar} deshacible={!!anterior} />
        <button
          type="button"
          onClick={() => window.close()}
          title="Cierra esta pestaña (lo que tengas sin publicar queda como borrador)"
          className="inline-flex h-9 items-center gap-1.5 rounded-full border border-[var(--border-strong)] px-3.5 text-xs font-semibold transition hover:border-[var(--accent)]"
        >
          <X size={13} /> Cerrar
        </button>
      </div>

      {/* Scroll propio: la cabecera pegajosa de la portada queda bajo la barra. */}
      {selSlug && /^[\w-]+$/.test(selSlug) && (
        <style>{`[data-bslug="${selSlug}"],[data-bs-root="${selSlug}"]:not([data-bslug] *){outline:3px solid #84a21f!important;outline-offset:2px}`}</style>
      )}
      {/* Los ajustes de piezas se ven al instante (el servidor los repinta después de guardar el borrador). */}
      {cssSeccion && <style>{cssSeccion}</style>}
      <div
        ref={contentRef}
        className="absolute inset-x-0 bottom-0 top-14 overflow-y-auto"
        onDoubleClickCapture={(e) => {
          // Doble clic sobre una nota: lleva a la nota (en esta misma pestaña, para que no la capture la app instalada). Un solo clic edita.
          const el = e.target as HTMLElement;
          const enlace = el.closest("a") ?? el.closest("[data-bslug],[data-bs-root]")?.querySelector("a[href]");
          const href = enlace?.getAttribute("href");
          if (!href || href.startsWith("#")) return;
          e.preventDefault();
          // Sigue dentro de la vista previa: la nota se abre con el marco y el panel de estilos, no en el sitio público.
          const slug = el.closest("[data-bslug],[data-bs-root]")?.getAttribute("data-bslug") ?? el.closest("[data-bslug],[data-bs-root]")?.getAttribute("data-bs-root");
          const url = new URL(href, window.location.origin);
          if (url.origin !== window.location.origin) return;
          router.push(slug ? `/panel/portada?vista=1&nota=${encodeURIComponent(slug)}` : `/panel/portada?vista=1&ruta=${encodeURIComponent(url.pathname)}`);
        }}
        onClickCapture={(e) => {
          // Los enlaces de la vista previa no navegan: llevarían a la página publicada.
          const el = e.target as HTMLElement;
          const link = el.closest("a");
          if (link) {
            e.preventDefault();
            const url = new URL(link.href, "https://x.invalid");
            const sec = url.pathname.match(/^\/(?:en\/)?categoria\/([^/]+)\/?$/);
            if (sec && !el.closest("[data-bslug],[data-bs-root]")) {
              router.push(`/panel/portada?vista=1&seccion=${sec[1]}`);
              return;
            }
            // Desde una sección, el enlace al inicio vuelve a la portada. En la portada es solo
            // otra parte que se puede elegir (no navega: el clic selecciona la parte).
            if ((seccion || enNota) && (url.pathname === "/" || url.pathname === "/en") && !el.closest("[data-bslug],[data-bs-root]")) {
              router.push("/panel/portada?vista=1");
              return;
            }
          }
          const piece = el.closest("[data-el]")?.getAttribute("data-el") as SectionElId | null;
          if (piece) {
            setSecEl(piece);
            setRegion("encabezado");
            elegir("parte");
            return;
          }
          const blockEl = el.closest<HTMLElement>("[data-bslug],[data-bs-root]");
          const slug = blockEl?.getAttribute("data-bslug") ?? blockEl?.getAttribute("data-bs-root");
          if (slug) {
            setSelSlug(slug);
            setSelTitle(blockEl?.querySelector("h1,h2,h3")?.textContent?.trim() ?? slug);
            setRegion("body");
            elegir("nota");
            return;
          }
          const r = el.closest("[data-region]")?.getAttribute("data-region") as RegionId | null;
          if (r && (!(seccion || enNota) || r === "encabezado" || r === "body")) {
            setRegion(r);
            elegir("parte");
          }
        }}
      >
        {children}
      </div>

      {layout && (
        <div
          ref={boxRef}
          suppressHydrationWarning
          data-theme="panel-ui"
          style={pos ? { left: pos.x, top: pos.y, maxHeight: `calc(100dvh - ${pos.y}px - 1rem)` } : undefined}
          className={`fixed z-[130] flex w-[22rem] max-w-[calc(100vw-2rem)] flex-col items-end gap-2 text-[var(--fg)] ${pos ? "" : "bottom-4 right-4 max-h-[calc(100dvh-6rem)]"}`}
        >
          {panel && (
            <div id="editor-flotante" className="flex w-full flex-col gap-3 overflow-y-auto rounded-[var(--radius-lg)] border border-[var(--border)] bg-[var(--bg)] p-4 shadow-2xl">
              <div
                onPointerDown={startDrag}
                title="Arrastra para mover el panel"
                className="sticky -top-4 z-10 -mx-4 -mt-4 flex cursor-grab touch-none select-none items-center gap-2 rounded-t-[var(--radius-lg)] bg-[var(--surface-2)] px-4 py-2 active:cursor-grabbing"
              >
                <GripHorizontal size={14} className="text-[var(--fg-muted)]" />
                <p className="text-[0.72rem] font-semibold uppercase tracking-[0.16em] text-[var(--fg-muted)]">
                  {seccion ? `Editar sección · ${seccion.name}` : enNota ? "Editar esta nota" : "Editar esta página"}
                </p>
              </div>

              <PantallaEditada pantalla={pantalla} onCopiar={copiarAOtrasPantallas} porVentana />

              {enNota && (
                <button type="button" onClick={() => router.push("/panel/portada?vista=1")} className="self-start text-xs font-semibold text-[var(--accent)]">
                  ← Volver a la portada
                </button>
              )}

              {seccion && (
                <div>
                  <button type="button" onClick={() => router.push("/panel/portada?vista=1")} className="mb-3 text-xs font-semibold text-[var(--accent)]">
                    ← Volver a la portada
                  </button>
                  <SeccionForm
                    key={`${seccion.id}:${seccion.sortOrder}`}
                    {...seccion}
                    onSaved={() => {
                      try {
                        localStorage.setItem(SECCIONES_KEY, String(Date.now()));
                      } catch {
                        /* sin almacenamiento */
                      }
                      router.refresh();
                    }}
                  />
                </div>
              )}

              {seccion || enNota ? (
                <SectionPanel
                  layout={layoutVisible ?? layout}
                  onChange={editVisual}
                  region={region}
                  onRegion={setRegion}
                  el={secEl}
                  onEl={setSecEl}
                  nota={enNota}
                  ads={{ zones: adsZones, canManage: canManagePauta, drafts: adDrafts, onDraft: editAd }}
                  block={
                    selSlug
                      ? {
                          title: selTitle,
                          style: estiloEnPantalla(items.find((i) => i.slug === selSlug)?.homeStyle, pantalla),
                          onChange: (p) => patchBlock(selSlug, p),
                          onClear: () => patchBlock(selSlug, null),
                          zone: zoneBundle(),
                        }
                      : null
                  }
                />
              ) : (
                <>
                  <PropiedadesCard
                    foco={foco}
                    onFoco={elegir}
                    region={region}
                    onRegion={setRegion}
                    layout={layoutVisible ?? layout}
                    pantalla={pantalla}
                    onRegions={(regions) => editVisual({ regions })}
                    onTextos={(textos) => editLayout({ ...layout, textos: textos ?? {} })}
                    onMenu={(menuNav) => editVisual({ menuNav: menuNav ?? {} })}
                    secciones={sections.filter((x) => !x.parentId).map((x) => ({ slug: x.slug, name: x.name }))}
                    nota={nota}
                    onNotaChange={(p) => selSlug && patchBlock(selSlug, p)}
                    onNotaClear={() => selSlug && patchBlock(selSlug, null)}
                    zone={zoneBundle()}
                    onClose={() => {
                      setFoco(null);
                      setSelSlug(null);
                    }}
                    flash={flash}
                  />
                  <Bloque titulo="Plantilla" resumen={plantillaActiva(layout)}>
                    <TemplatePicker layout={layout} onPick={(config) => editLayout({ ...layout, ...config, parts: {}, pantallas: {}, sectionFilters: layout.sectionFilters })} compacto />
                    {/* Ancho de la columna de la nota principal (plantilla «Esmeralda Real», pantallas anchas). */}
                    <div className="mt-3 rounded-[var(--radius)] border border-[var(--border)] p-3">
                      <p className="text-sm font-semibold">Ancho de la nota principal</p>
                      <p className="mb-2 text-xs text-[var(--fg-muted)]">Cuánto ocupa la nota grande y sus tarjetas frente a «Lo último». Solo en pantallas anchas.</p>
                      <div className="flex flex-wrap gap-1.5">
                        {([["normal", "Normal"], ["ancha", "Ancha"], ["muyAncha", "Muy ancha"]] as const).map(([valor, nombre]) => (
                          <button
                            key={valor}
                            type="button"
                            aria-pressed={(layout.anchoPrincipal ?? "ancha") === valor}
                            onClick={() => editLayout({ ...layout, anchoPrincipal: valor })}
                            className={`rounded-full border px-3 py-1.5 text-xs font-semibold transition ${(layout.anchoPrincipal ?? "ancha") === valor ? "border-[var(--accent)] bg-[var(--accent)] !text-white" : "border-[var(--border)] hover:border-[var(--accent)]"}`}
                          >
                            {nombre}
                          </button>
                        ))}
                      </div>
                    </div>
                    {/* Encender o apagar la «Columna destacada» (el recuadro arriba de «Lo más leído»): apagada, las notas se reacomodan. */}
                    <div className="mt-3 flex items-start justify-between gap-3 rounded-[var(--radius)] border border-[var(--border)] p-3">
                      <div>
                        <p className="text-sm font-semibold">Columna destacada</p>
                        <p className="text-xs text-[var(--fg-muted)]">El recuadro de la columna de opinión arriba de «Lo más leído». Apagada, no sale y las notas se reacomodan.</p>
                      </div>
                      <button
                        type="button"
                        role="switch"
                        aria-checked={layout.columnaDestacada !== false}
                        aria-label="Columna destacada"
                        onClick={() => editLayout({ ...layout, columnaDestacada: layout.columnaDestacada === false })}
                        className={`relative mt-0.5 h-6 w-11 shrink-0 rounded-full transition ${layout.columnaDestacada !== false ? "bg-[var(--accent)]" : "bg-[var(--border-strong)]"}`}
                      >
                        <span className={`absolute top-0.5 size-5 rounded-full bg-white shadow transition-all ${layout.columnaDestacada !== false ? "left-[1.375rem]" : "left-0.5"}`} />
                      </button>
                    </div>
                    {/* Crear plantilla desde cero, dentro del mismo bloque. */}
                    <details className="mt-3 rounded-[var(--radius)] border border-[var(--border)]">
                      <summary className="cursor-pointer px-3 py-2.5 text-sm font-semibold">Crear una plantilla desde cero</summary>
                      <div className="border-t border-[var(--border)] p-3">
                        <PartsEditor layout={layout} onChange={(partial) => editLayout({ ...layout, ...partial })} />
                      </div>
                    </details>
                  </Bloque>
                  <Bloque titulo="Notas de la portada" resumen={`${items.length} notas · ${estiladas} con estilo propio`}>
                    <NotasLista
                      items={items.map((i) => ({ ...i, title: titles[i.slug] ?? i.slug }))}
                      selected={selSlug ? items.findIndex((i) => i.slug === selSlug) : null}
                      onSelect={elegirNota}
                      onMove={moveBlock}
                    />
                  </Bloque>
                  <Bloque titulo="Carrusel de notas" resumen={layout.carrusel?.activo ? `Activado · ${resumenCarrusel(layout.carrusel)}` : "Apagado"}>
                    <CarruselEditor value={layout.carrusel} onChange={(carrusel) => editLayout({ ...layout, carrusel })} secciones={sections.map((n) => ({ slug: n.slug, name: n.name }))} />
                    <CarruselesExtra value={layout.carruseles} onChange={(carruseles) => editLayout({ ...layout, carruseles })} secciones={sections.map((n) => ({ slug: n.slug, name: n.name }))} />
                  </Bloque>
                  <Bloque titulo="Cintillo de titulares" resumen={layout.ticker?.activo === false ? "Apagado" : `Activado · ${resumenCintillo(layout.ticker)}`}>
                    <CintilloEditor value={layout.ticker} onChange={(ticker) => editLayout({ ...layout, ticker })} secciones={sections.map((n) => ({ slug: n.slug, name: n.name }))} />
                  </Bloque>
                  <Bloque titulo="Publicidad" resumen={anunciosActivos ? `${anunciosActivos} ${anunciosActivos === 1 ? "anuncio activo" : "anuncios activos"}` : "Sin anuncios activos"}>
                    <AdsPanel layout={layout} zones={adsZones} canManage={canManagePauta} drafts={adDrafts} onDraft={editAd} />
                  </Bloque>
                  {popup && (
                    <Bloque titulo="Ventana emergente" resumen={popup.enabled ? `Activada · ${popup.layout === "modal" ? "ventana centrada" : popup.layout === "banner" ? "franja inferior" : "esquina"}` : "Apagada"}>
                      {/* En la vista previa la ventana se ve sola en la página cuando está activada. */}
                      <PopupEditor value={popup} onChange={editPopup} />
                    </Bloque>
                  )}
                </>
              )}

              <p role="status" className={`text-xs font-semibold ${saveState === "error" ? "text-[#9a2f22]" : "text-[var(--accent)]"}`}>
                {saveState === "saving" && "Guardando en el borrador…"}
                {saveState === "saved" && "Guardado en el borrador ✓ (se ve en la página)"}
                {saveState === "error" && "No se pudo guardar el cambio. Recarga la vista previa desde el editor y vuelve a intentarlo."}
              </p>
              <p className="text-xs text-[var(--fg-muted)]">Haz clic en una parte de la página para elegirla. Los cambios quedan en el borrador; se publican con «Publicar cambios».</p>
            </div>
          )}
          <button
            type="button"
            onClick={() => setPanel((v) => !v)}
            className="inline-flex items-center gap-1.5 rounded-full bg-[var(--accent)] px-4 py-2.5 text-xs font-semibold text-[var(--accent-fg)] shadow-lg"
          >
            <Paintbrush size={14} /> {panel ? "Cerrar editor" : "Editar"}
          </button>
        </div>
      )}
    </div>
  );
}

// Nombre de la plantilla elegida, para verlo con el bloque cerrado.
function plantillaActiva(layout: NonNullable<PortadaDraft["layout"]>): string {
  const t = HOME_TEMPLATES.find((x) => x.id === layout.templateId);
  return t ? `${t.name} · activa` : "Disposición personalizada";
}

/** Bloque plegable del editor flotante: título, una línea con el estado actual y, al pulsarlo, sus controles. Arranca cerrado. */
function Bloque({ titulo, resumen, children }: { titulo: string; resumen?: string; children: React.ReactNode }) {
  return (
    <details className="group rounded-[var(--radius)] border border-[var(--border)]">
      <summary className="flex cursor-pointer list-none items-center gap-2 px-3 py-2.5">
        <span className="min-w-0 flex-1">
          <span className="block text-sm font-semibold">{titulo}</span>
          {resumen && <span className="mt-0.5 block truncate text-xs font-normal text-[var(--fg-muted)]">{resumen}</span>}
        </span>
        <ChevronDown size={14} aria-hidden className="shrink-0 text-[var(--fg-muted)] transition-transform group-open:rotate-180" />
      </summary>
      <div className="border-t border-[var(--border)] p-3">{children}</div>
    </details>
  );
}
