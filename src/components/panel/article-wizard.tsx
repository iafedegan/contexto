"use client";

/**
 * Asistente de redacción paso a paso (manual y con IA): título, resumen, documento, palabras clave (sugeridas del documento), imagen, gráfica, sección, buscadores, envío y vista
 * previa. Guarda el borrador solo mientras se escribe, muestra el SEO en vivo y reúne las acciones finales (guardar, enviar, programar y publicar).
 */

import { extraerPalabrasClave } from "@/lib/palabras-clave";
import { useEffect, useMemo, useRef, useState, useTransition } from "react";
import { createPortal } from "react-dom";
import { ComentariosNota } from "@/components/panel/comentarios-nota";
import { ComentarSeleccion, EVENTO_COMENTAR } from "@/components/panel/comentar-seleccion";
import { DEPARTAMENTOS_FILTRO, REGIONES_COLOMBIA, departamentoPorSlug } from "@/lib/regiones-colombia";
import Link from "next/link";
import {
  ArrowLeft,
  ArrowRight,
  AreaChart,
  BarChart3,
  BarChartHorizontal,
  BarChart4,
  Donut,
  LineChart,
  PieChart,
  Wand2,
  CalendarClock,
  Check,
  Eye,
  ImagePlus,
  Images,
  Loader2,
  RotateCcw,
  Save,
  Send,
  Brush,
  Maximize2,
  Megaphone, Radio,
  Zap,
  MessageSquare,
  Minimize2,
  PenLine,
  Plus,
  Sparkles,
  Trash2,
  X, GitCompareArrows, History, FileSpreadsheet, RefreshCw } from "lucide-react";
import { UnpublishArticleButton } from "@/components/panel/unpublish-article-button";
import { autosaveDraft, cancelarEnvio, crearAutor, devolverNota, saveArticle, soltarNota } from "@/app/panel/(app)/articulos/actions";
import { aWebpEnNavegador, subirMedia } from "./subir-media";
import { portadaAuto } from "./ajustar-imagen";
import { creditoFotoValido, FORMATO_CREDITO, ORIGENES_CREDITO } from "@/lib/credito-foto";
import { PedirImagen } from "./pedir-imagen";
import { etiquetaRol, PROPOSITOS, textoProposito } from "@/lib/notas-asignadas-reglas";
import { RecorridoNota } from "@/components/panel/recorrido-nota";
import { leerHoja } from "@/lib/leer-hoja";
import { ControlCambios } from "@/components/panel/control-cambios";
import {
  generateArticleDraft,
  regenerateDraftPart,
  suggestTitlesAndContexts,
  suggestTopicIdeas,
  autollenarPreguntas,
  searchNewsAbout,
  generateCoverImage,
  generarPortadaConFotos,
  transcribirEntrevista,
  crearSubidaAudio,
  transcribirEntrevistaSubida,
  leerDocumento,
  leerEnlaces,
  type TopicIdea,
  type NewsItem,
  generateChart,
  graficaDesdeTabla,
  type ChartResult,
  type DraftPart,
  type TitleContextOptions,
} from "@/app/panel/(app)/articulos/ai-actions";
import { EditorCuerpo, expandirGraficas } from "@/components/panel/editor-cuerpo";
import { SectionTree } from "@/components/panel/section-picker";
import { Carrusel, filasListas, useAltoVentana } from "@/components/panel/carrusel";
import { textoDeSegmentos, type Material, type Participante, type Segmento } from "@/lib/material-types";
import { participantesListos, SegmentosEditor } from "@/components/panel/entrevista-editor";
import { SiteArticlePreview, type SitePreviewChrome } from "@/components/panel/site-article-preview";
import { briefParaPrompt, type BriefSeccion } from "@/lib/consejo/plan";
import { QuitarProgramacion } from "@/components/panel/quitar-programacion";
import { DireccionNota } from "@/components/panel/direccion-nota";
import { FechaPublicacion } from "@/components/panel/fecha-publicacion";
import { FuenteCards, MAX_DOCUMENTOS, PantallaDocumentos, PantallaEnlaces, PantallaEntrevista, PantallaIdeas, PantallaNoticias, type Fuente } from "@/components/panel/wizard-fuentes";
import { WizardStepper } from "@/components/panel/wizard-stepper";
import { BotonVoz } from "@/components/panel/boton-voz";
import { SelectorBiblioteca } from "@/components/panel/selector-biblioteca";
import { PanelRelacionadas } from "@/components/panel/panel-relacionadas";
import { TarjetaEstilo, type EstadoEstilo } from "@/components/panel/tarjeta-estilo";
import { TarjetaModelo } from "@/components/panel/tarjeta-modelo";
import { duracionWav, esVideo, ExtraerAudioError, extraerAudioDeVideo, partirWav } from "@/lib/audio-extract";
import { aplicarTipo, encodeSpec, renderChartSvg, TIPOS_GRAFICA, type ChartSpec, type TipoGrafica } from "@/lib/chart-svg";
import { InteractiveChart } from "@/components/interactive-chart";
import { auditArticle, SEO_MINIMO_PUBLICAR, scoreLabel, type AuditItem, type AuditResult } from "@/lib/seo-audit";
import { ESTADO_LABEL as STATUS_LABEL } from "@/lib/estados";
import { esSeccionDeOpinion } from "@/lib/ubicacion-nota";

// Opción de un selector: id y nombre.
type Option = { id: string; name: string };

// Datos iniciales de la nota que abre el asistente.
export type WizardInitial = {
  id: string;
  title: string;
  excerpt: string;
  body: string;
  tags: string[];
  categoryId: string | null;
  region?: string | null;
  depto?: string | null;
  /** Direcciones de las otras secciones donde también aparece la nota. */
  otras?: string[];
  authorId: string | null;
  coverImageUrl: string | null;
  coverImageAlt: string | null;
  coverImageCaption?: string | null;
  metaTitle: string | null;
  metaDescription: string | null;
  isBreaking?: boolean;
  isSponsored?: boolean;
  isLive?: boolean;
  /** Lugar fijado en la portada del sitio (0 = principal, 1 = segunda), si lo hay. */
  homePosition?: number | null;
};

// Pasos del asistente en modo manual.
const STEPS_MANUAL = [
  { key: "titulo", label: "Título" },
  { key: "resumen", label: "Resumen" },
  // Primero el documento y luego las palabras clave: así se sugieren a partir del texto ya escrito.
  { key: "documento", label: "Documento" },
  { key: "claves", label: "Palabras clave" },
  { key: "portada", label: "Imagen" },
  { key: "grafica", label: "Gráfica" },
  { key: "seccion", label: "Sección" },
  { key: "seo", label: "Buscadores" },
  { key: "enviar", label: "Enviar" },
  { key: "vista", label: "Vista previa" },
] as const;

// Identificador de un paso del asistente.
type StepKey = (typeof STEPS_MANUAL)[number]["key"] | "tema";

// Con IA el primer paso pide título y contexto; el resto es igual, pero ya
// viene prellenado por el borrador para que el redactor lo revise.
const STEPS_IA: { key: StepKey; label: string }[] = [
  { key: "tema", label: "Título y contexto" },
  ...STEPS_MANUAL.slice(1),
];

