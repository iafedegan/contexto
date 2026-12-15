"use client";

import { useEffect, useRef, useState } from "react";
import { EnlaceNota as Link } from "@/components/ui/enlace-nota";
import { Play } from "lucide-react";
import { trasLaCarga } from "@/components/diferido";

/**
 * Video de la transmisión en la portada. Primero sale la portada del video en alta definición (maxresdefault, 1280×720; si el video no la
 * tiene cae a hqdefault) con su play, así el LCP no espera a YouTube. El reproductor (≈ 1,4 MB de YouTube más el video) se monta cuando la
 * página terminó de cargar y el video está a la vista, y arranca solo, sin sonido (los navegadores no dejan arrancar con sonido sin que la
 * persona toque la página). En el celular, con «ahorro de datos» o con una conexión lenta no arranca solo: queda la portada con su play y
 * el toque lleva a /en-vivo (en un teléfono ese peso retrasaba todo lo demás de la portada). Llena el ancho que le da su contenedor (EnVivoBlock lo limita al 60 % del alto de la pantalla, siempre 16:9); YouTube sirve HD.
 */
export function EnVivoInline({ videoId, titulo }: { videoId: string; titulo: string }) {
  const [reproductor, setReproductor] = useState(false);
  // En pantallas grandes, la portada en HD (maxresdefault); si el video no la tiene, la de 480 px. En el celular siempre la de 480 px (~30 KB
  // en vez de ~100 KB): debajo del botón de play no se nota y no le quita ancho de banda a la primera nota, que es el LCP en el teléfono.
  const [hd, setHd] = useState(true);
  const hq = `https://i.ytimg.com/vi/${videoId}/hqdefault.jpg`;

  const marco = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const red = (navigator as Navigator & { connection?: { saveData?: boolean; effectiveType?: string } }).connection;
    if (window.matchMedia("(max-width: 767px)").matches || red?.saveData || /(^|-)2g|3g/.test(red?.effectiveType ?? "")) return;
    let io: IntersectionObserver | undefined;
    const cancelar = trasLaCarga(() => {
      const el = marco.current;
      if (!el) return;
      io = new IntersectionObserver((e) => {
        if (e.some((x) => x.isIntersecting)) {
          io?.disconnect();
          setReproductor(true);
        }
      }, { rootMargin: "200px" });
      io.observe(el);
    });
    return () => {
      cancelar();
      io?.disconnect();
    };
  }, []);

  return (
    <div ref={marco} className="relative aspect-video w-full overflow-hidden rounded-[var(--radius-lg)] border border-[var(--border)] bg-black">
      <picture>
        {hd && <source media="(min-width: 768px)" srcSet={`https://i.ytimg.com/vi/${videoId}/maxresdefault.jpg`} />}
        <img
          src={hq}
          alt=""
          // YouTube responde con una imagen de 120 px (y no con un error) cuando el video no tiene portada HD.
          onLoad={(e) => { if (e.currentTarget.naturalWidth <= 120) setHd(false); }}
          onError={() => setHd(false)}
          fetchPriority="high"
          className="absolute inset-0 size-full object-cover"
        />
      </picture>
      {!reproductor && (
        <span className="absolute inset-0 grid place-items-center bg-black/25">
          <span className="grid size-16 place-items-center rounded-full bg-[var(--danger)] text-white shadow-lg md:size-20">
            <Play size={30} fill="currentColor" aria-hidden />
          </span>
        </span>
      )}
      {reproductor && (
        <iframe
          title={titulo}
          src={`https://www.youtube-nocookie.com/embed/${videoId}?autoplay=1&mute=1&playsinline=1&rel=0&modestbranding=1&iv_load_policy=3&vq=hd1080&cc_load_policy=1&cc_lang_pref=es`}
          allow="autoplay; encrypted-media; picture-in-picture; fullscreen"
          allowFullScreen
          className="absolute inset-0 size-full border-0"
        />
      )}
      {/* Un clic en la imagen lleva a /en-vivo (el iframe se tragaría el clic); las franjas de arriba y de abajo se dejan libres para el sonido, el título y los controles de YouTube. */}
      <Link href="/en-vivo" aria-label={`Ver la transmisión: ${titulo}`} className="absolute inset-x-0 top-[16%] bottom-[22%] z-10" />
    </div>
  );
}
