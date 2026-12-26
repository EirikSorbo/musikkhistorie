// ============================================================================
//  QR-KODEN til en quiz eller en duell (v7.69)
// ----------------------------------------------------------------------------
//  Koden lages i nettleseren av js/vendor/qrcode.js, som hentes først når den
//  trengs. Returnerer en SVG som fyller plassen den får.
// ============================================================================

import { VERSION } from "../version.js";

export async function qrSvg(adresse) {
  if (!window.qrcode) {
    await new Promise((ferdig, feil) => {
      const s = document.createElement("script");
      s.src = `js/vendor/qrcode.js?v=${VERSION}`;
      s.onload = ferdig; s.onerror = feil;
      document.head.appendChild(s);
    });
  }
  const qr = window.qrcode(0, "M");
  qr.addData(new URL(adresse, location.href).href);
  qr.make();
  return qr.createSvgTag({ cellSize: 4, margin: 0, scalable: true });
}
