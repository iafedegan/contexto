import "../panel/panel.css";

/**
 * Las vistas previas pintan el portal con herramientas del panel encima (comentar una selección, la portada en borrador), así que además
 * de la hoja del portal cargan la del panel, que es la que trae las clases de esos componentes.
 */
export default function VistaPreviaRaiz({ children }: { children: React.ReactNode }) {
  return children;
}
