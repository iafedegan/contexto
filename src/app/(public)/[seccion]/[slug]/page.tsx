import type { Metadata } from "next";
import { getSlugPorRutaOriginal } from "@/lib/content";
import { makeMetadata, makePage } from "../../_pages/articulo";
import { resolverRutaAntigua } from "../../_pages/ruta-antigua";
import { PaginaConstruida, metadataDePagina, paginaDeLaRuta } from "../../_pages/pagina-construida";

/**
 * Las notas migradas del sitio anterior, en SU dirección original (`/regiones/titulo`), sin redirección: ni una URL de las que Google ya
 * tiene indexadas cambia. Si la dirección no es la de ninguna nota (una sección antigua, una nota nueva buscada por título, un error),
 * se busca una página armada en el constructor con esa dirección (`/seccion/pagina`) y, si tampoco, se resuelve como antes: redirecciones,
 * categoría o 404. Las rutas con nombre propio (`/categoria/x`, `/autor/x`…) ganan a esta.
 */
export const revalidate = 2592000; // 30 días: las notas viejas no cambian; al publicar o editar se renuevan al instante (revalidarNotas).
// Las páginas no se generan en la compilación: se crean en la primera visita y se guardan.
export async function generateStaticParams() {
  return [];
}

type Props = { params: Promise<{ seccion: string; slug: string }> };

// Decodifica un tramo de la dirección (por si llega con %XX).
const decodificar = (t: string) => {
  try {
    return decodeURIComponent(t);
  } catch {
    return t;
  }
};

// Dirección de la nota por su ruta original; null si ninguna nota publicada la tiene.
// Sin `.catch`: si la base falla, la página falla (500, Next no la guarda) en vez de tratar la nota como inexistente y responder un 404 o una
// redirección a la sección que quedarían guardados 30 días (Google la sacaría del índice).
async function slugDeLaRuta(params: Props["params"]): Promise<{ slug: string | null; partes: string[] }> {
  const { seccion, slug } = await params;
  const partes = [decodificar(seccion), decodificar(slug)];
  const nota = await getSlugPorRutaOriginal(`/${partes.join("/")}`);
  return { slug: nota, partes };
}

// Metadatos de la nota (canónica = esta misma dirección).
export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const { slug, partes } = await slugDeLaRuta(params);
  if (!slug) {
    const p = await paginaDeLaRuta(partes);
    return p ? metadataDePagina(p) : { robots: { index: false } };
  }
  return makeMetadata("es")({ params: Promise.resolve({ slug }), desdeOriginal: true });
}

// La nota en su dirección original; si no es de ninguna nota, el comportamiento de siempre para direcciones antiguas.
export default async function Page({ params }: Props) {
  const { slug, partes } = await slugDeLaRuta(params);
  if (!slug) {
    const p = await paginaDeLaRuta(partes);
    return p ? <PaginaConstruida p={p} /> : resolverRutaAntigua(partes);
  }
  return makePage("es")({ params: Promise.resolve({ slug }), desdeOriginal: true });
}