/** Creación manual de un artículo, una pantalla por paso, con vista previa final. */
export function ArticleWizard({
  categories,
  authors,
  miAutorId = null,
  mode = "manual",
  initial,
  pieza,
  startStep,
  site,
  status,
  canPublish = false,
  canPortada = false,
  esColumnaDestacada = false,
  portadaVencida = false,
  estilo = "sin",
  estiloInfo = null,
  escritores = [],
  savedAs,
  programadaPara,
  comentariosNuevos = 0,
  modelosEditor,
  esAdmin = false,
  editores = [],
  puedeEnviarEditor = false,
  envioLibre = false,
  enviadoA = null,
  miUsuarioId = null,
}: {
  categories: (Option & { parentId?: string | null; slug?: string })[];
  authors: Option[];
  /** Ficha de autor de la persona con sesión iniciada: es siempre la firma de la nota. */
  miAutorId?: string | null;
  mode?: "manual" | "ia";
  /** Artículo ya guardado que se reabre en el asistente. */
  initial?: WizardInitial;
  /** Tarea del consejo de redacción que se escribe: trae el tema y la sección; la nota queda enlazada a su pieza. */
  pieza?: { id: string; tema: string; categoryId: string | null; brief?: BriefSeccion };
  /** Paso por el que se abre (clave de STEPS). */
  startStep?: string;
  /** Cabecera, pie y tema del sitio para la vista previa de escritorio. */
  site?: SitePreviewChrome;
  /** Estado editorial del artículo reabierto. */
  status?: string;
  /** Editor o administrador: puede publicar directamente. */
  canPublish?: boolean;
  /** Puede ubicar notas en la portada del sitio (permiso «portada»). */
  canPortada?: boolean;
  /** Esta nota es hoy la «Columna destacada» de la portada. */
  esColumnaDestacada?: boolean;
  /** La nota se publicó hace más de 3 días: ya no puede ir de principal ni segunda (la portada no lo respetaría). */
  portadaVencida?: boolean;
  /** Estilo de escritura de la persona: «activo» (la IA lo usa), «apagado» (lo tiene pero lo desactivó) o «sin» (aún no lo carga). */
  estilo?: EstadoEstilo;
  /** Datos del diagnóstico de estilo (fecha, notas, palabras) para el aviso del paso 1. */
  estiloInfo?: { generadoEn: string; muestras: number; palabras: number } | null;
  /** Escritores cuyo estilo puede imitar la IA en esta nota (con diagnóstico y activos). */
  escritores?: { id: string; nombre: string; propio: boolean }[];
  /** Modelos de IA que un administrador habilitó para redactar (con el predeterminado). Con más de uno, quien crea la nota elige cuál usar. */
  /** La persona es administradora: puede habilitar más modelos (se lo dice la tarjeta del modelo). */
  esAdmin?: boolean;
  modelosEditor?: { modelos: { ref: string; etiqueta: string }[]; predeterminado: string | null; inicial: string | null; sinClave: string[] };
  /** Resultado del último guardado (?guardado=…), para confirmarlo. */
  savedAs?: string;
  /** Fecha y hora (ISO) en que saldrá la nota, si está programada. */
  programadaPara?: string;
  /** Comentarios de la revisión que la persona todavía no ha leído. */
  comentariosNuevos?: number;
  /** Personas activas a las que se puede enviar la nota (un redactor, solo editores; un editor o administrador, todas). */
  editores?: { id: string; nombre: string; rol?: string }[];
  /** Redactor, editor o administrador: puede enviar la nota a otra persona (paso «Enviar»). */
  puedeEnviarEditor?: boolean;
  /** Editor o administrador: el destinatario es un especialista, de cualquier rol. */
  envioLibre?: boolean;
  /** A quién se envió ya esta nota (lo leído del servidor), con su mensaje y la fecha. */
  enviadoA?: { editorId: string; porId?: string; nombre: string; porNombre?: string; mensaje: string; fecha: string; proposito?: string; para?: string; todos?: { id: string; nombre: string }[] } | null;
  /** Mi cuenta: sirve para saber si la nota me la enviaron a mí (entonces puedo devolverla o quitarla de mis pendientes). */
  miUsuarioId?: string | null;
}) {
  const heading = pieza ? "Tarea del consejo · artículo con IA" : mode === "ia" ? "Nuevo artículo con IA" : "Nuevo artículo";
  const STEPS: readonly { key: StepKey; label: string }[] = mode === "ia" ? STEPS_IA : STEPS_MANUAL;
  const [step, setStep] = useState(() => Math.max(0, STEPS.findIndex((x) => x.key === startStep)));
  const [context, setContext] = useState("");
  // Estado del estilo propio: arranca como lo guardó la persona y cambia aquí mismo si lo apaga o lo vuelve a encender.
  const [estiloAhora, setEstiloAhora] = useState<EstadoEstilo>(estilo);
  // A quién imita la IA al redactar: vacío = la propia persona.
  const [estiloDe, setEstiloDe] = useState("");
  const estiloDeElegido = escritores.some((e) => e.id === estiloDe && !e.propio) ? estiloDe : undefined;
  // Tema -> la IA propone títulos y contextos -> el redactor elige y genera.
  const [topic, setTopic] = useState(pieza?.tema ?? "");
  const [options, setOptions] = useState<TitleContextOptions | null>(null);
  const [ideas, setIdeas] = useState<{ ideas: TopicIdea[]; sources: { title: string; url: string }[] } | null>(null);
  const [ideasError, setIdeasError] = useState("");
  const [ideaElegida, setIdeaElegida] = useState<string | null>(null);
  const [newsQuery, setNewsQuery] = useState("");
  const [news, setNews] = useState<NewsItem[] | null>(null);
  const [newsError, setNewsError] = useState("");
  const [refs, setRefs] = useState<NewsItem[]>([]);
  const [newsFiltro, setNewsFiltro] = useState<"todo" | NewsItem["type"]>("todo");
  // Modelo de IA con el que se redacta esta nota: arranca en el predeterminado y se puede cambiar mientras haya más de uno habilitado.
  const [modelo, setModelo] = useState(modelosEditor?.inicial ?? modelosEditor?.predeterminado ?? "");
  const [searchingNews, startNews] = useTransition();
  const [enOpciones, setEnOpciones] = useState(false);
  // Alto de la ventana: decide cuántas filas de cada lista caben por página del carrusel.
  const alto = useAltoVentana();
  // Fuente cuya pantalla está abierta en el primer paso (null = la pantalla base) y, aparte, la grabación o enlace que se
  // está revisando (-1 = el último cargado, para abrir la revisión justo al terminar de transcribir).
  // Una tarea del consejo abre en «Tema, título y contexto» con el tema ya escrito; las respuestas del consejo van cargadas en «Ideas de la IA» y se usan al proponer títulos.
  const [fuente, setFuente] = useState<Fuente | null>(null);
  const [revisando, setRevisando] = useState<number | null>(null);
  const [progAbierto, setProgAbierto] = useState(false);
  // Una nota ya programada abre el selector con su hora (hora de Colombia, UTC-5).
  const [progFecha, setProgFecha] = useState(() => (programadaPara ? new Date(new Date(programadaPara).getTime() - 5 * 3600_000).toISOString().slice(0, 16) : ""));
  const programada = status === "programado" && programadaPara
    ? new Intl.DateTimeFormat("es-CO", { day: "numeric", month: "short", hour: "numeric", minute: "2-digit", timeZone: "America/Bogota" }).format(new Date(programadaPara))
    : "";
  // La hoja del paso «Documento» a pantalla completa (se sale con Esc).
  // Panel de comentarios de la revisión (se abre desde la cabecera).
  const [verComentarios, setVerComentarios] = useState(false);
  // Comentarios nuevos que la persona aún no ha leído: ponen en rojo el círculo del paso «Documento» hasta que abre los comentarios.
  const [nuevos, setNuevos] = useState(comentariosNuevos);
  const abrirComentarios = () => { setVerComentarios(true); setNuevos(0); };
  // Control de cambios (quién cambió qué, como en Word).
  const [verCambios, setVerCambios] = useState(false);
  const comentariosAbiertos = useRef(false);
  useEffect(() => { comentariosAbiertos.current = verComentarios; }, [verComentarios]);
  // «Comentar selección»: si el panel está cerrado, se abre y el evento se repite cuando ya está montado, para que el fragmento llegue a la caja.
  useEffect(() => {
    const alComentar = (e: Event) => {
      if (comentariosAbiertos.current) return;
      const detalle = (e as CustomEvent).detail;
      abrirComentarios();
      setTimeout(() => window.dispatchEvent(new CustomEvent(EVENTO_COMENTAR, { detail: detalle })), 250);
    };
    window.addEventListener(EVENTO_COMENTAR, alComentar);
    return () => window.removeEventListener(EVENTO_COMENTAR, alComentar);
  }, []);
  const [ampliado, setAmpliado] = useState<HTMLElement | null>(null);
  const abrirAmpliado = () => {
    const tema = document.querySelector<HTMLElement>("main[data-theme]") ?? document.querySelector<HTMLElement>("[data-theme]");
    const caja = document.createElement("div");
    if (tema) {
      caja.setAttribute("data-theme", tema.getAttribute("data-theme") ?? "");
      caja.setAttribute("style", tema.getAttribute("style") ?? "");
    }
    caja.className = "text-[var(--fg)]";
    document.body.appendChild(caja);
    setAmpliado(caja);
  };
  const cerrarAmpliado = () => setAmpliado((caja) => { caja?.remove(); return null; });
  useEffect(() => {
    if (!ampliado) return;
    const alTeclear = (e: KeyboardEvent) => { if (e.key === "Escape") { ampliado.remove(); setAmpliado(null); } };
    window.addEventListener("keydown", alTeclear);
    return () => { window.removeEventListener("keydown", alTeclear); ampliado.remove(); };
  }, [ampliado]);
  const [material, setMaterial] = useState<Material[]>([]);
  const [audioError, setAudioError] = useState("");
  // Quiénes intervienen en la grabación (lo declara el editor antes de transcribir) y si es una entrevista.
  const [personas, setPersonas] = useState<Participante[]>([{ nombre: "", cargo: "" }]);
  const [esEntrevistaGrabada, setEsEntrevistaGrabada] = useState(false);
  const [quienesDespues, setQuienesDespues] = useState(false);
  const [audioBusy, startAudio] = useTransition();
  const [audioFase, setAudioFase] = useState("");
  const [urlsTxt, setUrlsTxt] = useState("");
  const [urlsError, setUrlsError] = useState("");
  const [urlsBusy, startUrls] = useTransition();
  const [docsBusy, startDocs] = useTransition();
  const [docsError, setDocsError] = useState("");
  const [sceneTxt, setSceneTxt] = useState("");
  // Fotos de referencia (máximo 3) con las que la IA compone la portada.
  const [fotosRef, setFotosRef] = useState<string[]>([]);
  const [subiendoRef, setSubiendoRef] = useState(false);
  const [imgError, setImgError] = useState("");
  // Ventana para elegir la imagen de portada entre las carpetas de la biblioteca.
  const [biblioteca, setBiblioteca] = useState(false);
  const [genImg, startImg] = useTransition();
  const [ideasBrief, setIdeasBrief] = useState<BriefSeccion>(pieza?.brief ?? {});
  const [llenandoIdeas, startLlenar] = useTransition();
  const [searchingIdeas, startIdeas] = useTransition();
  const [pickedContext, setPickedContext] = useState<number | null>(null);
  // Gráfica con datos reales (Gemini + búsqueda en Google).
  const [chartTopic, setChartTopic] = useState("");
  const [tipoGrafica, setTipoGrafica] = useState<TipoGrafica>("auto");
  const [tokenInsertado, setTokenInsertado] = useState<string | null>(null);
  const [chart, setChart] = useState<Extract<ChartResult, { ok: true }> | null>(null);
  const [chartBusy, startChart] = useTransition();
  const [chartError, setChartError] = useState("");
  // Gráfica desde un Excel o CSV: nombre del archivo, muestra de la tabla y de dónde salen los datos (se imprime al pie de la gráfica).
  const [hoja, setHoja] = useState<{ nombre: string; tabla: string[][] } | null>(null);
  const [fuenteHoja, setFuenteHoja] = useState("");
  const prompt = [topic.trim(), context.trim()].filter(Boolean).join("\n\n");
  // Un artículo reabierto ya tiene borrador: se puede revisar y regenerar.
  const [generated, setGenerated] = useState(!!initial);
  const [aiNote, setAiNote] = useState("");
  const [aiNotaCerrada, setAiNotaCerrada] = useState(false);
  const [arrastre, setArrastre] = useState(false);
  const [generating, startGenerating] = useTransition();
  const [title, setTitle] = useState(initial?.title ?? "");
  const [excerpt, setExcerpt] = useState(initial?.excerpt ?? "");
  const [tags, setTags] = useState<string[]>(initial?.tags ?? []);
  const [tagDraft, setTagDraft] = useState("");
  const [categoryId, setCategoryId] = useState(initial?.categoryId ?? pieza?.categoryId ?? "");
  // ¿La sección elegida es de opinión (Opinión o sus subsecciones)? Solo esas notas pueden ir en el recuadro «Columna destacada».
  const catElegida = categories.find((c) => c.id === categoryId);
  const esOpinion = esSeccionDeOpinion(catElegida?.slug, categories.find((c) => c.id === catElegida?.parentId)?.slug);
  const [region, setRegion] = useState(initial?.region ?? "");
  // Otras secciones donde también aparece la nota (direcciones).
  const [otras, setOtras] = useState<string[]>(initial?.otras ?? []);
  // A qué editor se envía la nota al terminar (vacío = a nadie) y el mensaje que le llega con ella.
  const [envio, setEnvio] = useState(enviadoA);
  // Si la nota me la enviaron a mí: devolverla a quien me la envió, o quitarla de mis pendientes.
  const soyDestinatario = Boolean(envio && miUsuarioId && envio.editorId === miUsuarioId);
  const [mensajeDevolver, setMensajeDevolver] = useState("");
  const [devolviendo, devolverT] = useTransition();
  const [avisoEnvio, setAvisoEnvio] = useState("");
  const [enviarA, setEnviarA] = useState("");
  const [mensajeEditor, setMensajeEditor] = useState("");
  // Para qué y para cuándo se envía la nota (lo ve quien la recibe, arriba de la nota y en «Mis pendientes»).
  const [proposito, setProposito] = useState<string>("revisar");
  const [paraCuando, setParaCuando] = useState("");
  const [cancelando, cancelarT] = useTransition();
  const [errorEnvio, setErrorEnvio] = useState("");
  const editorElegido = editores.find((e) => e.id === enviarA);
  // Quienes ya tienen la nota: se siguen ofreciendo (marcados) para poder devolvérsela o volver a avisarles; nadie queda fuera de la lista.
  const yaLaTienen = new Set((envio?.todos ?? (envio ? [{ id: envio.editorId, nombre: envio.nombre }] : [])).map((p) => p.id));
  const otrosDestinos = editores;
  const [depto, setDepto] = useState(initial?.depto ?? "");
  const [autorElegido, setAuthorId] = useState<string | null>(null);
  // En opinión no se firma por defecto: hay que elegir al columnista. Una columna ya guardada conserva la firma que tenga.
  const catInicial = categories.find((c) => c.id === initial?.categoryId);
  const eraOpinion = esSeccionDeOpinion(catInicial?.slug, categories.find((c) => c.id === catInicial?.parentId)?.slug);
  const authorId = autorElegido ?? (esOpinion ? (eraOpinion ? (initial?.authorId ?? "") : "") : (initial?.authorId ?? miAutorId ?? ""));
  // Firmar por otra persona (solo administradores): las firmas existentes más las que se creen aquí.
  const [autoresNuevos, setAutoresNuevos] = useState<Option[]>([]);
  const autoresTodos = useMemo(
    () => [...authors, ...autoresNuevos.filter((n) => !authors.some((a) => a.id === n.id))].sort((a, b) => a.name.localeCompare(b.name, "es")),
    [authors, autoresNuevos],
  );
  const [nuevoAutor, setNuevoAutor] = useState("");
  const [errorAutor, setErrorAutor] = useState("");
  const [avisoAutor, setAvisoAutor] = useState("");
  const [creandoAutor, crearAutorT] = useTransition();
  const crearYFirmar = () => {
    setErrorAutor("");
    setAvisoAutor("");
    crearAutorT(async () => {
      const r = await crearAutor(nuevoAutor);
      if (!r.ok) {
        setErrorAutor(r.message);
        return;
      }
      setAutoresNuevos((prev) => (prev.some((a) => a.id === r.id) ? prev : [...prev, { id: r.id, name: r.name }]));
      setAuthorId(r.id);
      setNuevoAutor("");
      setAvisoAutor(r.creada ? `Firma «${r.name}» creada y elegida.` : `«${r.name}» ya existía: quedó elegida.`);
    });
  };
  // El cuerpo se guarda como HTML (el editor lo muestra ya formateado). Las gráficas viajan como marcador `[[GRAFICA …]]`.
  const [body, setBody] = useState(initial?.body ?? "");
  // Indicaciones del editor para la IA sobre cómo escribir (tono, estructura, qué citar…).
  const [instrucciones, setInstrucciones] = useState("");
  const [breaking, setBreaking] = useState(initial?.isBreaking ?? false);
  const [pagada, setPagada] = useState(initial?.isSponsored ?? false);
  const [live, setLive] = useState(initial?.isLive ?? false);
  // Portada del sitio: «none» = sin destacar, «0» = principal, «1» = segunda; «keep» = ocupa otro lugar fijado desde el editor de portada.
  const [portadaPos, setPortadaPos] = useState<"none" | "0" | "1" | "keep">(() => {
    const p = initial?.homePosition;
    return p === 0 ? "0" : p === 1 ? "1" : "none";
  });
  const [columnaDest, setColumnaDest] = useState(esColumnaDestacada);
  // Solo se manda al guardar lo que la persona cambió en esta pantalla: así guardar una nota no deshace lo que otra persona (o el editor de
  // portada) cambió después de abrirla, ni devuelve arriba a una nota que ya había bajado.
  const [portadaTocada, setPortadaTocada] = useState(false);
  const [columnaTocada, setColumnaTocada] = useState(false);
  const [cover, setCover] = useState(initial?.coverImageUrl ?? "");
  const [coverAlt, setCoverAlt] = useState(initial?.coverImageAlt ?? "");
  // Crédito de la foto («Foto: Nombre / Medio»): toda foto nueva lo lleva.
  const [coverCaption, setCoverCaption] = useState(initial?.coverImageCaption ?? "");
  const [metaTitle, setMetaTitle] = useState(initial?.metaTitle ?? "");
  const [metaDescription, setMetaDescription] = useState(initial?.metaDescription ?? "");
  const [uploading, setUploading] = useState(false);
  const [error, setError] = useState("");

  const textoPlano = body.replace(/\[\[GRAFICA[^\]]*\]\]/g, " ").replace(/<details[\s\S]*?<\/details>/gi, " ").replace(/<[^>]+>/g, " ").replace(/&nbsp;/g, " ").trim();
  const words = textoPlano ? textoPlano.split(/\s+/).length : 0;
  const bodyHtml = expandirGraficas(body);
  // Misma auditoría que el editor completo. La palabra clave principal es la
  // primera etiqueta; si aún no hay, se usa el título.
  const audit = useMemo(
    () =>
      auditArticle({
        title,
        excerpt,
        body: bodyHtml,
        metaTitle,
        metaDescription,
        tags,
        focus: tags[0] || title,
        coverImageUrl: cover,
        coverImageAlt: coverAlt,
        authorName: autoresTodos.find((a) => a.id === authorId)?.name ?? "",
      }),
    [title, excerpt, bodyHtml, metaTitle, metaDescription, tags, cover, coverAlt, authorId, autoresTodos],
  );
  // Una nota solo se publica o se programa con su imagen de portada y el SEO en el mínimo exigido (el servidor lo vuelve a comprobar).
  const faltaPortada = !cover;
  // La foto que ya tenía la nota no se obliga; una foto nueva (subida, de la biblioteca, de la IA o del diseñador) debe traer su crédito.
  const faltaCredito = Boolean(cover) && cover !== (initial?.coverImageUrl ?? "") && !creditoFotoValido(coverCaption);
  const faltaSeo = audit.score < SEO_MINIMO_PUBLICAR;
  const puedeSalir = !faltaPortada && !faltaCredito && !faltaSeo;
  // Autoguardado: a cada cambio (con una pausa) y al cambiar de paso se guarda el borrador, sin salir del asistente.
  const [savedId, setSavedId] = useState(initial?.id ?? "");
  // Dirección real de la nota, para la vista previa.
  const [rutaNota, setRutaNota] = useState<string>();
  // Lo que se cargó en el primer paso (el tema, el audio y los documentos ya leídos, los enlaces, las indicaciones) se guarda en este navegador
  // mientras la nota exista y no esté publicada: al salir y volver al asistente sigue ahí. Al publicarla se borra.
  const claveFuente = savedId ? `cg-fuente-nota:${savedId}` : "";
  const fuenteRestaurada = useRef(false);
  useEffect(() => {
    if (fuenteRestaurada.current || !initial?.id) return;
    const id = initial.id;
    // Se lee ya montado (en el servidor no hay almacenamiento) y en un aplazo, no dentro del propio efecto.
    const t = setTimeout(() => {
    fuenteRestaurada.current = true;
    try {
      const raw = localStorage.getItem(`cg-fuente-nota:${id}`);
      if (!raw) return;
      const d = JSON.parse(raw) as Record<string, unknown>;
      const texto = (v: unknown) => (typeof v === "string" ? v : "");
      if (!topic && texto(d.topic)) setTopic(texto(d.topic));
      if (!context && texto(d.context)) setContext(texto(d.context));
      if (!material.length && Array.isArray(d.material)) setMaterial(d.material as Material[]);
      if (Array.isArray(d.personas) && d.personas.length && personas.every((x) => !x.nombre && !x.cargo)) setPersonas(d.personas as Participante[]);
      if (d.esEntrevistaGrabada === true) setEsEntrevistaGrabada(true);
      if (!urlsTxt && texto(d.urlsTxt)) setUrlsTxt(texto(d.urlsTxt));
      if (!instrucciones && texto(d.instrucciones)) setInstrucciones(texto(d.instrucciones));
      if (!sceneTxt && texto(d.sceneTxt)) setSceneTxt(texto(d.sceneTxt));
      if (!fotosRef.length && Array.isArray(d.fotosRef)) setFotosRef((d.fotosRef as unknown[]).filter((u): u is string => typeof u === "string").slice(0, 3));
    } catch { /* sin almacenamiento o datos viejos: se empieza en blanco */ }
    }, 0);
    return () => clearTimeout(t);
    // Solo al abrir el asistente.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);
  useEffect(() => {
    if (!claveFuente) return;
    if (status === "publicado") {
      try { localStorage.removeItem(claveFuente); } catch { /* sin almacenamiento */ }
      return;
    }
    const t = setTimeout(() => {
      try {
        localStorage.setItem(claveFuente, JSON.stringify({ topic, context, material, personas, esEntrevistaGrabada, urlsTxt, instrucciones, sceneTxt, fotosRef }));
      } catch { /* sin espacio o sin almacenamiento: no se guarda */ }
    }, 600);
    return () => clearTimeout(t);
  }, [claveFuente, status, topic, context, material, personas, esEntrevistaGrabada, urlsTxt, instrucciones, sceneTxt, fotosRef]);
  const [autoEstado, setAutoEstado] = useState<"idle" | "guardando" | "guardado" | "error" | "omitido">("idle");
  const [autoHora, setAutoHora] = useState("");
  const savedIdRef = useRef(initial?.id ?? "");
  const enVuelo = useRef(false);
  const pendiente = useRef(false);
  const ultimaFirma = useRef("");
  const snapshot = {
    title, excerpt, body: bodyHtml, tags, categoryId, authorId,
    coverImageUrl: cover, coverImageAlt: coverAlt, coverImageCaption: coverCaption, metaTitle, metaDescription,
  };
  const firma = JSON.stringify(snapshot);
  const snapRef = useRef(snapshot);
  // Siempre el último estado, actualizado al confirmar cada render (no durante el render).
  useEffect(() => {
    snapRef.current = snapshot;
  });
  useEffect(() => {
    if (title.trim().length < 5 || firma === ultimaFirma.current) return;
    const t = setTimeout(async function guardar() {
      if (enVuelo.current) {
        pendiente.current = true;
        return;
      }
      enVuelo.current = true;
      setAutoEstado("guardando");
      const enviado = JSON.stringify(snapRef.current);
      try {
        const res = await autosaveDraft({ id: savedIdRef.current || undefined, ...snapRef.current, ...(pieza ? { piezaId: pieza.id } : {}) });
        if (res.ok) {
          ultimaFirma.current = enviado;
          if (!savedIdRef.current) {
            savedIdRef.current = res.id;
            setSavedId(res.id);
          }
          setAutoHora(new Intl.DateTimeFormat("es-CO", { hour: "numeric", minute: "2-digit", hour12: true, timeZone: "America/Bogota" }).format(new Date(res.savedAt)));
          setAutoEstado("guardado");
        } else {
          setAutoEstado(res.skipped ? "omitido" : "error");
        }
      } catch {
        setAutoEstado("error");
      } finally {
        enVuelo.current = false;
        if (pendiente.current) {
          pendiente.current = false;
          void guardar();
        }
      }
    }, 1500);
    return () => clearTimeout(t);
  }, [firma, title, mode, pieza]);

  // Recordar el último paso por artículo (en este navegador) para retomar
  // donde se quedó al volver a abrirlo desde la lista.
  const stepKey = initial ? `cg:paso:${initial.id}` : null;
  useEffect(() => {
    if (!stepKey || startStep) return;
    try {
      const saved = localStorage.getItem(stepKey);
      const i = STEPS.findIndex((x) => x.key === saved);
      // eslint-disable-next-line react-hooks/set-state-in-effect -- solo existe en el cliente
      if (i > 0) setStep(i);
    } catch {
      /* sin almacenamiento: se empieza por el primer paso */
    }
    // Solo al montar.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);
  useEffect(() => {
    if (!stepKey) return;
    try {
      localStorage.setItem(stepKey, STEPS[step].key);
    } catch {
      /* ignorar */
    }
  }, [stepKey, step, STEPS]);

  const categoryName = categories.find((c) => c.id === categoryId)?.name;
  // Secciones cuyo nombre aparece en el título, el resumen o las palabras clave: se destacan como «Sugerida».
  const seccionesSugeridas = useMemo(() => {
    const t = `${title} ${excerpt} ${tags.join(" ")}`.normalize("NFD").replace(/\p{Diacritic}/gu, "").toLowerCase();
    return categories
      .filter((c) => {
        const n = c.name.normalize("NFD").replace(/\p{Diacritic}/gu, "").toLowerCase();
        // Coincide si alguna palabra de la sección (raíz de 5+ letras) aparece en el texto: «silvopastoril» ⇢ «silvopastoriles».
        return n.split(/\s+/).some((w) => w.length >= 5 && t.includes(w.slice(0, Math.max(5, w.length - 2))));
      })
      .map((c) => c.id);
  }, [categories, title, excerpt, tags]);
  const authorName = autoresTodos.find((a) => a.id === authorId)?.name;
  // «Regiones» (Colombia › Regiones): sus subsecciones son las regiones y los departamentos, que no son secciones del sitio sino un dato de la nota.
  const regionesId = useMemo(() => {
    const norm = (t: string) => t.normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase().trim();
    const candidatas = categories.filter((c) => norm(c.name) === "regiones");
    return (candidatas.find((c) => norm(categories.find((p) => p.id === c.parentId)?.name ?? "") === "colombia") ?? candidatas[0])?.id ?? "";
  }, [categories]);
  const itemsRegiones = useMemo(
    () => REGIONES_COLOMBIA.flatMap((r) => [
      { id: `r:${r.slug}`, nombre: r.nombre, nivel: 1 },
      ...DEPARTAMENTOS_FILTRO.filter((d) => d.region === r.slug).map((d) => ({ id: `d:${d.slug}`, nombre: d.nombre, nivel: 2 })),
    ]),
    [],
  );
  const valorRegion = depto ? `d:${depto}` : region ? `r:${region}` : "";
  const elegirRegion = (id: string) => {
    if (id === valorRegion) { setRegion(""); setDepto(""); return; }
    if (id.startsWith("r:")) { setRegion(id.slice(2)); setDepto(""); }
    else { const d = departamentoPorSlug(id.slice(2)); if (!d) return; setRegion(d.region); setDepto(d.slug); }
    setCategoryId(regionesId);
  };

  // Qué impide avanzar desde cada paso (solo título y resumen son obligatorios).
  const blocker: Record<string, string | null> = {
    tema: !generated ? "Elige un título y un contexto y genera el borrador para continuar." : null,
    titulo: title.trim().length < 5 ? "Escribe un título de al menos 5 caracteres." : null,
    resumen: excerpt.trim().length < 20 ? "El resumen debe tener al menos 20 caracteres." : null,
  };
  const current = STEPS[step];
  // Cada paso empieza arriba: el título del paso nunca queda oculto por el desplazamiento del anterior.
  useEffect(() => {
    window.scrollTo({ top: 0 });
  }, [step, enOpciones]);
  const isLast = step === STEPS.length - 1;

  // Avanza al siguiente paso guardando el borrador.
  function next() {
    // En el paso del tema, «Siguiente» hace lo que toca: proponer opciones y,
    // con título y contexto elegidos, generar el borrador y pasar al resumen.
    if (current.key === "tema" && !generated) {
      if (generating) return;
      if (!options) return suggest();
      if (!enOpciones) return setEnOpciones(true);
      // El contexto es opcional: con solo el título elegido se redacta a partir del tema.
      return generate();
    }
    const b = blocker[current.key];
    if (b) return setError(b);
    setError("");
    setStep((s) => Math.min(s + 1, STEPS.length - 1));
  }
  // Vuelve al paso anterior.
  function back() {
    setError("");
    // En el primer paso, «Atrás» sale de la pantalla en la que se está (títulos y enfoque, revisión o fuente), no al paso anterior.
    if (current.key === "tema") {
      if (enOpciones) return setEnOpciones(false);
      if (revisando !== null) return setRevisando(null);
      if (fuente) return setFuente(null);
    }
    setStep((s) => Math.max(s - 1, 0));
  }
  // Va al paso indicado.
  function goTo(i: number) {
    // Solo se puede saltar hacia delante si los pasos obligatorios previos están completos.
    for (let k = 0; k < i; k++) {
      const b = blocker[STEPS[k].key];
      if (b) {
        setStep(k);
        return setError(b);
      }
    }
    setError("");
    setStep(i);
  }

  // Agrega palabras clave a partir de un texto separado por comas.
  function addTags(raw: string) {
    const nuevos = raw
      .split(",")
      .map((t) => t.trim().toLowerCase())
      .filter((t) => t && !tags.includes(t));
    if (nuevos.length) setTags([...tags, ...nuevos].slice(0, 12));
    setTagDraft("");
  }

  // Pide a la IA el borrador completo de la nota.
  function generate() {
    if (title.trim().length < 5) return setError("Escribe un título de al menos 5 caracteres.");
    if (prompt.length < 20 && material.length === 0) return setError("Añade un poco más de contexto (mínimo 20 caracteres) o carga una entrevista o enlaces.");
    setError("");
    startGenerating(async () => {
      const res = await generateArticleDraft({
        title: title.trim(),
        prompt,
        section: categories.find((c) => c.id === categoryId)?.name,
        references: refs.map((r) => ({ title: r.title, outlet: r.outlet, url: r.url, videoId: r.videoId })),
        material,
        instrucciones,
        estiloDe: estiloDeElegido,
        modelo: modelo || undefined,
      });
      if (!res.ok) return setError(res.error);
      const d = res.draft;
      setTitle(title.trim() || d.title);
      setExcerpt(d.excerpt);
      setBody(d.body);
      setMetaTitle(d.metaTitle);
      setMetaDescription(d.metaDescription);
      setTags(d.tags.map((t) => t.toLowerCase()).slice(0, 12));
      setGenerated(true);
      setAiNote(
        res.note ??
          "Borrador generado. Revísalo paso a paso antes de publicar.",
      );
      setStep(1);
    });
  }

  // Pide una gráfica con datos de la web.
  /** Lee el Excel o CSV que se sube y arma la gráfica con sus datos (la IA solo elige columnas, título y tipo). */
  async function subirHoja(archivo: File | null | undefined) {
    if (!archivo) return;
    setChartError("");
    try {
      const tabla = await leerHoja(archivo);
      if (tabla.length < 2) return setChartError("Esa hoja no tiene datos suficientes (al menos un encabezado y dos filas).");
      setHoja({ nombre: archivo.name, tabla });
      graficarHoja({ nombre: archivo.name, tabla });
    } catch (e) {
      setChartError(e instanceof Error ? e.message : "No se pudo leer ese archivo.");
    }
  }
  /** Descarta el archivo subido por error (solo vive en el navegador) y, si la gráfica salía de él, también esa gráfica. */
  function quitarHoja() {
    setHoja(null);
    setFuenteHoja("");
    setChartError("");
    // Sin fuentes web = la gráfica se armó con la tabla del archivo; la de la web no se toca.
    if (chart && chart.sources.length === 0) setChart(null);
  }
  function graficarHoja(h:{ nombre: string; tabla: string[][] } | null = hoja) {
    if (!h) return;
    setChartError("");
    startChart(async () => {
      const res = await graficaDesdeTabla({ tabla: h.tabla, nombre: h.nombre, pedido: chartTopic.trim() || title.trim(), tipo: tipoGrafica, fuente: fuenteHoja.trim() || undefined });
      if (!res.ok) return setChartError(res.error);
      setChart(res);
    });
  }
  function makeChart() {
    setChartError("");
    setChart(null);
    startChart(async () => {
      const res = await generateChart({
        topic: chartTopic.trim() || title.trim(),
        section: categories.find((c) => c.id === categoryId)?.name,
        tipo: tipoGrafica,
        articulo: bodyHtml.replace(/<[^>]+>/g, " ").replace(/\s+/g, " ").slice(0, 3000),
      });
      if (!res.ok) return setChartError(res.error);
      setChart(res);
    });
  }
  // Texto corto con los datos de una gráfica, para el marcador del cuerpo.
  function tokenDe(c: Extract<ChartResult, { ok: true }>, spec: ChartSpec) {
    const fuente = c.sources.length ? `Fuente: ${c.sourceNote || "Google Search"}. Consultado en: ${c.sources.slice(0, 3).map((x) => x.title).join(", ")}.` : `Fuente: ${c.sourceNote}.`;
    const alt = spec.title.replace(/[|\]]/g, " ");
    return `[[GRAFICA ${encodeSpec(spec)} | ${alt} | ${fuente.replace(/[|\]]/g, " ")}]]`;
  }
  /** Cambia la forma de la gráfica ya generada sin volver a buscar datos; si ya estaba en la nota, la actualiza ahí. */
  function cambiarTipo(t: TipoGrafica) {
    setTipoGrafica(t);
    setChartError("");
    if (!chart) return;
    const r = aplicarTipo(chart.chart, t);
    if (!r.ok) return setChartError(r.error);
    const nuevo = { ...chart, chart: r.chart, svg: renderChartSvg(r.chart) };
    setChart(nuevo);
    if (tokenInsertado) {
      const tk = tokenDe(nuevo, r.chart);
      setBody((b) => (b.includes(tokenInsertado) ? b.replace(tokenInsertado, tk) : b));
      setTokenInsertado(tk);
    }
  }
  // Inserta la gráfica generada en el cuerpo de la nota.
  function insertChart() {
    if (!chart) return;
    const tk = tokenDe(chart, chart.chart);
    setBody((b) => (tokenInsertado && b.includes(tokenInsertado) ? b.replace(tokenInsertado, tk) : `${b.trimEnd()}\n\n${tk}\n`));
    setTokenInsertado(tk);
    setChartError("");
  }
  // Quita del cuerpo la gráfica insertada.
  function quitarGrafica() {
    if (tokenInsertado) setBody((b) => b.replace(tokenInsertado, "").replace(/\n{3,}/g, "\n\n").trimEnd() + "\n");
    setTokenInsertado(null);
  }

  /** Hora de Colombia (UTC-5, sin horario de verano) como «YYYY-MM-DDTHH:mm» para el campo de fecha. */
  function presetProgramacion(tipo: "lunes" | "manana-am" | "manana-pm") {
    const ahora = new Date(Date.now() - 5 * 3600_000); // se leen los campos UTC como hora de pared de Bogotá
    const base = new Date(ahora);
    let hora = 20;
    if (tipo === "lunes") {
      let dias = (1 - ahora.getUTCDay() + 7) % 7;
      if (dias === 0 && ahora.getUTCHours() >= 20) dias = 7; // hoy es lunes y ya pasaron las 8 p. m.
      base.setUTCDate(base.getUTCDate() + dias);
    } else {
      base.setUTCDate(base.getUTCDate() + 1);
      hora = tipo === "manana-am" ? 7 : 20;
    }
    setProgFecha(`${base.toISOString().slice(0, 10)}T${String(hora).padStart(2, "0")}:00`);
  }

  /** Tope por archivo que acepta el modelo (audio ya extraído o video chico). */
  const MAX_ENTREVISTA = 20 * 1024 * 1024;
  // Sube una entrevista de audio o video y la transcribe.
  function subirEntrevista(archivos: File[]) {
    setAudioError("");
    if (!participantesListos(personas, quienesDespues)) return setAudioError("Escribe quiénes intervienen en la grabación, o marca que los identificarás después.");
    // Lo que declaró el editor viaja con el archivo para que la IA etiquete cada intervención con el nombre correcto.
    const declarados = quienesDespues ? [] : personas.map((p) => ({ nombre: p.nombre.trim(), cargo: p.cargo.trim() })).filter((p) => p.nombre);
    const contexto = (parte?: { n: number; de: number }) => JSON.stringify({ participantes: declarados, esEntrevista: esEntrevistaGrabada, parte });
    startAudio(async () => {
      try {
       for (const [idx, original] of archivos.entries()) {
        let f = original;
        if (archivos.length > 1) setAudioFase(`Archivo ${idx + 1} de ${archivos.length}…`);
        // Un video se reduce primero a su audio EN EL NAVEGADOR: así no se sube el video (pesa cientos de MB).
        if (esVideo(original)) {
          setAudioFase("Extrayendo el audio del video…");
          try {
            f = await extraerAudioDeVideo(original, MAX_ENTREVISTA);
          } catch (e) {
            if (e instanceof ExtraerAudioError && e.fatal) return setAudioError(e.message);
            if (original.size > MAX_ENTREVISTA) {
              return setAudioError(`${e instanceof Error ? e.message : "No se pudo leer el video."} Como pesa más de 20 MB, conviértelo a MP4 (H.264/AAC) o súbelo solo en audio.`);
            }
            f = original; // video chico que el navegador no supo abrir: el modelo transcribe su audio
          }
        }
        setAudioFase(esVideo(f) ? "Transcribiendo el video…" : "Transcribiendo…");
        let res;
        if (f !== original && f.type === "audio/wav") {
          // Audio sacado de un video: se manda en trozos de ~3 MB directo al servidor (sin pasar por el almacenamiento).
          const partes = await partirWav(f, 3 * 1024 * 1024);
          const materiales: Material[] = [];
          // Segundos que ya pasaron cuando empieza cada parte: los tiempos de cada trozo se suman a este desfase.
          const desfases: number[] = [];
          let corrido = 0;
          for (let i = 0; i < partes.length; i++) {
            setAudioFase(partes.length > 1 ? `Transcribiendo… parte ${i + 1} de ${partes.length}` : "Transcribiendo…");
            const fd = new FormData();
            fd.append("audio", partes[i]);
            fd.append("contexto", contexto({ n: i + 1, de: partes.length }));
            const r = await transcribirEntrevista(fd);
            if (!r.ok) return setAudioError(`${r.error}${partes.length > 1 ? ` (parte ${i + 1} de ${partes.length})` : ""}`);
            materiales.push(r.material);
            desfases.push(corrido);
            corrido += await duracionWav(partes[i]);
          }
          const primero = materiales[0];
          if (!primero) return setAudioError("No se pudo transcribir.");
          const titulo = `Entrevista: ${original.name.replace(/\.[a-z0-9]+$/i, "").slice(0, 80)}`;
          if (materiales.every((m) => m.segmentos?.length)) {
            // Todas las partes llegaron divididas por intervenciones: se unen con los tiempos corridos.
            const segmentos: Segmento[] = materiales.flatMap((m, i) => (m.segmentos ?? []).map((sg) => ({ ...sg, inicio: sg.inicio === undefined ? undefined : sg.inicio + desfases[i] })));
            res = { ok: true as const, material: { ...primero, title: titulo, segmentos, text: textoDeSegmentos(segmentos) } };
          } else {
            res = { ok: true as const, material: { ...primero, title: titulo, text: materiales.map((m) => m.text).join("\n\n") } };
          }
        } else if (f.size <= 3.5 * 1024 * 1024) {
          const fd = new FormData();
          fd.append("audio", f);
          fd.append("contexto", contexto());
          res = await transcribirEntrevista(fd);
        } else {
          const c = await crearSubidaAudio({ name: f.name, type: f.type, size: f.size });
          if (!c.ok) return setAudioError(c.error);
          const put = await fetch(c.uploadUrl, { method: "PUT", headers: { "content-type": f.type || "audio/mpeg" }, body: f });
          if (!put.ok) return setAudioError(`No se pudo subir el archivo (${put.status}): ${(await put.text().catch(() => "")).replace(/[{}"]/g, " ").slice(0, 160)}`);
          res = await transcribirEntrevistaSubida({ path: c.path, name: original.name, contexto: contexto() });
        }
        if (!res.ok) return setAudioError(res.error);
        const nuevo = res.material;
        setMaterial((m) => [...m, nuevo]);
       }
        setOptions(null);
        // Recién transcrita: se abre la revisión para asignar quién dijo cada fragmento.
        setFuente(null);
        setRevisando(-1);
      } catch {
        setAudioError("No se pudo procesar el archivo. Inténtalo de nuevo.");
      } finally {
        setAudioFase("");
      }
    });
  }
  // Lee los enlaces pegados y los agrega como material.
  function cargarEnlaces() {
    setUrlsError("");
    startUrls(async () => {
      const res = await leerEnlaces({ urls: urlsTxt });
      if (!res.ok) return setUrlsError(res.error);
      setMaterial((m) => [...m, ...res.materiales.filter((n) => !m.some((x) => x.url === n.url))]);
      setOptions(null);
      setUrlsTxt("");
      setFuente(null);
      if (res.fallidos.length) setUrlsError(`No se pudieron leer: ${res.fallidos.join(", ")}`);
    });
  }

  // Lee los documentos elegidos (de a uno, para no pasar el límite de tamaño de la petición) y los agrega como material; máximo 3 por nota.
  function cargarDocumentos(archivos: File[]) {
    setDocsError("");
    const libres = MAX_DOCUMENTOS - material.filter((m) => m.kind === "documento").length;
    const elegidos = archivos.slice(0, Math.max(0, libres));
    const fallos: string[] = archivos.length > elegidos.length ? [`Solo caben ${MAX_DOCUMENTOS} documentos por nota: se dejaron ${archivos.length - elegidos.length} sin subir.`] : [];
    startDocs(async () => {
      for (const f of elegidos) {
        const fd = new FormData();
        // Una foto de celular pesa varios MB y la petición admite ~4,5: se baja a WebP de hasta 2048 px (el texto sigue legible).
        fd.set("documento", await aWebpEnNavegador(f));
        const res = await leerDocumento(fd);
        if (res.ok) {
          setMaterial((m) => (m.some((x) => x.title === res.material.title && x.text === res.material.text) ? m : [...m, res.material]));
          setOptions(null);
        } else fallos.push(res.error);
      }
      if (fallos.length) setDocsError(fallos.join(" "));
      else setFuente(null);
    });
  }

  // Para qué y para cuándo: se eligen al enviar o agregar a alguien.
  const camposEnvio = (
    <div className="grid gap-2 sm:grid-cols-[minmax(0,1fr)_auto]">
      <select value={proposito} onChange={(e) => setProposito(e.target.value)} disabled={!enviarA} aria-label="Para qué se la envías" className="w-full rounded-[var(--radius)] border border-[var(--border)] bg-[var(--surface)] px-3 py-2 text-sm outline-none transition focus:border-[var(--accent)] disabled:opacity-60">
        {PROPOSITOS.map((p) => <option key={p.id} value={p.id}>Para: {p.texto}</option>)}
      </select>
      <input type="date" value={paraCuando} onChange={(e) => setParaCuando(e.target.value)} disabled={!enviarA} aria-label="Para cuándo" title="Para cuándo (opcional)" className="rounded-[var(--radius)] border border-[var(--border)] bg-[var(--surface)] px-3 py-2 text-sm outline-none transition focus:border-[var(--accent)] disabled:opacity-60" />
    </div>
  );

  // Agregar la nota a otra persona: le llega también a ella y quienes ya la tenían la conservan (sirve a quien la recibió y a quien la envió).
  const agregarPersona = (
    <div className="flex flex-col gap-2 rounded-[var(--radius)] border border-[var(--accent)]/40 bg-[var(--surface)] p-3">
      <p className="text-sm font-semibold">Agregar a otra persona</p>
      {envio?.todos && envio.todos.length > 0 && (
        <p className="text-[var(--fg-muted)]">Ya la tiene{envio.todos.length === 1 ? "" : "n"}: <strong className="text-[var(--fg)]">{envio.todos.map((p) => p.nombre).join(", ")}</strong>. Quien elijas la recibe (también quien ya la tiene, para devolvérsela) y sale de tus pendientes; los demás la conservan.</p>
      )}
      <input type="hidden" name="sumarDestino" value="1" />
      <select value={enviarA} onChange={(e) => setEnviarA(e.target.value)} aria-label="Agregar la nota a" className="w-full rounded-[var(--radius)] border border-[var(--border)] bg-[var(--surface)] px-3 py-2 text-sm outline-none transition focus:border-[var(--accent)]">
        <option value="">Elige a quién</option>
        {otrosDestinos.map((e) => <option key={e.id} value={e.id}>{e.nombre}{e.rol ? ` · ${etiquetaRol(e.rol)}` : ""}{yaLaTienen.has(e.id) ? " · ya la tiene (se le vuelve a enviar)" : ""}</option>)}
      </select>
      {camposEnvio}
      <textarea value={mensajeEditor} onChange={(e) => setMensajeEditor(e.target.value)} maxLength={600} rows={2} disabled={!enviarA} placeholder={enviarA ? "Mensaje para quien la recibe (opcional)" : "Elige a quién para dejarle un mensaje"} aria-label="Mensaje para quien la recibe"
        className="w-full resize-none rounded-[var(--radius)] border border-[var(--border)] bg-[var(--surface)] px-3 py-2 text-sm outline-none transition placeholder:text-[var(--fg-muted)]/60 focus:border-[var(--accent)] disabled:opacity-60" />
      <button type="submit" name="intent" value="editor" disabled={!editorElegido} className="lx-btn self-start disabled:cursor-not-allowed disabled:opacity-60 disabled:saturate-50">
        <Send size={15} /> {editorElegido ? `Agregar a ${editorElegido.nombre}` : "Agregar persona"}
      </button>
    </div>
  );

  // Imagen con IA para el CUERPO de la nota: la misma generación que la portada, centrada en el párrafo donde está el cursor o en la escena que se describió.
  async function imagenParaCuerpo(escena: string, parrafo: string) {
    const res = await generateCoverImage({ title, excerpt, body: parrafo || bodyHtml, section: categories.find((c) => c.id === categoryId)?.name, scene: escena || undefined });
    return res.ok ? { ok: true as const, url: res.url, alt: res.alt, credito: res.credito } : res;
  }

  // Pide a la IA la imagen de portada.
  function makeCover() {
    setImgError("");
    startImg(async () => {
      const res = await generateCoverImage({
        title,
        excerpt,
        body: bodyHtml,
        section: categories.find((c) => c.id === categoryId)?.name,
        scene: sceneTxt,
      });
      if (!res.ok) return setImgError(res.error);
      setCover(res.url);
      setCoverAlt(res.alt);
      setCoverCaption(res.credito);
    });
  }

  // Sube fotos de referencia (hasta completar 3) para componer la portada.
  async function onFotosRef(files: FileList | File[]) {
    setImgError("");
    const lista = Array.from(files).filter((f) => f.type.startsWith("image/")).slice(0, 3 - fotosRef.length);
    if (!lista.length) return;
    setSubiendoRef(true);
    try {
      const subidas: string[] = [];
      for (const f of lista) {
        const res = await subirMedia(f);
        if (!res.ok) { setImgError(res.error); break; }
        if (res.kind === "video") { setImgError("Solo fotos: un video no sirve de referencia."); break; }
        subidas.push(res.url);
      }
      if (subidas.length) setFotosRef((a) => [...a, ...subidas].slice(0, 3));
    } catch {
      setImgError("No se pudo subir la foto.");
    } finally {
      setSubiendoRef(false);
    }
  }

  // Compone la portada con las fotos de referencia, la nota y lo que escribió la persona.
  function makeCoverConFotos() {
    setImgError("");
    startImg(async () => {
      const res = await generarPortadaConFotos({
        title,
        excerpt,
        body: bodyHtml,
        section: categories.find((c) => c.id === categoryId)?.name,
        fotos: fotosRef,
        instruccion: sceneTxt,
      });
      if (!res.ok) return setImgError(res.error);
      setCover(res.url);
      setCoverAlt(res.alt);
      setCoverCaption(res.credito);
    });
  }

  // Busca noticias sobre el tema.
  function findNews() {
    setNewsError("");
    startNews(async () => {
      const res = await searchNewsAbout({ query: newsQuery, section: categories.find((c) => c.id === categoryId)?.name });
      if (!res.ok) return setNewsError(res.error);
      setNews(res.items);
    });
  }
  // Indica si una noticia ya está marcada para referenciar.
  const isRef = (n: NewsItem) => refs.some((r) => r.url === n.url);
  // Marca o desmarca una noticia para referenciarla.
  function toggleRef(n: NewsItem) {
    setRefs((r) => (r.some((x) => x.url === n.url) ? r.filter((x) => x.url !== n.url) : [...r, n]));
  }
  // Usa una noticia como tema de la nota. En una tarea del consejo NO reemplaza el tema ni lo que el consejo ya contestó: la noticia se suma al contexto.
  function elegirNoticiaComoTema(n: NewsItem) {
    const textoNoticia = `${n.title}. ${n.summary} (Fuente: ${n.outlet}${n.date ? `, ${n.date}` : ""}).`;
    // En una tarea la noticia se SUMA al texto del tema (no lo reemplaza) y se vuelve a esa pantalla.
    if (pieza) setTopic((t) => (t.includes(n.title) ? t : `${t.trim()}\n\nNoticia relacionada: ${textoNoticia}`.trim()));
    else setTopic(textoNoticia);
    setOptions(null);
    setRefs((r) => (r.some((x) => x.url === n.url) ? r : [...r, n]));
    setFuente(null);
    // Se lee la página de la noticia como material: así la nota se escribe SOBRE ella y puede citar sus palabras textuales.
    if (n.type !== "video") {
      void leerEnlaces({ urls: n.url }).then((res) => {
        if (res.ok) setMaterial((m) => [...m, ...res.materiales.filter((x) => !m.some((y) => y.url === x.url))]);
      });
    }
  }

  // Pide a la IA ideas de temas.
  function findIdeas() {
    setIdeasError("");
    startIdeas(async () => {
      const res = await suggestTopicIdeas({
        section: categories.find((c) => c.id === categoryId)?.name,
        focus: briefParaPrompt("", ideasBrief).split("\n").slice(1).join(" ") || undefined,
      });
      if (!res.ok) return setIdeasError(res.error);
      setIdeas({ ideas: res.ideas, sources: res.sources });
    });
  }

  // Pide títulos y enfoques para el tema.
  function suggest() {
    setError("");
    startGenerating(async () => {
      const res = await suggestTitlesAndContexts({
        topic: [topic.trim(), briefParaPrompt("", { ...ideasBrief, temas: undefined }).split("\n").slice(1).join("; ")].filter(Boolean).join("\n"),
        section: categories.find((c) => c.id === categoryId)?.name,
        material,
        modelo: modelo || undefined,
      });
      if (!res.ok) return setError(res.error);
      setOptions({ titles: res.titles, contexts: res.contexts });
      setPickedContext(null);
      setEnOpciones(true);
    });
  }

  // Paso de revisión con IA -> parte del borrador que se puede regenerar.
  const PART_OF: Partial<Record<StepKey, DraftPart>> = {
    resumen: "excerpt",
    claves: "tags",
    documento: "body",
    seo: "seo",
  };

  // Regenera una parte del borrador.
  function regenerate(part: DraftPart) {
    const current = {
      excerpt,
      tags: tags.join(", "),
      body: bodyHtml,
      seo: `${metaTitle}\n${metaDescription}`,
    }[part];
    setError("");
    // En el modo manual no hay encargo ni contexto: la IA parte de lo que ya está escrito en la nota (título y cuerpo).
    const encargo = prompt.trim() || (textoPlano ? `Texto de la nota escrito por el editor:\n${textoPlano.slice(0, 6000)}` : "");
    startGenerating(async () => {
      const res = await regenerateDraftPart({
        title: title.trim(),
        prompt: encargo,
        part,
        current,
        section: categories.find((c) => c.id === categoryId)?.name,
        instrucciones,
        estiloDe: estiloDeElegido,
        material,
        modelo: modelo || undefined,
      });
      if (!res.ok) return setError(res.error);
      const v = res.value;
      if (v.excerpt) setExcerpt(v.excerpt);
      if (v.tags) setTags(v.tags.map((t) => t.toLowerCase()).slice(0, 12));
      if (v.body) setBody(v.body);
      if (v.metaTitle) setMetaTitle(v.metaTitle);
      if (v.metaDescription) setMetaDescription(v.metaDescription);
    });
  }

  // Sube la imagen de portada elegida.
  async function onCover(file: File) {
    setError("");
    setUploading(true);
    try {
      // Si no viene en 16:9 y WebP, se recorta al centro y se convierte antes de subirla.
      const res = await subirMedia(await portadaAuto(file));
      if (!res.ok) return setError(res.error);
      if (res.kind === "video") return setError("La portada debe ser una imagen.");
      setCover(res.url);
      setCoverCaption(""); // foto subida por una persona: debe poner el crédito
    } catch {
      setError("No se pudo subir la imagen.");
    } finally {
      setUploading(false);
    }
  }

  const input =
    "w-full rounded-[var(--radius)] border border-[var(--border)] bg-[var(--surface)] px-4 py-3 outline-none transition focus:border-[var(--accent)] placeholder:text-[var(--fg-muted)]/50";

  // Pantalla del primer paso: títulos y enfoque, la revisión de un material, la pantalla de una fuente o la base.
  const enPantallaOpciones = enOpciones && !!options;
  const idxRev = revisando === null || material.length === 0 ? null : Math.min(revisando < 0 ? material.length - 1 : revisando, material.length - 1);
  const matRev = idxRev === null ? null : material[idxRev];
  const subpantalla: Fuente | "revision" | null = current.key !== "tema" || enPantallaOpciones ? null : matRev ? "revision" : fuente;
  // Vuelve a la pantalla base del primer paso.
  const volverAlTema = () => {
    setRevisando(null);
    setFuente(null);
  };

  return (
    <form
      action={saveArticle}
      // En escritorio el asistente mide EXACTAMENTE la ventana (100dvh menos el margen del panel: 2 × 8 px, ya sin pie):
      // cada paso cabe sin desplazarse, y lo largo (ideas, noticias, intervenciones…) va en carruseles.
      // En pantallas pequeñas la página puede crecer, con la barra de navegación fija abajo. Lo mismo en una ventana ancha pero baja
      // (portátil con la ventana a media altura): encajonar todo en la ventana dejaba al paso un hueco de pocos centímetros y lo de abajo
      // quedaba cortado; por eso el alto fijo solo se aplica si la ventana mide al menos 46rem de alto.
      data-asistente
      className="-my-6 flex min-h-[max(30rem,calc(100dvh-var(--panel-header-h,61px)-5.75rem))] flex-col gap-3 pantalla:h-[calc(100dvh-1rem)] pantalla:min-h-0"
    >
      {/* Todo viaja oculto: el formulario solo se envía desde la vista previa. */}
      <input type="hidden" name="id" value={savedId} />
      <input type="hidden" name="desde" value={mode} />
      <input type="hidden" name="title" value={title.trim()} />
      <input type="hidden" name="excerpt" value={excerpt.trim()} />
      <input type="hidden" name="body" value={bodyHtml} />
      <input type="hidden" name="tags" value={tags.join(", ")} />
      <input type="hidden" name="categoryId" value={categoryId} />
      <input type="hidden" name="region" value={region} />
      <input type="hidden" name="otras" value={otras.join(",")} />
      <input type="hidden" name="depto" value={region ? depto : ""} />
      <input type="hidden" name="authorId" value={authorId} />
      <input type="hidden" name="coverImageUrl" value={cover} />
      <input type="hidden" name="coverImageAlt" value={coverAlt} />
      <input type="hidden" name="coverImageCaption" value={coverCaption} />
      <input type="hidden" name="metaTitle" value={metaTitle} />
      <input type="hidden" name="metaDescription" value={metaDescription} />
      <input type="hidden" name="isBreaking" value={breaking ? "1" : "0"} />
      <input type="hidden" name="isSponsored" value={pagada ? "1" : "0"} />
      <input type="hidden" name="isLive" value={live ? "1" : "0"} />
      <input type="hidden" name="portadaPos" value={canPortada && portadaTocada ? portadaPos : "keep"} />
      <input type="hidden" name="columnaDestacada" value={canPortada && columnaTocada ? (columnaDest ? "si" : "no") : "keep"} />
      <input type="hidden" name="enviarA" value={puedeEnviarEditor ? enviarA : ""} />
      <input type="hidden" name="mensajeEditor" value={puedeEnviarEditor && enviarA ? mensajeEditor : ""} />
      <input type="hidden" name="proposito" value={puedeEnviarEditor && enviarA ? proposito : ""} />
      <input type="hidden" name="paraCuando" value={puedeEnviarEditor && enviarA ? paraCuando : ""} />

      {/* --- Pasos --- */}
      <div className="lx-card shrink-0 px-4 py-3">
        <div className="flex flex-wrap items-center gap-x-3 gap-y-1.5">
          <p className="flex flex-wrap items-center gap-x-2 gap-y-1 text-sm font-semibold">
            <span>{initial ? "Editar artículo" : heading}</span>
            <span className="font-normal text-[var(--fg-muted)]">· Paso {step + 1} de {STEPS.length}</span>
            {status && (
              <span className="rounded-full bg-[var(--surface-2)] px-2 py-0.5 text-xs font-medium text-[var(--fg-muted)]">
                {STATUS_LABEL[status] ?? status}
              </span>
            )}
          </p>
          <span className="ml-auto flex flex-wrap items-center gap-x-3 gap-y-1 text-xs max-sm:ml-0 max-sm:w-full max-sm:gap-x-4 max-sm:[&>a]:min-h-9 max-sm:[&>button]:min-h-9">
            {mode === "ia" && (
              <Link
                href="/panel/configuracion#estilo"
                title={estiloAhora === "activo" ? "La IA redacta con el diagnóstico de tu estilo. Pulsa para verlo o cambiarlo." : "Carga notas tuyas y la IA aprenderá cómo escribes."}
                className={`inline-flex items-center gap-1 rounded-full px-2.5 py-1 font-semibold transition ${
                  estiloAhora === "activo" ? "bg-[var(--accent)]/12 text-[var(--accent)]" : "border border-[var(--border-strong)] text-[var(--fg-muted)] hover:text-[var(--accent)]"
                }`}
              >
                <PenLine size={12} aria-hidden />
                {estiloAhora === "activo" ? "Escribiendo con tu estilo" : estiloAhora === "apagado" ? "Tu estilo está apagado" : "Enseña a la IA cómo escribes"}
              </Link>
            )}
            <span role="status" aria-live="polite" className="text-[var(--fg-muted)]">
              {autoEstado === "guardando" && "Guardando…"}
              {autoEstado === "guardado" && `✓ Guardado · ${autoHora}`}
              {autoEstado === "error" && <span className="text-[var(--danger,#b4442e)]">No se pudo autoguardar</span>}
              {autoEstado === "omitido" && `Nota ${status === "programado" ? "programada" : "publicada"}: guarda con los botones`}
              {autoEstado === "idle" && title.trim().length < 5 && "Se guarda al escribir el título"}
            </span>
            {savedId && (
              <button type="button" onClick={() => (verComentarios ? setVerComentarios(false) : abrirComentarios())} aria-expanded={verComentarios} className="lx-link relative inline-flex items-center gap-1 font-medium">
                <MessageSquare size={13} aria-hidden /> Comentarios
                {nuevos > 0 && !verComentarios && <span aria-hidden className="ml-0.5 size-2 rounded-full bg-red-600" />}
              </button>
            )}
            {savedId && (
              <button type="button" onClick={() => setVerCambios(true)} className="lx-link inline-flex items-center gap-1 font-medium">
                <GitCompareArrows size={13} aria-hidden /> Control de cambios
              </button>
            )}
            {verCambios && savedId && <ControlCambios articleId={savedId} alCambiarCuerpo={(html) => setBody(html)} alCerrar={() => setVerCambios(false)} />}
            {initial ? (
              <Link href={`/panel/articulos/${initial.id}`} className="lx-link">
                Editor completo
              </Link>
            ) : (
              <Link href="/panel/articulos/nuevo" className="lx-link">
                Cambiar modo
              </Link>
            )}
            <Link href="/panel/articulos" className="lx-link inline-flex items-center gap-1">
              <ArrowLeft size={12} /> Artículos
            </Link>
          </span>
        </div>
        <div className="mt-2.5">
          <WizardStepper pasos={STEPS} actual={step} onGo={(i) => { goTo(i); if (nuevos > 0 && STEPS[i].key === "documento") abrirComentarios(); }} avisos={{ documento: nuevos }} />
        </div>
      </div>

      {current.key !== "tema" && (
        <div className="lg:hidden">
          <SeoBar score={audit.score} items={audit.items} focus={tags[0]} />
        </div>
      )}

      {savedId && <ComentarSeleccion />}
      {verComentarios && savedId && !ampliado && (
        // Cajón flotante: no mueve el contenido; se cierra con la equis.
        <div className="fixed bottom-20 right-4 z-40 flex max-h-[70vh] w-[min(26rem,calc(100vw-2rem))] flex-col overflow-y-auto rounded-[var(--radius-lg)] shadow-2xl">
          <button type="button" onClick={() => setVerComentarios(false)} aria-label="Cerrar los comentarios" className="absolute right-3 top-3 z-10 rounded-full p-1 text-[var(--fg-muted)] hover:bg-[var(--surface-2)] hover:text-[var(--fg)]"><X size={15} /></button>
          <ComentariosNota articleId={savedId} esAdmin={esAdmin} />
        </div>
      )}
      {/* --- Pantalla del paso + panel SEO lateral (escritorio) --- */}
      <div className="flex min-h-0 flex-1 gap-3">
      {/* Desplazamiento propio solo cuando el asistente mide la ventana; si la página crece (celular, ventana baja) baja la página entera,
          y así la barra del editor puede quedarse pegada arriba mientras se escribe. */}
      <div data-paso-asistente className="lx-card flex min-h-0 min-w-0 flex-1 flex-col p-5 sm:p-6" style={{ transform: "none" }}>
        {mode === "ia" && generated && PART_OF[current.key] && (
          <div className="mx-auto mb-3 flex max-w-2xl items-center gap-2 text-xs text-[var(--fg-muted)]">
            <Sparkles size={13} className="text-[var(--accent)]" />
            <span>Propuesta de la IA</span>
            <button type="button" onClick={() => regenerate(PART_OF[current.key]!)} disabled={generating} className="lx-link inline-flex items-center gap-1 font-semibold">
              {generating ? <Loader2 size={12} className="animate-spin" /> : <RotateCcw size={12} />}
              {generating ? "Regenerando…" : "Regenerar"}
            </button>
          </div>
        )}
        {mode === "manual" && PART_OF[current.key] && current.key !== "documento" && (() => {
          const part = PART_OF[current.key]!;
          const vacio = part === "excerpt" ? !excerpt.trim() : part === "tags" ? tags.length === 0 : !metaTitle.trim() && !metaDescription.trim();
          const que = { excerpt: "el resumen", tags: "las palabras clave", body: "el cuerpo", seo: "la ficha de buscadores" }[part];
          return (
            <div className="mx-auto mb-3 flex max-w-2xl flex-wrap items-center gap-x-2 gap-y-1 text-xs text-[var(--fg-muted)]">
              <Sparkles size={13} className="text-[var(--accent)]" />
              <span>{vacio ? `¿Prefieres que la IA escriba ${que}?` : "Ayuda de la IA"}</span>
              <button
                type="button"
                onClick={() => regenerate(part)}
                disabled={generating || title.trim().length < 5}
                className="lx-link inline-flex items-center gap-1 font-semibold disabled:opacity-60"
              >
                {generating ? <Loader2 size={12} className="animate-spin" /> : <Sparkles size={12} />}
                {generating ? "Generando…" : vacio ? "Generar con IA" : "Proponer otro"}
              </button>
              {title.trim().length < 5 && <span>(escribe antes el título)</span>}
            </div>
          );
        })()}
        {current.key === "tema" && (generating || error) && (
          <div
            role="status"
            className={`absolute inset-x-5 top-3 z-10 mx-auto flex max-w-2xl items-center gap-3 rounded-[var(--radius)] border px-4 py-3 text-sm font-medium shadow-md sm:inset-x-6 ${
              generating
                ? "border-[var(--accent)] bg-[var(--surface-2)]"
                : "border-[var(--danger,#b4442e)] bg-[var(--surface-2)] text-[var(--danger,#b4442e)]"
            }`}
          >
            {generating ? (
              <>
                <Loader2 size={18} className="shrink-0 animate-spin text-[var(--accent)]" />
                {options || generated
                  ? "La IA está redactando el borrador… puede tardar unos segundos; al terminar pasas al resumen."
                  : "La IA está buscando títulos y contextos…"}
              </>
            ) : (
              error
            )}
          </div>
        )}
        {current.key === "tema" && (
          <Step
            ancho="xl"
            title={
              enPantallaOpciones ? "Elige el título y el enfoque"
              : subpantalla === "ideas" ? "Ideas de la IA"
              : subpantalla === "noticias" ? "Buscar noticias"
              : subpantalla === "entrevista" ? "Voz o video"
              : subpantalla === "enlaces" ? "Enlaces"
              : subpantalla === "documentos" ? "Documentos"
              : subpantalla === "revision" ? "Revisa lo que se dijo"
              : "Tema, título y contexto"
            }
            hint={
              enPantallaOpciones ? (
                <p className="flex items-baseline gap-3">
                  <span className="line-clamp-1 min-w-0 flex-1">
                    <strong className="text-[var(--fg)]">Tema:</strong> {(topic.trim() || material[0]?.title || "—").slice(0, 200)}
                    {material.length > 0 && ` · ${material.length} material${material.length > 1 ? "es" : ""} cargado${material.length > 1 ? "s" : ""}`}
                  </span>
                  <button type="button" onClick={() => setEnOpciones(false)} className="lx-link inline-flex shrink-0 items-center gap-1 text-xs font-semibold">
                    <ArrowLeft size={12} /> Cambiar tema o fuente
                  </button>
                </p>
              ) : subpantalla ? (
                <p className="flex items-baseline gap-3">
                  <span className="line-clamp-1 min-w-0 flex-1">
                    {subpantalla === "ideas" && "La IA busca qué es tendencia en el sector, en Colombia y en el mundo. Elige un tema para usarlo."}
                    {subpantalla === "noticias" && "Investiga una persona, empresa o tema. Elige cuáles referenciar o cuál usar como tema."}
                    {subpantalla === "entrevista" && "Dinos quiénes hablan y sube la grabación: la IA la divide por intervenciones."}
                    {subpantalla === "enlaces" && "La IA lee cada página y redacta con palabras propias."}
                    {subpantalla === "documentos" && "La IA lee hasta 3 documentos y redacta con palabras propias."}
                    {subpantalla === "revision" && matRev && `${matRev.title} · ${matRev.segmentos?.length ? "asigna quién dijo cada fragmento y corrige el texto" : "corrige el texto antes de redactar"}`}
                  </span>
                  <button type="button" onClick={volverAlTema} className="lx-link inline-flex shrink-0 items-center gap-1 text-xs font-semibold">
                    <ArrowLeft size={12} /> Volver al tema
                  </button>
                </p>
              ) : "Describe el tema, o parte de una noticia, una entrevista o unos enlaces. La IA propone títulos y enfoques; tú eliges y revisas cada paso."
            }
          >
            {/* Cada fuente tiene su pantalla: así el tema, las ideas, las noticias y la grabación caben sin desplazarse. */}
            {subpantalla === "ideas" && (
              <PantallaIdeas
                brief={ideasBrief}
                onBrief={(c) => { setIdeasBrief((b) => ({ ...b, ...c })); if (c.temas !== undefined) { setTopic(c.temas); setIdeaElegida(null); setOptions(null); } }}
                llenando={llenandoIdeas}
                onAutollenar={() => startLlenar(async () => {
                  const r = await autollenarPreguntas({ tema: ideasBrief.temas ?? "", seccion: categories.find((c) => c.id === categoryId)?.name, modelo: modelo || undefined });
                  if (!r.ok) return setIdeasError(r.error);
                  setIdeasError("");
                  setIdeasBrief((b) => ({ ...r.brief, temas: b.temas }));
                })}
                onBuscar={findIdeas}
                buscando={searchingIdeas}
                ocupado={generating}
                error={ideasError}
                ideas={ideas}
                picked={ideaElegida}
                onPick={(i) => {
                  // En una tarea del consejo la idea se suma al tema; si no, lo reemplaza.
                  if (pieza) setTopic((t) => (t.includes(i.title) ? t : `${t.trim()}\n\nIdea sugerida: ${i.title}. ${i.angle}`.trim()));
                  else setTopic(`${i.title}. ${i.angle}`);
                  setIdeaElegida(i.title);
                  setOptions(null);
                  setFuente(null);
                }}
                filas={filasListas(alto, 150, 195, 1, 3)}
              />
            )}
            {subpantalla === "noticias" && (
              <PantallaNoticias
                consulta={newsQuery}
                onConsulta={setNewsQuery}
                onBuscar={findNews}
                buscando={searchingNews}
                ocupado={generating}
                error={newsError}
                news={news}
                filtro={newsFiltro}
                onFiltro={setNewsFiltro}
                refs={refs}
                isRef={isRef}
                onTema={elegirNoticiaComoTema}
                onRef={toggleRef}
                filas={filasListas(alto, 160, 175, 1, 3)}
              />
            )}
            {subpantalla === "entrevista" && (
              <PantallaEntrevista
                personas={personas}
                onPersonas={setPersonas}
                esEntrevista={esEntrevistaGrabada}
                onEsEntrevista={setEsEntrevistaGrabada}
                despues={quienesDespues}
                onDespues={setQuienesDespues}
                ocupado={audioBusy}
                fase={audioFase}
                error={audioError}
                onArchivo={subirEntrevista}
                filasPersonas={3}
              />
            )}
            {subpantalla === "enlaces" && (
              <PantallaEnlaces texto={urlsTxt} onTexto={setUrlsTxt} onCargar={cargarEnlaces} cargando={urlsBusy} error={urlsError} />
            )}
            {subpantalla === "documentos" && (
              <PantallaDocumentos cargados={material.filter((m) => m.kind === "documento").map((m) => m.title)} ocupado={docsBusy} error={docsError} onArchivos={cargarDocumentos} />
            )}
            {subpantalla === "revision" && matRev && idxRev !== null && (
              matRev.segmentos?.length ? (
                <SegmentosEditor
                  material={matRev}
                  filas={filasListas(alto, 40, 135, 1, 5)}
                  onChange={(nuevo) => {
                    setMaterial((x) => x.map((y, k) => (k === idxRev ? nuevo : y)));
                    setOptions(null);
                  }}
                />
              ) : (
                <div className="flex min-h-0 flex-1 flex-col gap-2">
                  <textarea
                    value={matRev.text}
                    onChange={(e) => setMaterial((x) => x.map((y, k) => (k === idxRev ? { ...y, text: e.target.value } : y)))}
                    aria-label="Texto de la fuente"
                    className={`${input} min-h-[8rem] flex-1 resize-none text-sm leading-relaxed`}
                  />
                  {matRev.url && <a href={matRev.url} target="_blank" rel="noopener noreferrer" className="lx-link shrink-0 text-xs">Abrir enlace ↗</a>}
                </div>
              )
            )}

            {subpantalla === null && !enPantallaOpciones && (
              <div className="grid min-h-0 flex-1 gap-4 @2xl:grid-cols-[minmax(0,3fr)_minmax(0,2fr)] @2xl:items-stretch">
                <div className="flex min-h-0 min-w-0 flex-col gap-2.5">
<div className="relative flex min-h-0 flex-1 flex-col">
                  <textarea
                    autoFocus
                    value={topic}
                    onChange={(e) => setTopic(e.target.value)}
                    aria-label="Tema de la nota"
                    placeholder="Cuéntale a la IA de qué trata la nota. Ej.: el precio del novillo gordo subió 4 % en Medellín en septiembre según la Central Ganadera; menor entrada de ganado del Magdalena Medio…"
                    className={`${input} min-h-[7rem] flex-1 resize-none pb-12 text-base leading-relaxed`}
                  />
                  <BotonVoz valor={topic} alCambiar={setTopic} etiqueta="Dictar el tema con la voz" className="absolute bottom-3 right-3" />
                  </div>
                  <p className="flex shrink-0 flex-wrap items-center justify-between gap-x-4 gap-y-0.5 text-xs text-[var(--fg-muted)]">
                    <span>Cuanto más concreto (qué pasó, dónde, cuándo y según quién), mejores serán los títulos.</span>
                    <span className={`tabular-nums font-medium ${topic.trim().length >= 10 || material.length > 0 ? "text-[#16a34a]" : ""}`} aria-live="polite">
                      {material.length > 0 ? "✓ Hay material cargado" : topic.trim().length >= 10 ? `✓ ${topic.trim().length} caracteres` : `${topic.trim().length} / 10 mínimo`}
                    </span>
                  </p>
                  {material.length > 0 && (
                    <Carrusel
                      etiqueta="Material cargado"
                      items={material}
                      filas={filasListas(alto, 202, 52, 1, 4)}
                      maxColumnas={1}
                      anchoMinimo={200}
                      separacion="gap-1.5"
                      render={(m, i) => (
                        <div className="flex flex-wrap items-center gap-x-2 gap-y-1 rounded-[var(--radius)] border border-[var(--border)] bg-[var(--bg-2)] px-3 py-2">
                          <span className="rounded-full bg-[var(--accent)]/12 px-2 py-0.5 text-[0.6875rem] font-semibold uppercase tracking-wide text-[var(--accent)]">
                            {m.kind === "entrevista" ? "Entrevista" : m.kind === "documento" ? "Documento" : "Enlace"}
                          </span>
                          <span className="min-w-0 flex-1 truncate text-sm font-semibold" title={m.title}>{m.title}</span>
                          <span className="text-xs text-[var(--fg-muted)]">{m.segmentos?.length ? `${m.segmentos.length} intervenciones · ` : ""}{m.text.length.toLocaleString("es-CO")} car.</span>
                          <button type="button" onClick={() => setRevisando(i)} className="lx-link text-xs font-semibold">
                            {m.segmentos?.length ? "Revisar quién dijo qué" : "Ver y corregir"}
                          </button>
                          <button type="button" onClick={() => { setMaterial((x) => x.filter((_, k) => k !== i)); setOptions(null); }} className="lx-link text-xs">Quitar</button>
                        </div>
                      )}
                    />
                  )}
                </div>
                <div className="flex min-h-0 min-w-0 flex-col gap-3">
                <FuenteCards
                  onElegir={setFuente}
                  notas={{
                    ideas: ideaElegida ? "Tema elegido" : ideas ? `${ideas.ideas.length} temas` : undefined,
                    noticias: refs.length ? `${refs.length} referencia${refs.length > 1 ? "s" : ""}` : news ? `${news.length} resultados` : undefined,
                    entrevista: material.some((m) => m.kind === "entrevista") ? "Cargada" : undefined,
                    documentos: material.some((m) => m.kind === "documento") ? `${material.filter((m) => m.kind === "documento").length} de ${MAX_DOCUMENTOS}` : undefined,
                    enlaces: material.some((m) => m.kind === "enlace") ? `${material.filter((m) => m.kind === "enlace").length} cargados` : undefined,
                  }}
                />
                {mode === "ia" && modelosEditor && <TarjetaModelo modelos={modelosEditor.modelos} sinClave={modelosEditor.sinClave} valor={modelo} onCambiar={setModelo} esAdmin={esAdmin} deshabilitado={generating} />}
                {mode === "ia" && <TarjetaEstilo estado={estiloAhora} info={estiloInfo} alCambiar={setEstiloAhora} escritores={escritores} elegido={estiloDe} onElegir={setEstiloDe} />}
                </div>
              </div>
            )}

            {options && enPantallaOpciones && (
              <>
                {/* Las dos elecciones en una sola hoja: título a la izquierda y enfoque a la derecha. */}
                <div className="grid items-start gap-3 @2xl:grid-cols-2">
                  <section aria-labelledby="op-titulo" className="flex flex-col gap-2 rounded-[var(--radius-lg)] border border-[var(--border)] p-3.5">
                    <div className="flex items-baseline justify-between gap-2">
                      <h3 id="op-titulo" className="lx-kicker text-[var(--accent)]">1 · Título</h3>
                      <span className="text-xs text-[var(--fg-muted)]">{title.trim().length >= 5 ? <span className="font-medium text-[#16a34a]">✓ Elegido</span> : "Elige uno o escribe el tuyo"}</span>
                    </div>
                    <div role="radiogroup" aria-labelledby="op-titulo" className="flex flex-col gap-1.5">
                      {options.titles.map((t) => (
                        <button
                          key={t}
                          type="button"
                          role="radio"
                          aria-checked={title === t}
                          onClick={() => setTitle(t)}
                          className={`flex items-start gap-2.5 rounded-[var(--radius)] border px-3 py-1.5 text-left transition focus-visible:outline-2 focus-visible:outline-offset-2 ${
                            title === t ? "border-[var(--accent)] bg-[var(--accent)]/8" : "border-[var(--border)] hover:border-[var(--accent)]"
                          }`}
                        >
                          <Punto on={title === t} />
                          <span className="min-w-0 flex-1 text-[0.88rem] font-semibold leading-snug">{t}</span>
                          <span className="mt-0.5 shrink-0 text-[0.7rem] tabular-nums text-[var(--fg-muted)]">{t.length}</span>
                        </button>
                      ))}
                    </div>
                    <input
                      value={title}
                      onChange={(e) => setTitle(e.target.value)}
                      placeholder="O escribe el tuyo"
                      aria-label="Título propio"
                      className={`${input} !py-2 text-base font-semibold`}
                    />
                    <Counter value={title.length} min={15} max={65} />
                  </section>

                  <section aria-labelledby="op-enfoque" className="flex flex-col gap-2 rounded-[var(--radius-lg)] border border-[var(--border)] p-3.5">
                    <div className="flex items-baseline justify-between gap-2">
                      <h3 id="op-enfoque" className="lx-kicker text-[var(--accent)]">2 · Enfoque</h3>
                      <span className="text-xs text-[var(--fg-muted)]">Cómo contar la nota · opcional</span>
                    </div>
                    {/* Los enfoques (y «Sin enfoque especial») van por páginas si no caben. */}
                    <Carrusel
                      etiqueta="Enfoques propuestos"
                      items={[...options.contexts, null]}
                      filas={filasListas(alto, 185, 66, 2, 5)}
                      maxColumnas={1}
                      anchoMinimo={200}
                      separacion="gap-1.5"
                      render={(c, i) => c ? (
                        <button
                          type="button"
                          aria-pressed={pickedContext === i}
                          onClick={() => {
                            setPickedContext(i);
                            setContext(c.text);
                          }}
                          className={`flex w-full items-start gap-2.5 rounded-[var(--radius)] border px-3 py-2.5 text-left transition focus-visible:outline-2 focus-visible:outline-offset-2 ${
                            pickedContext === i ? "border-[var(--accent)] bg-[var(--accent)]/8" : "border-[var(--border)] hover:border-[var(--accent)]"
                          }`}
                        >
                          <Punto on={pickedContext === i} />
                          <span className="min-w-0 flex-1">
                            <span className="block text-sm font-semibold leading-snug">{c.label}</span>
                            <span className="mt-0.5 line-clamp-2 block text-[0.78rem] leading-snug text-[var(--fg-muted)]" title={c.text}>{c.text}</span>
                          </span>
                        </button>
                      ) : (
                        <button
                          type="button"
                          aria-pressed={pickedContext === -1}
                          onClick={() => {
                            setPickedContext(-1);
                            setContext("");
                          }}
                          className={`flex w-full items-center gap-2.5 rounded-[var(--radius)] border px-3 py-2 text-left text-sm transition focus-visible:outline-2 focus-visible:outline-offset-2 ${
                            pickedContext === -1 ? "border-[var(--accent)] bg-[var(--accent)]/8 font-semibold" : "border-dashed border-[var(--border)] text-[var(--fg-muted)] hover:border-[var(--accent)]"
                          }`}
                        >
                          <Punto on={pickedContext === -1} />
                          Sin enfoque especial
                        </button>
                      )}
                    />
                    <textarea
                      value={context}
                      onChange={(e) => {
                        setContext(e.target.value);
                        setPickedContext(null);
                      }}
                      rows={2}
                      placeholder="O escribe el tuyo"
                      aria-label="Enfoque propio"
                      className={`${input} resize-none !py-2 text-sm leading-relaxed`}
                    />
                  </section>
                </div>

                <label className="flex flex-col gap-1">
                  <span className="lx-kicker text-[var(--fg-muted)]">Cómo quieres que se escriba (opcional)</span>
                  <input
                    value={instrucciones}
                    onChange={(e) => setInstrucciones(e.target.value)}
                    placeholder="Ej.: tono formal, abre con la declaración del ministro, cita sus palabras, no te desvíes a otros temas"
                    className={`${input} !py-2 text-sm`}
                  />
                </label>

                {generated && (
                  <p className="flex flex-wrap items-center gap-x-3 gap-y-1 text-xs text-[var(--fg-muted)]">
                    Ya hay un borrador: «Siguiente» para revisarlo.
                    <button type="button" onClick={generate} disabled={generating} className="lx-link inline-flex items-center gap-1 font-semibold disabled:opacity-60">
                      {generating ? <Loader2 size={12} className="animate-spin" /> : <RotateCcw size={12} />} Volver a generar con esta elección
                    </button>
                  </p>
                )}
              </>
            )}
          </Step>
        )}

        {current.key === "titulo" && (
          <Step centrado title="¿Cuál es el título?" hint="Claro y concreto: lo que verá el lector y Google. Ideal entre 15 y 65 caracteres.">
            <input
              autoFocus
              value={title}
              onChange={(e) => setTitle(e.target.value)}
              onKeyDown={(e) => e.key === "Enter" && (e.preventDefault(), next())}
              placeholder="El precio del novillo gordo sube 4 % en Medellín"
              className={`${input} lx-display text-xl font-semibold sm:text-2xl`}
            />
            <Counter value={title.length} min={15} max={65} />
          </Step>
        )}

        {current.key === "resumen" && (
          <Step centrado title="Resume la noticia" hint="Dos o tres líneas que expliquen por qué importa. Es la entradilla y, por defecto, la descripción en buscadores.">
            <textarea
              autoFocus
              value={excerpt}
              onChange={(e) => setExcerpt(e.target.value)}
              rows={3}
              placeholder="La Central Ganadera reportó un alza del 4 % frente a agosto por menor oferta…"
              className={`${input} resize-y text-base leading-relaxed`}
            />
            <Counter value={excerpt.length} min={70} max={155} />
          </Step>
        )}

        {current.key === "claves" && (
          <Step centrado title="Palabras clave" hint="Temas de la nota, sacados del documento. Toca una sugerencia para añadirla, o escribe una y pulsa Enter o coma. Ayudan a relacionar artículos y al buscador interno.">
            {(() => {
              const sugeridas = extraerPalabrasClave(body, title, 8).filter((t) => !tags.includes(t));
              return sugeridas.length ? (
                <div className="flex flex-wrap items-center gap-2 text-sm">
                  <span className="text-xs font-semibold uppercase tracking-[0.12em] text-[var(--fg-muted)]">Del documento:</span>
                  {sugeridas.map((t) => (
                    <button key={t} type="button" onClick={() => addTags(t)} className="rounded-full border border-dashed border-[var(--accent)] px-3 py-1 text-[var(--accent)] hover:bg-[var(--accent)] hover:text-white">
                      + {t}
                    </button>
                  ))}
                  {tags.length < 12 && sugeridas.length > 1 && (
                    <button type="button" onClick={() => addTags(sugeridas.slice(0, Math.max(0, 6 - tags.length) || 1).join(","))} className="text-xs font-semibold underline">
                      Añadir las sugeridas
                    </button>
                  )}
                </div>
              ) : !body.trim() ? (
                <p className="text-xs text-[var(--fg-muted)]">Escribe el documento (paso anterior) y aquí aparecerán palabras clave sugeridas a partir del texto.</p>
              ) : null;
            })()}
            <div className={`${input} flex flex-wrap items-center gap-2 py-2`}>
              {tags.map((t) => (
                <span key={t} className="lx-chip inline-flex items-center gap-1">
                  {t}
                  <button
                    type="button"
                    aria-label={`Quitar ${t}`}
                    onClick={() => setTags(tags.filter((x) => x !== t))}
                  >
                    <X size={12} />
                  </button>
                </span>
              ))}
              <input
                autoFocus
                value={tagDraft}
                onChange={(e) => {
                  const v = e.target.value;
                  if (v.includes(",")) addTags(v);
                  else setTagDraft(v);
                }}
                onKeyDown={(e) => {
                  if (e.key === "Enter") {
                    e.preventDefault();
                    if (tagDraft.trim()) addTags(tagDraft);
                    else next();
                  } else if (e.key === "Backspace" && !tagDraft && tags.length) {
                    setTags(tags.slice(0, -1));
                  }
                }}
                onBlur={() => tagDraft.trim() && addTags(tagDraft)}
                placeholder={tags.length ? "Añadir otra…" : "precio del ganado, Medellín, novillo"}
                className="min-w-[10rem] flex-1 border-0 bg-transparent py-1 outline-none"
              />
            </div>
            <p className="text-xs" style={{ color: tags.length >= 3 && tags.length <= 6 ? "#16a34a" : undefined }}><span className={tags.length >= 3 && tags.length <= 6 ? "" : "text-[var(--fg-muted)]"}>{tags.length} de 12 · ideal entre 3 y 6{tags.length >= 3 && tags.length <= 6 ? " ✓" : ""}</span></p>
          </Step>
        )}

        {current.key === "seccion" && (
          <Step ancho="xl" title="¿Dónde se publica?" hint="Dos pasos: 1. elige una o varias secciones (la primera es la principal) y 2. si va destacada en la portada del sitio (opcional).">
            <SectionTree
              options={categories}
              value={categoryId}
              onChange={(id) => { setCategoryId(id); setRegion(""); setDepto(""); }}
              adicionales={otras.map((sl) => categories.find((c) => c.slug === sl)?.id).filter((x): x is string => !!x)}
              onAdicionales={(ids) => setOtras(ids.map((id) => categories.find((c) => c.id === id)?.slug).filter((x): x is string => !!x))}
              sugeridas={seccionesSugeridas}
              extra={regionesId ? { categoriaId: regionesId, items: itemsRegiones, value: valorRegion, onPick: elegirRegion } : undefined}
              despues={
                <>
                  
                  {/* 3 · Lugar en la portada del sitio (solo con permiso «portada»). */}
              <TarjetaDecision n={2} titulo="¿Va destacada en la portada?" ayuda={!canPortada ? "Tu cuenta no ubica notas en la portada: un editor lo hace al publicar." : portadaVencida ? "Esta nota tiene más de 3 días publicada: la portada la muestra por fecha y ya no puede ir de principal ni segunda." : portadaPos === "0" ? (status === "publicado" ? "Es la nota grande de arriba (durante 3 días desde que se publicó)." : "Será la nota grande de arriba cuando se publique; hasta entonces la principal de hoy no se mueve.") : portadaPos === "1" ? (status === "publicado" ? "Va junto a la principal (durante 3 días desde que se publicó)." : "Irá junto a la principal cuando se publique.") : "Normal: entra a la portada por fecha, como cualquier nota."}>
                {canPortada && (
                  <div id="pt-sitio" role="radiogroup" aria-label="Lugar en la portada del sitio" className="grid w-full grid-cols-3 gap-1 rounded-full border border-[var(--border)] bg-[var(--surface-2)]/60 p-1">
                    {([
                      ["none", "Normal", "Sin destacar", "Entra por fecha, como cualquier nota."],
                      ["0", "Principal", "Principal", "La nota grande de arriba."],
                      ["1", "Segunda", "Segunda", "Junto a la principal."],
                    ] as const).map(([v, , t, d]) => (
                      <button key={v} type="button" role="radio" aria-checked={portadaPos === v} title={d} disabled={portadaVencida && v !== "none"} onClick={() => { setPortadaPos(v); setPortadaTocada(true); }}
                        className={`rounded-full px-2 py-1.5 text-center text-sm font-medium transition disabled:cursor-not-allowed disabled:opacity-40 ${portadaPos === v ? "bg-[var(--accent)] text-[var(--accent-fg,#fff)] shadow-sm" : "text-[var(--fg-muted)] hover:text-[var(--fg)]"}`}>
                        {t}
                      </button>
                    ))}
                  </div>
                )}
              </TarjetaDecision>
              {canPortada && (esOpinion || esColumnaDestacada) && (
                <TarjetaDecision n={3} titulo="¿Es la columna destacada?" ayuda={columnaDest ? "Saldrá en «Columna destacada» (arriba de «Lo más leído»), en lugar de la que está hoy. Al guardar o publicar." : "Opcional: ponla en el recuadro «Columna destacada» de la portada, en lugar de la actual."}>
                  <div role="radiogroup" aria-label="Columna destacada" className="grid w-full grid-cols-2 gap-1 rounded-full border border-[var(--border)] bg-[var(--surface-2)]/60 p-1">
                    {([[false, "No"], [true, "Sí, destacarla"]] as const).map(([v, t]) => (
                      <button key={t} type="button" role="radio" aria-checked={columnaDest === v} onClick={() => { setColumnaDest(v); setColumnaTocada(true); }}
                        className={`rounded-full px-2 py-1.5 text-center text-sm font-medium transition ${columnaDest === v ? "bg-[var(--accent)] text-[var(--accent-fg,#fff)] shadow-sm" : "text-[var(--fg-muted)] hover:text-[var(--fg)]"}`}>
                        {t}
                      </button>
                    ))}
                  </div>
                </TarjetaDecision>
              )}
                </>
              }
            />
          </Step>
        )}

        {current.key === "documento" && (
          <Step ancho="xl" title="Escribe tu nota" hint="Título, bajada y cuerpo en una sola página, con las herramientas de un procesador de texto. Es el paso principal para escribir.">
            <div className="flex shrink-0 justify-end">
              <button type="button" onClick={abrirAmpliado} className="lx-link inline-flex items-center gap-1.5 text-xs font-semibold"><Maximize2 size={14} aria-hidden /> Ampliar para leer y editar mejor</button>
            </div>
            {ampliado ? (
              createPortal(
                <div role="dialog" aria-modal="true" aria-label="Nota ampliada" className="fixed inset-0 z-[70] flex flex-col bg-[#e4e7e5] text-[#1b1b1b]">
                  <div className="flex shrink-0 items-center justify-between gap-3 border-b border-black/10 bg-white px-4 py-2.5 text-[#1b1b1b]">
                    <p className="truncate text-sm font-semibold">{title || "Nota sin título"}</p>
                    <div className="flex items-center gap-2">
                      {savedId && <button type="button" onClick={() => (verComentarios ? setVerComentarios(false) : abrirComentarios())} className="lx-btn lx-btn-ghost !px-3 !py-1.5 text-xs"><MessageSquare size={14} /> Comentarios{nuevos > 0 && !verComentarios ? <span aria-hidden className="ml-1 size-2 rounded-full bg-red-600" /> : null}</button>}
                      <button type="button" autoFocus onClick={cerrarAmpliado} className="lx-btn lx-btn-ghost !px-3 !py-1.5 text-xs"><Minimize2 size={14} /> Reducir (Esc)</button>
                    </div>
                  </div>
                  <div className="flex min-h-0 flex-1">
                  <div className="min-h-0 flex-1 overflow-y-auto"><div className="p-3 sm:p-8">
              <article data-comentable className={`mx-auto w-full ${ampliado ? "max-w-5xl" : "max-w-3xl"} rounded-sm bg-white text-[#1b1b1b] shadow-[0_1px_3px_rgba(0,0,0,.18),0_10px_30px_rgba(0,0,0,.08)]`}>
                    <div className="px-6 pb-2 pt-8 sm:px-14 sm:pt-12">
                      <label className="lx-kicker text-[#6b756f]" htmlFor="doc-titulo">Título</label>
                      <textarea id="doc-titulo" value={title} onChange={(e) => setTitle(e.target.value)} rows={1} placeholder="Título de la nota"
                        className="mt-1 w-full resize-none bg-transparent text-3xl font-bold leading-tight outline-none [field-sizing:content] placeholder:text-black/25" />
                      <label className="lx-kicker mt-5 block text-[#6b756f]" htmlFor="doc-bajada">Bajada (sumario)</label>
                      <textarea id="doc-bajada" value={excerpt} onChange={(e) => setExcerpt(e.target.value)} rows={2} placeholder="Dos líneas que resuman la nota"
                        className="mt-1 w-full resize-none bg-transparent text-lg italic leading-snug text-[#3f4a44] outline-none [field-sizing:content] placeholder:text-black/25" />
                      <hr className="mt-4 border-black/10" />
                      <p className="lx-kicker mt-4 text-[#6b756f]">Cuerpo</p>
                    </div>
                    <div className="px-3 pb-10 sm:px-12">
                      <EditorCuerpo papel articleId={savedId} value={body} onChange={setBody} imagenIA={imagenParaCuerpo} placeholder="Primer párrafo con lo más importante…"
                        resumen={<>{words} palabras · {Math.max(1, Math.round(words / 200))} min</>} />
                    </div>
                  </article>
                  </div></div>
                  {verComentarios && savedId && <aside className="w-[22rem] max-w-[45vw] shrink-0 overflow-y-auto border-l border-black/10 bg-white p-3 text-[#1b1b1b]"><ComentariosNota articleId={savedId} esAdmin={esAdmin} /></aside>}
                  </div>
                </div>,
                ampliado,
              )
            ) : (
              <div className="min-h-0 flex-1 rounded-[var(--radius-lg)] bg-[#e4e7e5] pantalla:overflow-y-auto"><div className="p-3 sm:p-6">
              <article data-comentable className={`mx-auto w-full ${ampliado ? "max-w-5xl" : "max-w-3xl"} rounded-sm bg-white text-[#1b1b1b] shadow-[0_1px_3px_rgba(0,0,0,.18),0_10px_30px_rgba(0,0,0,.08)]`}>
                <div className="px-6 pb-2 pt-8 sm:px-14 sm:pt-12">
                  <label className="lx-kicker text-[#6b756f]" htmlFor="doc-titulo">Título</label>
                  <textarea id="doc-titulo" value={title} onChange={(e) => setTitle(e.target.value)} rows={1} placeholder="Título de la nota"
                    className="mt-1 w-full resize-none bg-transparent text-3xl font-bold leading-tight outline-none [field-sizing:content] placeholder:text-black/25" />
                  <label className="lx-kicker mt-5 block text-[#6b756f]" htmlFor="doc-bajada">Bajada (sumario)</label>
                  <textarea id="doc-bajada" value={excerpt} onChange={(e) => setExcerpt(e.target.value)} rows={2} placeholder="Dos líneas que resuman la nota"
                    className="mt-1 w-full resize-none bg-transparent text-lg italic leading-snug text-[#3f4a44] outline-none [field-sizing:content] placeholder:text-black/25" />
                  <hr className="mt-4 border-black/10" />
                  <p className="lx-kicker mt-4 text-[#6b756f]">Cuerpo</p>
                </div>
                <div className="px-3 pb-10 sm:px-12">
                  <EditorCuerpo papel articleId={savedId} value={body} onChange={setBody} imagenIA={imagenParaCuerpo} placeholder="Primer párrafo con lo más importante…"
                    resumen={<>{words} palabras · {Math.max(1, Math.round(words / 200))} min</>} />
                </div>
              </article>
              </div></div>
            )}
            {mode === "ia" && generated && (
              // Si el borrador no convence, se le dice a la IA cómo reescribirlo (tono, enfoque, qué citar…).
              <div className="flex shrink-0 flex-wrap items-center gap-2">
<div className="relative flex min-w-0 flex-1">
                <input
                  value={instrucciones}
                  onChange={(e) => setInstrucciones(e.target.value)}
                  onKeyDown={(e) => {
                    if (e.key === "Enter") {
                      e.preventDefault();
                      if (!generating) regenerate("body");
                    }
                  }}
                  aria-label="Instrucciones para la IA"
                  placeholder="¿No te gusta? Dile a la IA cómo escribirlo: más corto, tono formal, cita más al ministro, enfócate en…"
                  className={`${input} min-w-0 flex-1 !py-2 !pr-12 text-sm`}
                />
                <BotonVoz valor={instrucciones} alCambiar={setInstrucciones} etiqueta="Dictar instrucciones con la voz" className="absolute right-1 top-1/2 -translate-y-1/2 !size-8" />
                </div>
                <button type="button" onClick={() => regenerate("body")} disabled={generating} className="lx-btn">
                  {generating ? <Loader2 size={15} className="animate-spin" /> : <Sparkles size={15} />}
                  {generating ? "Reescribiendo…" : "Reescribir con IA"}
                </button>
              </div>
            )}
            <PanelRelacionadas title={title} excerpt={excerpt} body={body} excluirId={savedId || undefined} alCambiar={setBody} />
            <div className="flex shrink-0 items-center gap-3">
              <div className="relative h-1.5 flex-1 overflow-hidden rounded-full bg-[var(--border)]" role="meter" aria-valuenow={words} aria-valuemin={0} aria-valuemax={400} aria-label="Palabras">
                <span className="absolute inset-y-0 left-0 rounded-full transition-all duration-300" style={{ width: `${Math.min(100, (words / 400) * 100)}%`, background: words >= 250 ? "#16a34a" : "#d97706" }} />
              </div>
              <span className="text-xs text-[var(--fg-muted)]">{words >= 250 ? "Buena longitud ✓" : "Se recomiendan al menos 250"}</span>
            </div>
          </Step>
        )}

        {current.key === "grafica" && (
          <Step ancho="xl" title="Gráfica con datos" hint="Opcional. La IA busca cifras en la web o interpreta tu Excel o CSV, la dibuja y tú eliges el tipo. La ves aquí antes de insertarla en la nota.">
            {/* Controles a la izquierda, la gráfica a la derecha: se ven a la vez, sin bajar. */}
            <div className="grid min-h-0 flex-1 gap-4 @2xl:grid-cols-2 @2xl:grid-rows-[minmax(0,1fr)]">
              <div className="flex flex-col gap-3 @2xl:self-start">
                <label className="flex flex-col gap-1.5">
                  <span className="lx-kicker text-[var(--fg-muted)]">¿Qué quieres graficar?</span>
                  <textarea
                    value={chartTopic}
                    onChange={(e) => setChartTopic(e.target.value)}
                    rows={2}
                    placeholder={title ? `Ej.: ${title}` : "Ej.: precio del novillo gordo por mes en 2026"}
                    className={`${input} resize-y text-sm`}
                  />
                </label>
                <div role="radiogroup" aria-label="Tipo de gráfica" className="flex flex-col gap-1.5">
                  <span className="lx-kicker text-[var(--fg-muted)]">Tipo de gráfica</span>
                  <div className="flex flex-wrap gap-1.5">
                    {TIPOS_GRAFICA.map((t) => (
                      <button
                        key={t.id}
                        type="button"
                        role="radio"
                        aria-checked={tipoGrafica === t.id}
                        title={t.hint}
                        onClick={() => cambiarTipo(t.id)}
                        className={`inline-flex items-center gap-1.5 rounded-full border px-3 py-1.5 text-xs font-medium transition ${tipoGrafica === t.id ? "border-[var(--accent)] bg-[var(--accent)] text-[var(--accent-fg)]" : "border-[var(--border)] bg-[var(--bg-2)] hover:border-[var(--accent)]"}`}
                      >
                        {(() => { const I = ({ auto: Wand2, vertical: BarChart3, horizontal: BarChartHorizontal, histograma: BarChart4, line: LineChart, area: AreaChart, torta: PieChart, dona: Donut } as const)[t.id]; return <I size={13} aria-hidden />; })()}
                        {t.label}
                      </button>
                    ))}
                  </div>
                  <p className="text-xs text-[var(--fg-muted)]">{TIPOS_GRAFICA.find((t) => t.id === tipoGrafica)?.hint}. {chart ? "Cambiar el tipo redibuja la misma gráfica." : ""}</p>
                </div>
                <button type="button" onClick={makeChart} disabled={chartBusy} className="lx-btn self-start">
                  {chartBusy ? <Loader2 size={15} className="animate-spin" /> : <Sparkles size={15} />}
                  {chartBusy ? "Buscando datos y dibujando…" : chart ? "Buscar otros datos" : "Generar gráfica"}
                </button>
                <div className="flex flex-col gap-2 rounded-[var(--radius)] border border-dashed border-[var(--border-strong)] p-3">
                  <span className="lx-kicker text-[var(--fg-muted)]">O sube tus datos</span>
                  <label
                    onDragOver={(e) => e.preventDefault()}
                    onDrop={(e) => { e.preventDefault(); void subirHoja(e.dataTransfer.files?.[0]); }}
                    className="flex cursor-pointer items-center gap-3 rounded-[var(--radius)] bg-[var(--surface-2)]/60 px-3 py-3 text-sm transition hover:bg-[var(--surface-2)]"
                  >
                    <FileSpreadsheet size={22} aria-hidden className="shrink-0 text-[#1d6f42]" />
                    <span className="min-w-0">
                      <strong className="block">{hoja ? hoja.nombre : "Excel (.xlsx) o CSV"}</strong>
                      <span className="text-xs text-[var(--fg-muted)]">{hoja ? `${hoja.tabla.length} filas leídas · toca para cambiar el archivo` : "Arrástralo aquí o toca para elegirlo. La IA lo interpreta y las cifras salen tal cual de tu archivo."}</span>
                    </span>
                    <input type="file" accept=".xlsx,.csv,.tsv,text/csv" className="sr-only" onChange={(e) => { void subirHoja(e.target.files?.[0]); e.target.value = ""; }} />
                  </label>
                  {hoja && (
                    <>
                      <div className="max-h-36 overflow-auto rounded border border-[var(--border)] text-[0.7rem]">
                        <table className="w-full border-collapse">
                          <tbody>
                            {hoja.tabla.slice(0, 6).map((f, i) => (
                              <tr key={i} className={i === 0 ? "bg-[var(--surface-2)] font-semibold" : ""}>
                                {f.slice(0, 6).map((c, j) => <td key={j} className="border-b border-[var(--border)] px-1.5 py-1 whitespace-nowrap">{c}</td>)}
                              </tr>
                            ))}
                          </tbody>
                        </table>
                      </div>
                      <input value={fuenteHoja} onChange={(e) => setFuenteHoja(e.target.value)} placeholder="¿De dónde salen los datos? (p. ej. DANE, ENA 2025)" className={`${input} text-sm`} />
                      <div className="flex flex-wrap gap-2">
                        <button type="button" onClick={() => graficarHoja()} disabled={chartBusy} className="lx-btn lx-btn-ghost self-start !min-h-9 text-xs">
                          <RefreshCw size={14} aria-hidden /> Volver a graficar el archivo
                        </button>
                        <button type="button" onClick={quitarHoja} disabled={chartBusy} className="lx-btn lx-btn-ghost self-start !min-h-9 text-xs">
                          <Trash2 size={14} aria-hidden /> Quitar archivo
                        </button>
                      </div>
                    </>
                  )}
                </div>
                {chartError && <p role="alert" className="text-sm text-[var(--danger,#b4442e)]">{chartError}</p>}
              </div>
              <div className="min-h-0 min-w-0">
                {chart ? (
                  <div className="flex h-full min-h-[14rem] flex-col gap-3">
                    <div className="min-h-0 flex-1">
                      <InteractiveChart key={`${chart.chart.type}-${chart.chart.variant ?? ""}-${chart.chart.title}`} spec={chart.chart} compacto />
                    </div>
                    <details className="text-xs text-[var(--fg-muted)]">
                      <summary className="cursor-pointer">
                        {chart.sources.length ? <>Datos que encontró la IA en la web: <strong>verifica las fuentes antes de publicar.</strong></> : <>Datos de tu archivo: las cifras salen tal cual de la tabla.</>}
                      </summary>
                      <p className="mt-1.5">{chart.sourceNote}</p>
                      <ul className="mt-1.5 flex flex-wrap gap-x-3 gap-y-1">
                        {chart.sources.map((x) => (
                          <li key={x.url}><a href={x.url} target="_blank" rel="noreferrer" className="lx-link">{x.title} ↗</a></li>
                        ))}
                      </ul>
                    </details>
                    <div className="flex flex-wrap items-center gap-2">
                      <button type="button" onClick={insertChart} className="lx-btn">
                        <Check size={15} /> {tokenInsertado ? "Actualizar en la nota" : "Insertar en la nota"}
                      </button>
                      {tokenInsertado && (
                        <>
                          <span className="text-xs font-medium text-[#16a34a]">✓ Ya está en la nota</span>
                          <button type="button" onClick={quitarGrafica} className="lx-link text-xs">Quitar de la nota</button>
                        </>
                      )}
                    </div>
                  </div>
                ) : (
                  <div className="grid h-full min-h-[12rem] place-items-center rounded-[var(--radius)] border border-dashed border-[var(--border-strong)] bg-[var(--surface-2)]/50 p-6 text-center text-sm text-[var(--fg-muted)]">
                    {chartBusy ? <span className="inline-flex items-center gap-2"><Loader2 size={16} className="animate-spin" /> Buscando datos y dibujando…</span> : "Aquí verás la gráfica en cuanto la generes."}
                  </div>
                )}
              </div>
            </div>
          </Step>
        )}

        {current.key === "portada" && (
          <Step ancho="xl" title="Imagen de portada" hint="La foto que ilustra la nota en el sitio y al compartirla. Es opcional: sin ella se usa una ilustración con la sección.">
            {/* --- Imagen: la foto a la izquierda y sus ajustes a la derecha --- */}
            <section aria-labelledby="pt-imagen" className="grid gap-4 rounded-[var(--radius-lg)] border border-[var(--border)] p-4 @2xl:grid-cols-[1.4fr_1fr] @2xl:items-start sm:p-5">
              <h3 id="pt-imagen" className="sr-only">Imagen de portada</h3>
              <div
                className="min-w-0"
              >
              <div
                onDragOver={(e) => { e.preventDefault(); setArrastre(true); }}
                onDragLeave={() => setArrastre(false)}
                onDrop={(e) => {
                  e.preventDefault();
                  setArrastre(false);
                  const f = e.dataTransfer.files?.[0];
                  if (f && f.type.startsWith("image/")) void onCover(f);
                }}
                className={`relative aspect-[16/9] max-h-[min(24rem,45dvh)] w-full overflow-hidden rounded-[var(--radius)] border transition ${cover ? "border-[var(--border)]" : "border-dashed"} ${arrastre ? "border-[var(--accent)] bg-[var(--accent)]/10" : "bg-[var(--surface-2)]/60"}`}
              >
                {cover ? (
                  <>
                    {/* eslint-disable-next-line @next/next/no-img-element */}
                    <img src={cover} alt="" className="size-full object-cover" />
                    <div className="absolute inset-x-0 bottom-0 flex items-center justify-end bg-gradient-to-t from-black/60 to-transparent p-3 pt-8">
                      <button type="button" onClick={() => { setCover(""); setCoverAlt(""); setCoverCaption(""); }} className="inline-flex items-center gap-1.5 rounded-full bg-black/45 px-3 py-1.5 text-xs font-medium text-white backdrop-blur transition hover:bg-black/65">
                        <Trash2 size={13} /> Quitar imagen
                      </button>
                    </div>
                  </>
                ) : (
                  <div className="grid size-full place-items-center p-4 text-center">
                    <div className="flex flex-col items-center gap-2">
                      <span className="grid size-14 place-items-center rounded-full bg-[var(--surface)] text-[var(--accent)] shadow-sm"><ImagePlus size={26} aria-hidden /></span>
                      <p className="text-sm font-semibold">Arrastra una foto aquí</p>
                      <p className="text-xs text-[var(--fg-muted)]">o usa las opciones de al lado · ideal 16:9, mínimo 1200 px de ancho</p>
                    </div>
                  </div>
                )}
                {(uploading || genImg) && (
                  <div role="status" className="absolute inset-0 grid place-items-center bg-black/55 text-sm font-medium text-white">
                    <span className="inline-flex items-center gap-2"><Loader2 size={16} className="animate-spin" /> {genImg ? "Generando la imagen… unos 20 segundos" : "Subiendo…"}</span>
                  </div>
                )}
              </div>
              {cover && <div className="mt-4 flex flex-col gap-3 text-sm">
                    <label className="flex flex-col gap-1">
                      <span className="lx-kicker text-[var(--fg-muted)]">Texto alternativo</span>
                      <textarea value={coverAlt} onChange={(e) => setCoverAlt(e.target.value)} rows={2} placeholder="Qué se ve en la foto" className={`${input} resize-none text-sm`} />
                    </label>
                    <div className={`flex flex-col gap-2 rounded-[var(--radius)] border p-3 ${faltaCredito ? "border-[#d97706]/60 bg-[#d97706]/6" : "border-[var(--border)] bg-[var(--surface)]"}`}>
                      <label htmlFor="credito-foto" className="lx-kicker text-[var(--fg-muted)]">Crédito de la foto <span className="text-[#b42318]">*</span></label>
                      <div className="flex flex-wrap gap-1.5" role="group" aria-label="Origen de la foto">
                        {ORIGENES_CREDITO.map((o) => (
                          <button key={o.id} type="button" onClick={() => setCoverCaption(o.texto)} className="rounded-full border border-[var(--border)] bg-[var(--surface)] px-2.5 py-1 text-xs font-medium transition hover:border-[var(--accent)]">{o.etiqueta}</button>
                        ))}
                      </div>
                      <input id="credito-foto" value={coverCaption} onChange={(e) => setCoverCaption(e.target.value.slice(0, 300))} placeholder={FORMATO_CREDITO} aria-invalid={faltaCredito} aria-describedby="credito-foto-ayuda" className={`${input} text-sm`} />
                      <p id="credito-foto-ayuda" className={`text-xs ${faltaCredito ? "font-medium text-[#92400e]" : "text-[var(--fg-muted)]"}`}>
                        {creditoFotoValido(coverCaption) ? "Se muestra bajo la foto en la nota." : `Toda foto lleva crédito. Si la subes tú, escríbelo así: «${FORMATO_CREDITO}». Las de IA y las del archivo ya lo traen.`}
                      </p>
                    </div>
              </div>}
              </div>
              <div className="flex min-w-0 flex-col gap-3 text-sm">
                <div>
                  <p className="lx-kicker text-[var(--fg-muted)]">{cover ? "Imagen elegida" : "Elige cómo poner la imagen"}</p>
                  <p className="mt-0.5 text-xs text-[var(--fg-muted)]">{cover ? "Se publica con esta imagen. Puedes cambiarla con cualquiera de estas opciones." : "Todavía no hay imagen: sube una, elígela de la biblioteca o genérala."}</p>
                </div>
                {imgError && <p role="alert" className="rounded-[var(--radius)] border border-[var(--danger,#b4442e)]/40 bg-[var(--danger,#b4442e)]/8 px-3 py-2 text-sm text-[var(--danger,#b4442e)]">{imgError}</p>}
                <div className="flex flex-col gap-2">
                  <label className="rounded-[var(--radius)] border border-[var(--border)] bg-[var(--surface)] p-3 text-left transition hover:border-[var(--accent)] hover:shadow-[var(--shadow)] focus-visible:outline-2 focus-visible:outline-offset-2 disabled:cursor-not-allowed disabled:opacity-60 flex cursor-pointer items-center gap-3">
                    <span className="grid size-10 shrink-0 place-items-center rounded-full bg-[var(--accent)] text-[var(--accent-fg,#fff)]"><ImagePlus size={18} aria-hidden /></span>
                    <span className="min-w-0"><span className="block font-semibold">Subir foto</span><span className="block text-xs text-[var(--fg-muted)]">Desde tu computador o teléfono</span></span>
                    <input type="file" accept="image/*" className="hidden" onChange={(e) => { const f = e.target.files?.[0]; e.target.value = ""; if (f) void onCover(f); }} />
                  </label>
                  <button type="button" onClick={() => setBiblioteca(true)} disabled={genImg || uploading} className="rounded-[var(--radius)] border border-[var(--border)] bg-[var(--surface)] p-3 text-left transition hover:border-[var(--accent)] hover:shadow-[var(--shadow)] focus-visible:outline-2 focus-visible:outline-offset-2 disabled:cursor-not-allowed disabled:opacity-60 flex items-center gap-3">
                    <span className="grid size-10 shrink-0 place-items-center rounded-full bg-[var(--surface-2)] text-[var(--accent)]"><Images size={18} aria-hidden /></span>
                    <span className="min-w-0"><span className="block font-semibold">Elegir de la biblioteca</span><span className="block text-xs text-[var(--fg-muted)]">Imágenes ya subidas al panel</span></span>
                  </button>
                  <button type="button" onClick={makeCover} disabled={genImg || uploading} className="rounded-[var(--radius)] border border-[var(--border)] bg-[var(--surface)] p-3 text-left transition hover:border-[var(--accent)] hover:shadow-[var(--shadow)] focus-visible:outline-2 focus-visible:outline-offset-2 disabled:cursor-not-allowed disabled:opacity-60 flex items-center gap-3">
                    <span className="grid size-10 shrink-0 place-items-center rounded-full bg-[var(--surface-2)] text-[var(--accent)]"><Sparkles size={18} aria-hidden /></span>
                    <span className="min-w-0"><span className="block font-semibold">{cover ? "Generar otra con IA" : "Generar con IA"}</span><span className="block text-xs text-[var(--fg-muted)]">Realista, 16:9, rotulada «imagen generada con IA»</span></span>
                  </button>
                </div>
                <div className="relative">
                  <input value={sceneTxt} onChange={(e) => setSceneTxt(e.target.value)} placeholder="Qué quieres obtener (opcional): si no, la IA propone una escena" aria-label="Escena para la IA" className={`${input} text-sm !pr-12`} />
                  <BotonVoz valor={sceneTxt} alCambiar={setSceneTxt} etiqueta="Dictar la escena con la voz" className="absolute right-1 top-1/2 -translate-y-1/2 !size-8" />
                </div>
                <div className="flex flex-col gap-2 rounded-[var(--radius)] border border-[var(--border)] bg-[var(--surface)] p-3">
                  <p className="font-semibold">Componer con mis fotos</p>
                  <p className="text-xs text-[var(--fg-muted)]">Sube hasta 3 fotos. La IA las combina con lo que cuenta la nota y con lo que escribas arriba para crear la imagen.</p>
                  <div className="grid grid-cols-3 gap-2">
                    {fotosRef.map((u) => (
                      <div key={u} className="relative aspect-square overflow-hidden rounded-[var(--radius)] border border-[var(--border)]">
                        {/* eslint-disable-next-line @next/next/no-img-element */}
                        <img src={u} alt="Foto de referencia" className="size-full object-cover" />
                        <button type="button" onClick={() => setFotosRef((a) => a.filter((x) => x !== u))} aria-label="Quitar esta foto" className="absolute right-1 top-1 grid size-6 place-items-center rounded-full bg-black/60 text-white transition hover:bg-black/80"><Trash2 size={12} /></button>
                      </div>
                    ))}
                    {fotosRef.length < 3 && (
                      <label className="grid aspect-square cursor-pointer place-items-center rounded-[var(--radius)] border border-dashed border-[var(--border)] text-[var(--fg-muted)] transition hover:border-[var(--accent)] hover:text-[var(--accent)]">
                        {subiendoRef ? <Loader2 size={18} className="animate-spin" /> : <span className="flex flex-col items-center gap-1 text-xs"><ImagePlus size={18} aria-hidden />Añadir</span>}
                        <input type="file" accept="image/*" multiple disabled={subiendoRef || genImg} className="hidden" onChange={(e) => { const f = e.target.files; if (f) void onFotosRef(f); e.target.value = ""; }} />
                      </label>
                    )}
                  </div>
                  <button type="button" onClick={makeCoverConFotos} disabled={genImg || uploading || subiendoRef || !fotosRef.length} className="inline-flex items-center justify-center gap-2 rounded-full bg-[var(--accent)] px-4 py-2 text-sm font-semibold text-[var(--accent-fg,#fff)] transition hover:opacity-90 disabled:cursor-not-allowed disabled:opacity-50">
                    {genImg ? <Loader2 size={14} className="animate-spin" /> : <Sparkles size={14} aria-hidden />} Crear imagen con mis fotos
                  </button>
                </div>
                <details className="min-w-0">
                  <summary className="lx-link cursor-pointer text-xs font-medium">Pegar la URL de una imagen</summary>
                  <input value={cover} onChange={(e) => setCover(e.target.value)} placeholder="https://…" className={`${input} mt-2 text-sm`} />
                </details>
              </div>
            </section>
            {biblioteca && (
              <SelectorBiblioteca
                onCerrar={() => setBiblioteca(false)}
                onElegir={(a) => { setCover(a.url); setCoverCaption(a.credit ?? ""); if (!coverAlt.trim()) setCoverAlt(a.name); setImgError(""); setBiblioteca(false); }}
              />
            )}
          </Step>
        )}

        {current.key === "seo" && (
          <Step ancho="xl" title="Cómo se verá en Google" hint="Opcional. Si lo dejas vacío se usan el título y el resumen.">
            <div className="grid gap-4 @2xl:grid-cols-2 @2xl:items-start">
            <div className="flex flex-col gap-3">
            <input
              value={metaTitle}
              onChange={(e) => setMetaTitle(e.target.value)}
              placeholder={title || "Título para buscadores"}
              className={input}
            />
            <Counter value={(metaTitle || title).length} min={15} max={65} />
            <textarea
              value={metaDescription}
              onChange={(e) => setMetaDescription(e.target.value)}
              rows={4}
              placeholder={excerpt || "Descripción para buscadores"}
              className={`${input} resize-none`}
            />
            <Counter value={(metaDescription || excerpt).length} min={70} max={155} />
            </div>
            <div className="rounded-[var(--radius-lg)] border border-[var(--border)] bg-white p-4 text-left shadow-sm">
              <p className="mb-2 text-[0.65rem] font-semibold uppercase tracking-[0.14em] text-[#70757a]">Así aparece en Google</p>
              <div className="flex items-center gap-2.5">
                <span className="grid size-7 shrink-0 place-items-center rounded-full bg-[#f1f3f4] text-xs font-bold text-[#202124]">C</span>
                <div className="min-w-0 leading-tight">
                  <p className="truncate text-sm text-[#202124]">CONtexto Ganadero Media</p>
                  <p className="truncate text-xs text-[#4d5156]">contextoganadero.com › articulo</p>
                </div>
              </div>
              <p className="mt-2 line-clamp-2 text-[1.15rem] leading-snug text-[#1a0dab]">{metaTitle || title || "Título de la nota"}</p>
              <p className="mt-1 line-clamp-2 text-sm leading-snug text-[#4d5156]">{metaDescription || excerpt || "La descripción de la nota aparecerá aquí."}</p>
            </div>
            </div>
          </Step>
        )}

        {current.key === "enviar" && (
          <Step ancho="lg" title="Enviar" hint="Opcional. Pide la imagen a un diseñador y, si quieres, envía la nota a otra persona. Cada tarjeta tiene su botón.">
            {/* Desplazamiento propio: con la lista de personas, el mensaje y los botones, la tarjeta de envío no cabe en la pantalla del asistente y
                lo de abajo («Agregar a…») quedaba cortado sin poder bajar. */}
            <div className="-mr-2 min-h-0 flex-1 overflow-y-auto overscroll-contain pb-2 pr-2">
            <div className="grid items-start gap-4 @2xl:h-full @2xl:grid-cols-2 @2xl:grid-rows-[minmax(0,1fr)]">
              <TarjetaEnvio Icono={Brush} titulo="Solicitar la imagen" ayuda="Un diseñador la prepara y te la devuelve a la nota.">
                <PedirImagen articleId={savedId} titulo={title} resumen={excerpt} portadaActual={cover} alUsar={(u, a, pie) => { setCover(u); setCoverCaption(pie ?? ""); if (a) setCoverAlt(a); setImgError(""); }} />
              </TarjetaEnvio>
              {puedeEnviarEditor ? (
                <TarjetaEnvio
                  reverso={savedId ? <RecorridoNota articleId={savedId} sinMarco /> : undefined}
                  Icono={Send}
                  titulo={soyDestinatario ? (envioLibre ? "Enviar o devolver la nota" : "Devolver la nota") : envioLibre ? "Enviar la nota a alguien" : "Enviar la nota a un editor"}
                  ayuda={soyDestinatario ? (envioLibre ? "Cuando termines tu revisión, envíasela a quien quieras, devuélvesela a quien te la envió o quítala de tus pendientes." : "Cuando termines tu revisión, devuélvesela a quien te la envió o quítala de tus pendientes.") : "Queda «En revisión» y le llega en «Artículos»."}
                >
                  {avisoEnvio && !envio ? (
                    <p role="status" className="rounded-[var(--radius)] bg-[var(--surface-2)] px-3 py-2 text-xs text-[#157a4a]">{avisoEnvio}</p>
                  ) : soyDestinatario && envio ? (
                    // La nota me la enviaron: puedo devolverla (con un mensaje) o dejarla de mis pendientes.
                    <div className="flex flex-col gap-2.5 text-xs">
                      <p className="rounded-[var(--radius)] bg-[var(--surface-2)] px-3 py-2">
                        Te la envió <strong>{envio.porNombre ?? "otra persona"}</strong> · {new Intl.DateTimeFormat("es-CO", { day: "numeric", month: "short", hour: "2-digit", minute: "2-digit", hour12: false, timeZone: "America/Bogota" }).format(new Date(envio.fecha))}.
                      </p>
                      {(envio.proposito || envio.para) && (
                        <p className="flex flex-wrap items-center gap-2">
                          {envio.proposito && <span className="rounded-full bg-[var(--accent)] px-2.5 py-0.5 font-semibold text-[var(--accent-fg,#fff)]">Te pide: {textoProposito(envio.proposito)}</span>}
                          {envio.para && <span className="rounded-full bg-amber-500/15 px-2.5 py-0.5 font-semibold text-amber-800">Para el {new Intl.DateTimeFormat("es-CO", { weekday: "short", day: "numeric", month: "short", timeZone: "UTC" }).format(new Date(`${envio.para}T12:00:00Z`))}</span>}
                        </p>
                      )}
                      {envio.mensaje && <p className="whitespace-pre-line text-[var(--fg-muted)]">{envio.mensaje}</p>}
                      {otrosDestinos.length > 0 && agregarPersona}
                      <p className="mt-1 font-semibold">O devuélvela</p>
                      <textarea
                        value={mensajeDevolver}
                        onChange={(e) => setMensajeDevolver(e.target.value)}
                        maxLength={600}
                        rows={3}
                        placeholder={`Mensaje para ${envio.porNombre ?? "quien te la envió"} (opcional): qué corregiste, qué falta…`}
                        className="w-full resize-none rounded-[var(--radius)] border border-[var(--border)] bg-[var(--surface)] px-3 py-2 text-sm outline-none transition placeholder:text-[var(--fg-muted)]/60 focus:border-[var(--accent)]"
                      />
                      {errorEnvio && <p role="alert" className="text-[var(--danger,#b4442e)]">{errorEnvio}</p>}
                      <button
                        type="button"
                        disabled={devolviendo}
                        onClick={() => {
                          setErrorEnvio("");
                          devolverT(async () => {
                            const r = await devolverNota(savedId, mensajeDevolver);
                            if (!r.ok) return setErrorEnvio(r.message);
                            setAvisoEnvio(`Nota devuelta a ${r.aNombre ?? "quien te la envió"}: quedó como borrador suyo y ya no está en tus pendientes.`);
                            setEnvio(null);
                            setMensajeDevolver("");
                          });
                        }}
                        className="lx-btn self-start disabled:cursor-not-allowed disabled:opacity-60"
                      >
                        <Send size={15} /> {devolviendo ? "Devolviendo…" : `Devolver a ${envio.porNombre ?? "quien me la envió"}`}
                      </button>
                      <button
                        type="button"
                        disabled={devolviendo}
                        onClick={() => {
                          setErrorEnvio("");
                          devolverT(async () => {
                            const r = await soltarNota(savedId);
                            if (!r.ok) return setErrorEnvio(r.message);
                            setAvisoEnvio("Listo: la quitaste de tus pendientes. Sigue «En revisión», a la vista de los editores.");
                            setEnvio(null);
                          });
                        }}
                        className="lx-link self-start font-medium"
                      >
                        Quitar de mis pendientes (sin devolverla)
                      </button>
                    </div>
                  ) : envio ? (
                    // Ya enviada: se ve como el pedido de imagen, con la opción de cancelar el envío.
                    <div className="flex flex-col gap-2 text-xs">
                      <p className="rounded-[var(--radius)] bg-[var(--surface-2)] px-3 py-2">
                        Enviada a <strong>{envio.todos?.length ? envio.todos.map((p) => p.nombre).join(", ") : envio.nombre}</strong> · {new Intl.DateTimeFormat("es-CO", { day: "numeric", month: "short", hour: "2-digit", minute: "2-digit", hour12: false, timeZone: "America/Bogota" }).format(new Date(envio.fecha))}. Quedó «En revisión» y le llega en «Artículos».
                      </p>
                      {envio.mensaje && <p className="whitespace-pre-line text-[var(--fg-muted)]">{envio.mensaje}</p>}
                      {otrosDestinos.length > 0 && agregarPersona}
                      {errorEnvio && <p role="alert" className="text-[var(--danger,#b4442e)]">{errorEnvio}</p>}
                      <button
                        type="button"
                        disabled={cancelando}
                        onClick={() => {
                          setErrorEnvio("");
                          cancelarT(async () => {
                            const r = await cancelarEnvio(savedId);
                            if (!r.ok) return setErrorEnvio(r.message);
                            setEnvio(null);
                          });
                        }}
                        className="lx-link self-start font-medium"
                      >
                        {cancelando ? "Cancelando…" : "Cancelar el envío"}
                      </button>
                    </div>
                  ) : editores.length ? (
                    <div className="flex flex-col gap-3 text-sm">
                      <select id="enviar-a" value={enviarA} onChange={(e) => setEnviarA(e.target.value)} aria-label="Destinatario" className="w-full rounded-[var(--radius)] border border-[var(--border)] bg-[var(--surface)] px-3 py-2 text-sm outline-none transition focus:border-[var(--accent)]">
                        <option value="">No enviar a nadie</option>
                        {editores.map((e) => <option key={e.id} value={e.id}>{e.nombre}{envioLibre && e.rol ? ` · ${etiquetaRol(e.rol)}` : ""}</option>)}
                      </select>
                      {camposEnvio}
                      <textarea value={mensajeEditor} onChange={(e) => setMensajeEditor(e.target.value)} maxLength={600} rows={3} disabled={!enviarA} placeholder={enviarA ? "Mensaje para quien la recibe (opcional)" : "Elige a quién enviarla para dejarle un mensaje"} aria-label="Mensaje para quien la recibe"
                        className="w-full resize-none rounded-[var(--radius)] border border-[var(--border)] bg-[var(--surface)] px-3 py-2 text-sm outline-none transition placeholder:text-[var(--fg-muted)]/60 focus:border-[var(--accent)] disabled:opacity-60" />
                      <button type="submit" name="intent" value="editor" disabled={!editorElegido} className="lx-btn self-start disabled:cursor-not-allowed disabled:opacity-60 disabled:saturate-50">
                        <Send size={15} /> {editorElegido ? `Enviar a ${editorElegido.nombre}` : "Enviar la nota"}
                      </button>
                      <p className="text-xs text-[var(--fg-muted)]">{editorElegido ? "Guarda la nota y se la deja en «Artículos»." : "Elige a quién enviarla. Si no eliges a nadie, la nota sigue contigo."}</p>
                    </div>
                  ) : (
                    <p className="text-xs text-[var(--fg-muted)]">No hay personas activas a las que enviar la nota: un administrador las crea en Configuración → Usuarios.</p>
                  )}
                </TarjetaEnvio>
              ) : null}
            </div>
            </div>
          </Step>
        )}

        {current.key === "vista" && (
          <div className="flex min-h-[24rem] flex-1 flex-col gap-3">
            <div className="flex flex-wrap items-center gap-3">
              <button type="button" onClick={back} className="lx-link inline-flex items-center gap-1 text-sm">
                <ArrowLeft size={14} /> Volver a editar
              </button>
              <p className="lx-kicker ml-auto flex items-center gap-2 text-[var(--accent)]">
                <Eye size={14} /> Así se verá en el sitio
              </p>
            </div>
            {savedId && <DireccionNota articleId={savedId} titulo={title} version={categoryId ?? ""} onRuta={setRutaNota} />}
            {savedId && <FechaPublicacion articleId={savedId} />}
            {(esAdmin || (esOpinion && canPublish)) && (
              <div
                className="flex shrink-0 flex-wrap items-center gap-2 text-xs"
                title="La vista previa muestra la firma elegida. Se guarda con la nota; si ya está publicada, usa «Guardar y actualizar»."
              >
                <label className="flex min-w-[14rem] flex-1 items-center gap-2">
                  <span className="whitespace-nowrap font-semibold">Firma</span>
                  <select
                    value={authorId}
                    onChange={(e) => setAuthorId(e.target.value)}
                    className="min-w-0 flex-1 rounded-full border border-[var(--border)] bg-[var(--surface)] px-3 py-1"
                  >
                    {!authorId && <option value="">{esOpinion ? "— Elige quién firma la columna —" : "— Elige una firma —"}</option>}
                    {autoresTodos.map((a) => (
                      <option key={a.id} value={a.id}>{a.name}{a.id === miAutorId ? " (yo)" : ""}</option>
                    ))}
                  </select>
                </label>
                <div className="flex min-w-[14rem] flex-1 items-center gap-2">
                  <input
                    id="nuevo-autor"
                    aria-label="Crear una firma nueva"
                    value={nuevoAutor}
                    onChange={(e) => setNuevoAutor(e.target.value)}
                    onKeyDown={(e) => {
                      if (e.key === "Enter") {
                        e.preventDefault();
                        if (nuevoAutor.trim().length >= 2 && !creandoAutor) crearYFirmar();
                      }
                    }}
                    placeholder="¿No está? Nombre y apellido"
                    maxLength={80}
                    className="min-w-0 flex-1 rounded-full border border-[var(--border)] bg-[var(--surface)] px-3 py-1"
                  />
                  <button
                    type="button"
                    onClick={crearYFirmar}
                    disabled={creandoAutor || nuevoAutor.trim().length < 2}
                    className="inline-flex items-center gap-1 whitespace-nowrap rounded-full border border-[var(--border-strong)] bg-[var(--surface)] px-3 py-1 font-semibold hover:bg-[var(--surface-2)] disabled:opacity-50"
                  >
                    {creandoAutor ? <Loader2 size={13} className="animate-spin" aria-hidden /> : <Plus size={13} aria-hidden />} Crear y firmar
                  </button>
                </div>
                {errorAutor && <p role="alert" className="basis-full text-[var(--danger,#b4442e)]">{errorAutor}</p>}
                {avisoAutor && <p role="status" className="basis-full text-[#157a4a]">{avisoAutor}</p>}
              </div>
            )}
            {canPublish && (breaking || live) && (
              <p className="-mt-1 text-xs text-[var(--fg-muted)]">
                {breaking && "Última hora: barra roja en la portada y aviso por notificación a quienes tienen la app, una sola vez al publicar. "}
                {live && "En desarrollo: etiqueta «En vivo» en las tarjetas y en la nota."}
              </p>
            )}
            {site ? (
              <div className="min-h-0 flex-1">
                <SiteArticlePreview
                  chrome={site}
                  title={title}
                  excerpt={excerpt}
                  bodyHtml={bodyHtml}
                  cover={cover}
                  coverAlt={coverAlt}
                  category={categoryName}
                  author={authorName}
                  minutes={Math.max(1, Math.round(words / 200))}
                  tags={tags}
                  ruta={rutaNota}
                />
              </div>
            ) : (
              <p className="text-sm text-[var(--fg-muted)]">Vista previa no disponible.</p>
            )}
          </div>
        )}

        {aiNote && current.key === STEPS[1].key && !aiNotaCerrada && (
          <p className="mx-auto mt-5 flex max-w-2xl items-start gap-2 rounded-[var(--radius)] bg-[var(--surface-2)] p-3 text-xs text-[var(--fg-muted)]">
            <Sparkles size={13} className="mt-0.5 shrink-0 text-[var(--accent)]" />
            <span className="flex-1">{aiNote}</span>
            <button type="button" onClick={() => setAiNotaCerrada(true)} aria-label="Cerrar aviso" className="shrink-0 text-[var(--fg-muted)] hover:text-[var(--fg)]">
              <X size={14} />
            </button>
          </p>
        )}
        {error && current.key !== "tema" && (
          <p role="alert" className="mx-auto mt-4 w-full max-w-2xl rounded-[var(--radius)] border border-[var(--danger,#b4442e)]/40 bg-[var(--danger,#b4442e)]/8 px-3 py-2 text-sm text-[var(--danger,#b4442e)]">
            {error}
          </p>
        )}
      </div>

      {current.key !== "vista" && current.key !== "tema" && <SeoPanel score={audit.score} items={audit.items} groups={audit.groups} capped={audit.capped} focus={tags[0]} />}
      </div>

      {/* --- Navegación --- */}
      {/* En móvil, las acciones finales no se quedan fijas (tapaban media pantalla): van al final de la página, en dos columnas. */}
      <div className={`sticky bottom-0 z-20 flex shrink-0 items-center justify-between gap-3 rounded-[var(--radius)] border border-[var(--border)] bg-[var(--surface)] px-3 py-2 shadow-md ${isLast ? "max-sm:static max-sm:flex-col-reverse max-sm:items-stretch max-sm:py-3" : ""}`}>
        {step > 0 || (current.key === "tema" && (enPantallaOpciones || subpantalla)) ? (
          <button type="button" onClick={back} className="lx-btn lx-btn-ghost">
            <ArrowLeft size={15} /> Atrás
          </button>
        ) : (
          <span />
        )}
        {/* Qué falta para seguir (o cómo va): evita que un botón apagado parezca roto. */}
        <p className="hidden min-w-0 flex-1 truncate text-center text-xs text-[var(--fg-muted)] sm:block" aria-live="polite">
          {current.key === "tema"
            ? !options
              ? topic.trim().length < 10 && material.length === 0
                ? "Escribe el tema (mínimo 10 caracteres) o carga una fuente para continuar."
                : "Listo: la IA propondrá títulos y enfoques."
              : enOpciones && title.trim().length < 5
                ? "Elige un título (o escribe el tuyo) para generar el borrador."
                : ""
            : `Paso ${step + 1} de ${STEPS.length} · ${current.label}`}
        </p>
        {isLast ? (
          <div className="flex flex-wrap items-center justify-end gap-2 max-sm:grid max-sm:grid-cols-2 max-sm:[&>button]:w-full max-sm:[&>button]:justify-center">
            {savedAs && (
              <span className="text-sm font-medium text-[#16a34a] max-sm:col-span-2 max-sm:text-center">
                ✓ {savedAs === "publicar" ? "Publicado" : savedAs === "programar" ? "Programado" : savedAs === "revision" ? "Enviado a revisión" : savedAs === "editor" ? "Enviado al editor" : "Guardado"}
              </span>
            )}
            {canPublish && !puedeSalir && status !== "publicado" && (
              <p role="status" className="w-full max-sm:col-span-2 rounded-[var(--radius)] border border-[#d97706]/40 bg-[#d97706]/8 px-3 py-2 text-xs text-[#92400e] sm:text-right">
                Para publicar o programar falta: {[faltaPortada && "la imagen de portada", faltaCredito && "el crédito de la foto", faltaSeo && `SEO de ${SEO_MINIMO_PUBLICAR} o más (ahora ${audit.score})`].filter(Boolean).join(" y ")}.
              </p>
            )}
            {canPublish && (
              <div role="group" aria-label="Distintivos de la nota" className="flex flex-wrap items-center gap-2 max-sm:col-span-2 max-sm:grid max-sm:grid-cols-2 max-sm:[&>button]:justify-center">
                {([
                  [breaking, setBreaking, Zap, "Última hora", "Barra roja en la portada y aviso por notificación a quienes tienen la app, una sola vez al publicar."],
                  [pagada, setPagada, Megaphone, "Publirreportaje", "Contenido pagado: la nota sigue en su sección y se anuncia como publirreportaje."],
                  [live, setLive, Radio, "En desarrollo", "Etiqueta «En vivo» en las tarjetas y en la nota."],
                ] as const).map(([activo, cambiar, Icono, texto, ayuda]) => (
                  // Mismo botón que «Programar» y «Guardar borrador»; encendido, se marca con el color del sitio.
                  <button key={texto} type="button" aria-pressed={activo} title={ayuda} onClick={() => cambiar(!activo)}
                    className={`lx-btn lx-btn-ghost ${activo ? "!border-[var(--accent)] !bg-[var(--accent)]/12 !text-[var(--accent)]" : ""}`}>
                    <Icono size={15} /> {texto}
                  </button>
                ))}
              </div>
            )}
            {canPublish && (
              <div className="relative max-sm:col-span-2 max-sm:[&>button]:w-full max-sm:[&>button]:justify-center">
                <input type="hidden" name="programarPara" value={progFecha} />
                <button type="button" onClick={() => setProgAbierto((v) => !v)} aria-expanded={progAbierto} className={`lx-btn lx-btn-ghost ${status === "programado" ? "!border-[#16a34a] !bg-[#16a34a] !text-white" : ""}`}>
                  <CalendarClock size={15} /> {status === "programado" ? `Programada${programada ? ` · ${programada}` : ""}` : "Programar"}
                </button>
                {progAbierto && (
                  <div className="absolute bottom-full right-0 z-30 mb-2 w-[min(25rem,calc(100vw-2rem))] rounded-[var(--radius-lg)] border border-[var(--border-strong)] bg-[var(--bg-2)] p-4 text-left shadow-[var(--shadow-hover)]">
                    <p className="text-sm font-semibold">{status === "programado" ? "Cambiar la programación" : "Programar la publicación"}</p>
                    {programada && <p className="mt-1 text-xs font-semibold text-[#15803d]">Sale sola el {programada}.</p>}
                    <p className="mt-1 text-xs text-[var(--fg-muted)]">La nota queda guardada con todo (foto, gráficas, fuentes) y se publica sola a la hora elegida. Hora de Colombia.</p>
                    <div className="mt-3 flex flex-wrap gap-1.5">
                      <button type="button" onClick={() => presetProgramacion("lunes")} className="rounded-full border border-[var(--border)] px-3 py-1 text-xs font-medium hover:border-[var(--accent)]">Próximo lunes · 8:00 p. m.</button>
                      <button type="button" onClick={() => presetProgramacion("manana-am")} className="rounded-full border border-[var(--border)] px-3 py-1 text-xs font-medium hover:border-[var(--accent)]">Mañana · 7:00 a. m.</button>
                      <button type="button" onClick={() => presetProgramacion("manana-pm")} className="rounded-full border border-[var(--border)] px-3 py-1 text-xs font-medium hover:border-[var(--accent)]">Mañana · 8:00 p. m.</button>
                    </div>
                    <input type="datetime-local" value={progFecha} onChange={(e) => setProgFecha(e.target.value)} aria-label="Fecha y hora de publicación" className={`${input} mt-3 text-sm`} />
                    <ul className="mt-3 flex flex-col gap-1 text-xs">
                      {[
                        [Boolean(cover), "Foto de portada"],
                        [bodyHtml.includes("[[GRAFICA"), "Gráfica con datos (si la nota tiene cifras)"],
                        [Boolean(authorId), "Firma (autor)"],
                        [audit.score >= SEO_MINIMO_PUBLICAR, `Puntuación SEO ≥ ${SEO_MINIMO_PUBLICAR} (ahora ${audit.score})`],
                      ].map(([ok, txt]) => (
                        <li key={String(txt)} className={ok ? "text-[#16a34a]" : "text-[var(--fg-muted)]"}>{ok ? "✓" : "○"} {txt as string}</li>
                      ))}
                    </ul>
                    <button type="submit" name="intent" value="programar" disabled={!progFecha || !puedeSalir} className="lx-btn mt-3 w-full justify-center disabled:opacity-50">
                      <CalendarClock size={15} /> Programar para {progFecha ? progFecha.replace("T", " · ") : "…"}
                    </button>
                  </div>
                )}
              </div>
            )}
            {canPublish && status === "programado" && savedId && <QuitarProgramacion id={savedId} className="max-sm:w-full" />}
            {canPublish && status === "publicado" && savedId && <UnpublishArticleButton id={savedId} title={title} className="max-sm:w-full" />}
            {/* En una nota ya publicada o programada, quien no publica guarda los cambios sobre la nota en línea (no vuelve a borrador). */}
            <button type="submit" name="intent" value="borrador" className={!canPublish && (status === "publicado" || status === "programado") ? "lx-btn" : "lx-btn lx-btn-ghost"}>
              <Save size={15} /> {!canPublish && (status === "publicado" || status === "programado") ? "Guardar y actualizar" : status === "programado" ? "Guardar cambios" : "Guardar borrador"}
            </button>
            {/* Con un editor elegido en «Sección y autor», el envío a ese editor va primero (y reemplaza «Enviar a revisión»). */}
            {puedeEnviarEditor && editorElegido && (
              <button type="submit" name="intent" value="editor" className={canPublish ? "lx-btn lx-btn-ghost" : "lx-btn"}>
                <Send size={15} /> Enviar a {editorElegido.nombre}
              </button>
            )}
            {!canPublish && status !== "publicado" && status !== "programado" && status !== "archivado" && (
              // Cualquiera puede publicar su nota si cumple los requisitos (portada, crédito y SEO), sin esperar a un editor.
              <button type="submit" name="intent" value="publicar" disabled={!puedeSalir} title={!puedeSalir ? "Falta la imagen de portada, su crédito o el SEO mínimo" : undefined} className="lx-btn disabled:cursor-not-allowed disabled:opacity-50 disabled:saturate-50">
                <Send size={15} /> Publicar
              </button>
            )}
            {!canPublish && status !== "publicado" && status !== "programado" && status !== "archivado" && !puedeSalir && (
              <p role="status" className="w-full max-sm:col-span-2 rounded-[var(--radius)] border border-[#d97706]/40 bg-[#d97706]/8 px-3 py-2 text-xs text-[#92400e] sm:text-right">
                Para publicar falta: {[faltaPortada && "la imagen de portada", faltaCredito && "el crédito de la foto", faltaSeo && `SEO de ${SEO_MINIMO_PUBLICAR} o más (ahora ${audit.score})`].filter(Boolean).join(" y ")}.
              </p>
            )}
            {canPublish ? (
              <button type="submit" name="intent" value="publicar" disabled={status !== "publicado" && !puedeSalir} title={status !== "publicado" && !puedeSalir ? "Falta la imagen de portada, su crédito o el SEO mínimo" : undefined} className="lx-btn max-sm:col-span-2 disabled:cursor-not-allowed disabled:opacity-50 disabled:saturate-50">
                <Send size={15} /> {status === "publicado" ? "Guardar y actualizar" : "Publicar"}
              </button>
            ) : !editorElegido && status !== "publicado" && status !== "programado" ? (
              <button type="submit" name="intent" value="revision" className="lx-btn">
                <Send size={15} /> Enviar a revisión
              </button>
            ) : null}
          </div>
        ) : current.key === "tema" && !generated ? (
          <button
            type="button"
            onClick={next}
            disabled={generating || (!options ? topic.trim().length < 10 && material.length === 0 : enOpciones && title.trim().length < 5)}
            className="lx-btn disabled:cursor-not-allowed disabled:opacity-60 disabled:saturate-50"
          >
            {generating ? (
              <><Loader2 size={15} className="animate-spin" /> {options ? "Redactando…" : "Buscando…"}</>
            ) : (
              <><Sparkles size={15} /> {!options ? "Proponer títulos y contextos" : !enOpciones ? "Ver títulos y contextos" : "Generar borrador"}</>
            )}
          </button>
        ) : (
          <button type="button" onClick={next} disabled={generating && current.key === "tema"} className="lx-btn disabled:opacity-70">
            {generating && current.key === "tema" ? (
              <>
                <Loader2 size={15} className="animate-spin" /> Generando…
              </>
            ) : (
              <>
                {STEPS[step + 1].key === "vista" ? "Ver vista previa" : <>Siguiente<span className="hidden opacity-75 sm:inline"> · {STEPS[step + 1].label}</span></>} <ArrowRight size={15} />
              </>
            )}
          </button>
        )}
      </div>
    </form>
  );
}

/**
 * Estructura común de cada paso: título, una línea de ayuda y el contenido, con una entrada suave.
 * Ocupa el alto que deja la tarjeta (`flex-1`) y es un contenedor de consulta: los pasos que lo piden se parten en
 * dos columnas según SU ancho (`@2xl:`), no el de la ventana, porque el panel SEO le quita espacio a la derecha.
 */
function Step({ title, hint, children, ancho = "md", centrado = false }: { title: string; hint: React.ReactNode; children: React.ReactNode; ancho?: "md" | "lg" | "xl"; /** Pasos cortos: se centran en vertical en vez de quedar pegados arriba con un hueco debajo. */ centrado?: boolean }) {
  return (
    <div className={`lx-step @container mx-auto flex min-h-0 w-full flex-col gap-4 ${centrado ? "my-auto" : "flex-1"} ${ancho === "xl" ? "max-w-none" : ancho === "lg" ? "max-w-3xl" : "max-w-2xl"}`}>
      <header className="flex shrink-0 flex-col gap-1">
        <h2 className="lx-display text-2xl font-semibold tracking-tight">{title}</h2>
        <div className="text-sm leading-snug text-[var(--fg-muted)]">{hint}</div>
      </header>
      <div className="flex min-h-0 flex-1 flex-col gap-3.5">{children}</div>
    </div>
  );
}

/** Tarjeta numerada de una decisión (pasos 2 y 3 de «Sección»): círculo con el número, pregunta, ayuda y las opciones. */
function TarjetaDecision({ n, titulo, ayuda, children }: { n: number; titulo: string; ayuda: string; children?: React.ReactNode }) {
  return (
    <section className="flex min-w-0 flex-col gap-3 rounded-[var(--radius-lg)] border border-[var(--border)] bg-[var(--surface)] p-4 shadow-[var(--shadow)] md:flex-row md:items-center md:justify-between md:gap-8">
      <header className="flex min-w-0 items-start gap-3">
        <span aria-hidden className="grid size-8 shrink-0 place-items-center rounded-full bg-[var(--accent)] text-sm font-bold text-[var(--accent-fg,#fff)]">{n}</span>
        <div className="min-w-0">
          <h3 className="text-base font-semibold leading-tight">{titulo}</h3>
          <p className="mt-0.5 text-xs text-[var(--fg-muted)]">{ayuda}</p>
        </div>
      </header>
      {children && <div className="md:w-[24rem] md:shrink-0">{children}</div>}
    </section>
  );
}

/** Tarjeta del paso «Enviar»: icono, título, ayuda y contenido; las dos tarjetas del paso comparten esta estructura para verse iguales. */
function TarjetaEnvio({ Icono, titulo, ayuda, children, reverso }: { Icono: React.ComponentType<{ size?: number; "aria-hidden"?: boolean }>; titulo: string; ayuda: string; children: React.ReactNode; /** Cara de atrás (p. ej. el recorrido de la nota): con ella la tarjeta gira con un botón. */ reverso?: React.ReactNode }) {
  const [girada, setGirada] = useState(false);
  const caraClase = "flex min-w-0 flex-col gap-4 rounded-[var(--radius-lg)] border border-[var(--border)] bg-[var(--surface)] p-4 shadow-[var(--shadow)] sm:p-5 [backface-visibility:hidden]";
  const cabecera = (
    <header className="flex items-start gap-3">
      <span className="grid size-10 shrink-0 place-items-center rounded-full bg-[var(--accent)] text-[var(--accent-fg,#fff)]"><Icono size={18} aria-hidden /></span>
      <div className="min-w-0 flex-1">
        <h3 className="text-base font-semibold leading-tight">{titulo}</h3>
        <p className="mt-0.5 text-xs text-[var(--fg-muted)]">{ayuda}</p>
      </div>
      {reverso && (
        <button type="button" onClick={() => setGirada(true)} className="inline-flex shrink-0 items-center gap-1 rounded-full border border-[var(--border)] px-2.5 py-1 text-xs font-medium transition hover:border-[var(--accent)] hover:text-[var(--accent)]">
          <History size={13} aria-hidden /> Recorrido
        </button>
      )}
    </header>
  );
  if (!reverso) return <section className={caraClase}>{cabecera}{children}</section>;
  // Tarjeta que gira: al frente el envío; atrás, el recorrido. En pantalla ancha la tarjeta mide lo que queda visible del paso (con su borde
  // de abajo a la vista) y cada cara se desplaza por dentro, para que nunca se vea cortada.
  return (
    <div className="[perspective:1600px] @2xl:h-full @2xl:min-h-0">
      <div className={`relative transition-transform duration-500 [transform-style:preserve-3d] @2xl:h-full ${girada ? "[transform:rotateY(180deg)]" : ""}`}>
        <section className={`${caraClase} @2xl:max-h-full @2xl:overflow-y-auto @2xl:overscroll-contain`} aria-hidden={girada} inert={girada || undefined}>{cabecera}{children}</section>
        <section className={`${caraClase} absolute inset-0 min-h-0 overflow-hidden !gap-0 !p-0 [transform:rotateY(180deg)]`} aria-hidden={!girada} inert={!girada || undefined}>
          <div className="flex items-center justify-between gap-2 border-b border-[var(--border)] px-4 py-2.5 sm:px-5">
            <p className="text-sm font-semibold">Historial de la nota</p>
            <button type="button" onClick={() => setGirada(false)} className="inline-flex items-center gap-1 rounded-full border border-[var(--border)] px-2.5 py-1 text-xs font-medium transition hover:border-[var(--accent)] hover:text-[var(--accent)]">
              <RotateCcw size={13} aria-hidden /> Volver a enviar
            </button>
          </div>
          <div className="min-h-0 flex-1 overflow-y-auto overscroll-contain p-3 sm:p-4">{reverso}</div>
        </section>
      </div>
    </div>
  );
}

/** Punto de selección de las tarjetas de opciones (título y enfoque). */
function Punto({ on }: { on: boolean }) {
  return (
    <span aria-hidden className={`mt-0.5 grid size-[1.1rem] shrink-0 place-items-center rounded-full border transition ${on ? "border-[var(--accent)] bg-[var(--accent)] text-[var(--accent-fg)]" : "border-[var(--border-strong,var(--border))]"}`}>
      {on && <Check size={11} strokeWidth={3} />}
    </span>
  );
}

/** Contador con medidor: zona ideal sombreada, verde dentro del rango, ámbar si falta y rojo si se pasa. */
function Counter({ value, min, max }: { value: number; min: number; max: number }) {
  const ok = value >= min && value <= max;
  const limite = Math.round(max * 1.2);
  const color = ok ? "#16a34a" : value > max ? "#dc2626" : "#d97706";
  return (
    <div className="flex items-center gap-3" aria-live="polite">
      <div className="relative h-1.5 flex-1 overflow-hidden rounded-full bg-[var(--border)]" role="meter" aria-valuenow={value} aria-valuemin={0} aria-valuemax={limite} aria-label="Longitud">
        <span className="absolute inset-y-0 bg-[#16a34a]/25" style={{ left: `${(min / limite) * 100}%`, width: `${((max - min) / limite) * 100}%` }} />
        <span className="absolute inset-y-0 left-0 rounded-full transition-all duration-300" style={{ width: `${Math.min(100, (value / limite) * 100)}%`, background: color }} />
      </div>
      <span className="shrink-0 text-xs font-medium tabular-nums" style={{ color }}>
        {value}
        <span className="font-normal text-[var(--fg-muted)]"> / {min}–{max}</span>
        {ok ? " ✓" : ""}
      </span>
    </div>
  );
}

/** Paso del asistente donde se corrige cada criterio de la auditoría. */
const STEP_OF: Record<string, string> = {
  "title-len": "Título o Buscadores",
  "desc-len": "Resumen o Buscadores",
  "desc-prosa": "Resumen",
  excerpt: "Resumen",
  cuerpo: "Cuerpo",
  intertitulos: "Cuerpo",
  parrafos: "Cuerpo",
  frases: "Cuerpo",
  "tema-titulo": "Título",
  "tema-entrada": "Cuerpo",
  alt: "Cuerpo",
  enlaces: "Cuerpo",
  pendientes: "Cuerpo",
  etiquetas: "Palabras clave",
  fuentes: "Cuerpo",
  firma: "Sección y autor",
  portada: "Imagen",
  "portada-alt": "Imagen",
  "titulo-limpio": "Título",
  "desc-distinta": "Resumen o Buscadores",
};

/**
 * Barra de SEO en vivo, en una sola línea: nota real de la auditoría, la
 * siguiente mejora y un desplegable con todo lo que falta, por gravedad.
 */
function SeoBar({ score, items, focus }: { score: number; items: AuditItem[]; focus?: string }) {
  const [open, setOpen] = useState(false);
  const pending = items
    .filter((i) => !i.ok)
    .sort((a, b) => (a.severity === b.severity ? b.weight - a.weight : a.severity === "error" ? -1 : 1));
  const done = items.length - pending.length;
  const color = score >= 75 ? "#16a34a" : score >= 55 ? "#d97706" : "#dc2626";
  // Color del punto según la gravedad del criterio de la auditoría.
  const dot = (i: AuditItem) => (i.severity === "error" ? "#dc2626" : "#d97706");

  return (
    <div className="lx-card relative shrink-0 px-4 py-2.5">
      <div className="flex flex-wrap items-center gap-x-3 gap-y-1.5">
        <span className="lx-kicker text-[var(--fg-muted)]">SEO</span>
        <span className="text-xl font-semibold tabular-nums" style={{ color }}>
          {score}
        </span>
        <span className="text-sm font-semibold" style={{ color }}>
          {scoreLabel(score)}
        </span>
        <div
          className="h-2 min-w-[6rem] flex-1 overflow-hidden rounded-full bg-[var(--border)]"
          role="progressbar"
          aria-valuenow={score}
          aria-valuemin={0}
          aria-valuemax={100}
          aria-label="Puntuación SEO"
        >
          <div className="h-full rounded-full transition-all duration-500" style={{ width: `${score}%`, background: color }} />
        </div>
        <span className="text-xs text-[var(--fg-muted)]">
          {done}/{items.length} criterios
        </span>
        {pending.length > 0 ? (
          <button
            type="button"
            onClick={() => setOpen(!open)}
            aria-expanded={open}
            className="rounded-full border border-[var(--border)] px-2.5 py-0.5 text-xs font-medium transition hover:border-[var(--accent)]"
          >
            {open ? "Cerrar" : `Qué falta (${pending.length})`}
          </button>
        ) : (
          <span className="text-xs font-medium text-[#16a34a]">Todo en orden ✓</span>
        )}
      </div>
      {pending[0] && (
        <p className="mt-1 truncate text-xs text-[var(--fg-muted)]">
          <span className="mr-1.5 inline-block size-1.5 rounded-full align-middle" style={{ background: dot(pending[0]) }} />
          Siguiente mejora: {pending[0].text}
          {STEP_OF[pending[0].id] && <span className="text-[var(--accent)]"> · {STEP_OF[pending[0].id]}</span>}
          {!focus && " · añade palabras clave para medir la principal"}
        </p>
      )}
      {open && (
        <ul className="absolute inset-x-0 top-full z-40 mt-1 flex max-h-[50vh] flex-col gap-2 overflow-y-auto rounded-[var(--radius)] border border-[var(--border)] bg-white p-4 shadow-lg">
          {pending.map((i) => (
            <li key={i.id} className="flex items-start gap-2 text-sm">
              <span className="mt-1.5 size-2 shrink-0 rounded-full" style={{ background: dot(i) }} />
              <span>
                {i.text}
                {i.help && <span className="text-[var(--fg-muted)]"> — {i.help}</span>}
                {STEP_OF[i.id] && <span className="ml-1 text-xs text-[var(--accent)]">({STEP_OF[i.id]})</span>}
              </span>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}

/** Panel SEO lateral (escritorio): nota, barra y los criterios, por páginas (lo que falta y lo cumplido), sin desplazarse. */
function SeoPanel({ score, items, groups, capped, focus }: { score: number; items: AuditItem[]; groups: AuditResult["groups"]; capped: boolean; focus?: string }) {
  const [vista, setVista] = useState<"falta" | "cumplido">("falta");
  const alto = useAltoVentana();
  const pending = items
    .filter((i) => !i.ok)
    .sort((a, b) => (a.severity === b.severity ? b.weight - a.weight : a.severity === "error" ? -1 : 1));
  const passed = items.filter((i) => i.ok);
  const color = score >= 75 ? "#16a34a" : score >= 55 ? "#d97706" : "#dc2626";
  // Si no queda nada pendiente, se muestra lo cumplido.
  const mostrar = vista === "falta" && pending.length > 0 ? "falta" : "cumplido";

  return (
    // En una ventana baja la página crece: el panel SEO se queda pegado arriba (con su propio desplazamiento) mientras baja el paso.
    <aside data-seo-asistente className="lx-card hidden min-h-0 w-72 shrink-0 flex-col overscroll-contain p-0 lg:flex xl:w-80" style={{ transform: "none", overflowX: "hidden", overflowY: "auto" }} aria-label="Puntuación SEO">
      <div className="shrink-0 border-b border-[var(--border)] p-4">
        <p className="lx-kicker text-[var(--fg-muted)]">SEO en vivo</p>
        <div className="mt-1 flex items-baseline gap-2">
          <span className="text-3xl font-semibold tabular-nums" style={{ color }}>
            {score}
          </span>
          <span className="text-sm font-semibold" style={{ color }}>
            {scoreLabel(score)}
          </span>
          <span className="ml-auto text-xs text-[var(--fg-muted)]">
            {passed.length}/{items.length}
          </span>
        </div>
        <div
          className="mt-2 h-2 overflow-hidden rounded-full bg-[var(--border)]"
          role="progressbar"
          aria-valuenow={score}
          aria-valuemin={0}
          aria-valuemax={100}
        >
          <div className="h-full rounded-full transition-all duration-500" style={{ width: `${score}%`, background: color }} />
        </div>
        {capped && (
          <p className="mt-2 text-xs font-medium text-[#b45309]">
            Falta un criterio crítico de Google (firma, fuentes, titular o datos por confirmar): la nota no puede pasar de «Bueno».
          </p>
        )}
        <ul className="mt-3 flex flex-col gap-1.5">
          {groups.filter((g) => g.score !== null).map((g) => (
            <li key={g.id} className="text-xs">
              <div className="flex justify-between gap-2"><span>{g.label}</span><span className="tabular-nums text-[var(--fg-muted)]">{g.score} %</span></div>
              <div className="mt-0.5 h-1 overflow-hidden rounded-full bg-[var(--border)]">
                <div className="h-full rounded-full" style={{ width: `${g.score}%`, background: (g.score ?? 0) >= 75 ? "#16a34a" : (g.score ?? 0) >= 55 ? "#d97706" : "#dc2626" }} />
              </div>
            </li>
          ))}
        </ul>
        <p className="mt-2 text-xs text-[var(--fg-muted)]">
          {focus ? `Palabra clave: «${focus}»` : "Añade palabras clave para medir la principal."}
        </p>
      </div>
      <div className="flex min-h-[15rem] flex-1 flex-col gap-2.5 p-4">
        <div role="group" aria-label="Criterios" className="grid shrink-0 grid-cols-2 gap-1 rounded-full border border-[var(--border)] bg-[var(--surface)] p-1">
          {([["falta", `Falta (${pending.length})`], ["cumplido", `Cumplido (${passed.length})`]] as const).map(([v, texto]) => (
            <button key={v} type="button" aria-pressed={mostrar === v} onClick={() => setVista(v)}
              className={`rounded-full px-2 py-1 text-xs font-semibold transition ${mostrar === v ? "bg-[var(--accent)] text-[var(--accent-fg,#fff)] shadow-sm" : "text-[var(--fg-muted)] hover:text-[var(--fg)]"}`}>
              {texto}
            </button>
          ))}
        </div>
        <Carrusel
          key={mostrar}
          etiqueta={mostrar === "falta" ? "Criterios pendientes" : "Criterios cumplidos"}
          items={mostrar === "falta" ? pending : passed}
          filas={filasListas(alto, 245, 92, 2, 6)}
          maxColumnas={1}
          anchoMinimo={120}
          render={(i) =>
            mostrar === "falta" ? (
              <span className="flex items-start gap-2 text-sm leading-snug">
                <span className="mt-1.5 size-2 shrink-0 rounded-full" style={{ background: i.severity === "error" ? "#dc2626" : "#d97706" }} />
                <span>
                  {i.text}
                  {i.help && <span className="line-clamp-2 block text-xs text-[var(--fg-muted)]">{i.help}</span>}
                  {STEP_OF[i.id] && <span className="block text-xs text-[var(--accent)]">→ {STEP_OF[i.id]}</span>}
                </span>
              </span>
            ) : (
              <span className="flex items-start gap-2 text-xs text-[var(--fg-muted)]">
                <Check size={12} className="mt-0.5 shrink-0 text-[#16a34a]" /> {i.text}
              </span>
            )
          }
        />
      </div>
    </aside>
  );
}
