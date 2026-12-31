import Image, { getImageProps } from "next/image";
import { preload } from "react-dom";
import { CALIDAD_ESCRITORIO, srcSetHasta } from "@/lib/imagen-optimizada";

const MOVIL = "(max-width: 767px)";
// En el celular la foto principal se pide como si ocupara el 88 % del ancho y sin pasar de 828 px. Así un teléfono común (pantalla de
// 390-412 px con densidad 1,75-3) baja la versión de 640 u 828 px y no la de 1200 (≈ 2-3 veces más pesada); la diferencia de nitidez no
// se nota en una pantalla de ese tamaño, y es la foto que el teléfono tiene que bajar antes de mostrar la portada (el LCP).
const TAMANO_MOVIL = "88vw";
const ANCHO_MAX_MOVIL = 828;

/**
 * Foto principal (la que se pide con prioridad): una versión para el celular, más liviana, y la de siempre para pantallas grandes, cada
 * una precargada solo en su tipo de pantalla. Dentro de <picture> React ya no la precarga sola (lo haría con la versión de escritorio y el
 * teléfono bajaría dos fotos), así que las dos precargas se piden aquí con `preload`, que las lleva al <head>.
 */
function FotoPrincipal({ src, alt, sizes }: { src: string; alt: string; sizes: string }) {
  const { props: grande } = getImageProps({ src, alt, fill: true, sizes, quality: 75 });
  const { props: chica } = getImageProps({ src, alt, fill: true, sizes: TAMANO_MOVIL, quality: 75 });
  const movil = srcSetHasta(chica.srcSet, ANCHO_MAX_MOVIL);
  if (!movil || !grande.srcSet) return <Image src={src} alt={alt} fill priority fetchPriority="high" sizes={sizes} quality={75} className="object-cover" />;
  preload(chica.src, { as: "image", imageSrcSet: movil, imageSizes: TAMANO_MOVIL, media: MOVIL, fetchPriority: "high" });
  preload(grande.src, { as: "image", imageSrcSet: grande.srcSet, imageSizes: sizes, media: "(min-width: 768px)", fetchPriority: "high" });
  return (
    <picture>
      <source media={MOVIL} srcSet={movil} sizes={TAMANO_MOVIL} />
      {/* Las props de next/image (incluido el `alt`) para la versión de escritorio; la del celular la elige <source>. */}
      <img {...grande} alt={alt} loading="eager" fetchPriority="high" className="object-cover" />
    </picture>
  );
}

/**
 * Foto principal de una nota, entera (`object-contain`) sobre ella misma desenfocada. En pantallas grandes se pide con `CALIDAD_ESCRITORIO`:
 * a 1200-1920 px la de 75 se veía pixelada (sobre todo una infografía con texto). En el celular se queda como estaba (75, `100vw`), que es la
 * foto del teléfono. Las dos capas usan las mismas direcciones: el navegador la baja una sola vez.
 * `arribaEnMovil`: solo la plantilla «revista» abre con la foto. En las demás, en el celular la foto queda debajo de la primera pantalla (a partir
 * de ~850 px): bajarla con prioridad máxima le quitaba la red al titular, que es lo que el lector ve primero (el LCP), ~0,3 s en 4G lento.
 */
