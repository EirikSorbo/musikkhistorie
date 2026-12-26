// ============================================================================
//  ROLLEN — er dette studentvisningen? (v7.62, lå i js/visning/fra-timene.js)
// ----------------------------------------------------------------------------
//  Studentrollen er valgt i rollevalget på forsiden (pensum-role). Læreren som
//  er logget inn, får sine egne vinduer uansett rolle. Modulen importerer
//  ingenting, så alle deler av appen kan spørre den.
// ============================================================================

export function erStudentRolle() {
  if (typeof document !== "undefined" && document.body.classList.contains("role-student")) return true;
  try { return localStorage.getItem("pensum-role") === "student"; } catch (e) { return false; }
}
