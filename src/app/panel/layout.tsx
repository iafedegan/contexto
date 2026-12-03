import type { Metadata } from "next";
import "./panel.css";

// Nada del panel (ni su login) se indexa: el layout raíz dice «index» para el portal y este lo corrige aquí (además de la cabecera del proxy).
export const metadata: Metadata = { robots: { index: false, follow: false } };

/**
 * Envuelve todo /panel (también el login, que está fuera del grupo `(app)`) solo para cargar la hoja de estilos del panel. La del portal
 * (`globals.css`) ya no trae las clases que solo usa la redacción, así que sin esta hoja el panel perdería parte de sus estilos.
 */
export default function PanelRaiz({ children }: { children: React.ReactNode }) {
  return children;
}