export function FotoAutoajuste({ src, alt, sizes, arribaEnMovil = false }: { src: string; alt: string; sizes: string; arribaEnMovil?: boolean }) {
  const { props: grande } = getImageProps({ src, alt, fill: true, sizes, quality: CALIDAD_ESCRITORIO });
  const { props: chica } = getImageProps({ src, alt, fill: true, sizes: "100vw", quality: 75 });
  if (!grande.srcSet || !chica.srcSet) {
    return (
      <>
        <Image src={src} alt="" aria-hidden fill sizes={sizes} quality={75} className="scale-110 object-cover blur-2xl brightness-[0.65]" />
        <Image src={src} alt={alt} fill priority fetchPriority="high" sizes={sizes} quality={75} className="object-contain" />
      </>
    );
  }
  // Dentro de <picture> React no la precarga solo: cada versión se precarga en su tipo de pantalla.
  if (arribaEnMovil) preload(chica.src, { as: "image", imageSrcSet: chica.srcSet, imageSizes: "100vw", media: MOVIL, fetchPriority: "high" });
  preload(grande.src, { as: "image", imageSrcSet: grande.srcSet, imageSizes: sizes, media: "(min-width: 768px)", fetchPriority: "high" });
  const capa = (fondo: boolean) => (
    <picture>
      <source media={MOVIL} srcSet={chica.srcSet} sizes="100vw" />
      <img
        {...grande}
        alt={fondo ? "" : alt}
        aria-hidden={fondo || undefined}
        // `lazy` no retrasa la de escritorio: esa ya viene precargada arriba. En el celular se baja al acercarse a ella.
        loading={arribaEnMovil ? "eager" : "lazy"}
        fetchPriority={arribaEnMovil ? "high" : undefined}
        className={fondo ? "scale-110 object-cover blur-2xl brightness-[0.65]" : "object-contain"}
      />
    </picture>
  );
  return (
    <>
      {capa(true)}
      {capa(false)}
    </>
  );
}

/**
 * Paleta curada: ámbar, oro viejo, oliva, esmeralda, petróleo, ciruela y
 * burdeos. Evita los tonos chillones que rompen la elegancia del tema.
 */
const HUES = [28, 48, 96, 152, 196, 288, 344];

/** Hash estable (djb2) → tono reproducible en servidor y cliente. */
function hue(seed: string): number {
  let h = 5381;
  for (let i = 0; i < seed.length; i++) h = (h * 33) ^ seed.charCodeAt(i);
  return HUES[Math.abs(h) % HUES.length];
}

/**
 * Portada generada para artículos sin imagen: malla de degradados en oklch +
 * monograma. Determinista por slug, así la portada no "baila" entre renders.
 */
export function CoverArt({
  seed,
  label,
  className = "text-[5rem]",
}: {
  seed: string;
  label?: string | null;
  className?: string;
}) {
  const h = hue(seed);
  const h2 = (h + 26) % 360;
  const h3 = (h + 330) % 360;
  const initial = (label ?? seed).trim().charAt(0).toUpperCase();

  return (
    <div
      className={`lx-art ${className}`}
      aria-hidden
      style={{
        backgroundImage: [
          `radial-gradient(70% 90% at 18% 12%, oklch(0.46 0.095 ${h}) 0%, transparent 62%)`,
          `radial-gradient(60% 80% at 88% 24%, oklch(0.38 0.085 ${h2}) 0%, transparent 60%)`,
          `radial-gradient(90% 70% at 60% 96%, oklch(0.26 0.06 ${h3}) 0%, transparent 70%)`,
          `linear-gradient(145deg, oklch(0.2 0.035 ${h}) 0%, oklch(0.13 0.02 ${h3}) 100%)`,
        ].join(","),
      }}
    >
      <span className="lx-display relative z-[1] select-none font-semibold leading-none text-white/75 mix-blend-overlay">
        {initial}
      </span>
    </div>
  );
}

/** Imagen real si existe; si no, la portada generada. Misma caja siempre. */
export function CardMedia({
  src,
  alt,
  seed,
  label,
  ratio = "aspect-[16/10]",
  priority = false,
  sizes = "(min-width: 1024px) 33vw, 100vw",
}: {
  src: string | null;
  alt: string;
  seed: string;
  label?: string | null;
  ratio?: string;
  priority?: boolean;
  sizes?: string;
}) {
  return (
    <div className={`lx-media relative w-full overflow-hidden ${ratio}`}>
      {src ? (
        priority ? <FotoPrincipal src={src} alt={alt} sizes={sizes} /> : <Image src={src} alt={alt} fill sizes={sizes} quality={75} className="object-cover" />
      ) : (
        <CoverArt seed={seed} label={label} className="absolute inset-0 text-[6rem]" />
      )}
    </div>
  );
}
