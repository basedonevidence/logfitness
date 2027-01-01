// De werker van pdf.js, met eerst de aanvulling voor een oudere Safari. Een werker heeft zijn eigen
// omgeving: wat de pagina aanvult, bestaat hier niet. De export is er voor het geval pdf.js de werker
// in de pagina zelf moet laden.
import './pdf-aanvulling.js';
export * from '/assets/vendor/pdfjs.worker.mjs';
