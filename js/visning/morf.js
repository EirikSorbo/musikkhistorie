// ============================================================================
//  MORF — bytter bare det som er nytt i et element (v7.67)
// ----------------------------------------------------------------------------
//  Lerretet viser vinduer uten egen adresse som en kopi av HTML-en. Ble hele
//  kopien satt inn på nytt for hver endring, blinket bildene, og tidslinja i
//  quizen hoppet. Her beholdes elementene som er like, og bare attributter og
//  tekst som er endret, settes. Er oppbygningen en annen, byttes innholdet.
// ============================================================================

const like = (a, b) => a.nodeType === b.nodeType && a.nodeName === b.nodeName;

function synk(a, b) {
  const an = [...a.childNodes], bn = [...b.childNodes];
  if (an.length !== bn.length || !an.every((x, i) => like(x, bn[i]))) { a.replaceChildren(...bn); return; }
  an.forEach((x, i) => {
    const y = bn[i];
    if (x.nodeType !== 1) { if (x.nodeValue !== y.nodeValue) x.nodeValue = y.nodeValue; return; }
    if (x.isEqualNode(y)) return;
    for (const { name } of [...x.attributes]) if (!y.hasAttribute(name)) x.removeAttribute(name);
    for (const { name, value } of [...y.attributes]) if (x.getAttribute(name) !== value) x.setAttribute(name, value);
    synk(x, y);
  });
}

export function morf(el, html) {
  const mal = document.createElement("template");
  mal.innerHTML = html;
  synk(el, mal.content);
}
