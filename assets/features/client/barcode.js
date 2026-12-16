// Streepjescodes (EAN-8, UPC-A, EAN-13, GTIN-14), zonder DOM: de app en de server controleren met dezelfde code.

// Spaties en streepjes die mensen meetypen, vallen weg. Andere tekens blijven staan, zodat de controle ze afkeurt.
export function schoneCode(invoer){
 return String(invoer||'').replace(/[\s-]+/g,'');
}

// GS1-controlecijfer: van rechts naar links afwisselend maal 3 en maal 1, het laatste cijfer maakt de som deelbaar door 10.
export function geldigeStreepjescode(code){
 if(!/^(\d{8}|\d{12,14})$/.test(code))return false;
 const cijfers=[...code].map(Number),controle=cijfers.pop();
 const som=cijfers.reverse().reduce((s,c,i)=>s+c*(i%2===0?3:1),0);
 return (10-som%10)%10===controle;
}
