import "./panel.css";

/**
 * Envuelve todo /panel (también el login, que está fuera del grupo `(app)`) solo para cargar la hoja de estilos del panel. La del portal
 * (`globals.css`) ya no trae las clases que solo usa la redacción, así que sin esta hoja el panel perdería parte de sus estilos.
 */
export default function PanelRaiz({ children }: { children: React.ReactNode }) {
  return children;
}
