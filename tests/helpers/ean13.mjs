// Een EAN-13 tekenen voor tests: als 0/1-modules, als SVG (browser) of als ruwe RGBA-beeldpunten (Node).
const L=['0001101','0011001','0010011','0111101','0100011','0110001','0101111','0111011','0110111','0001011'];
const G=['0100111','0110011','0011011','0100001','0011101','0111001','0000101','0010001','0001001','0010111'];
const R=L.map(c=>[...c].map(b=>b==='0'?'1':'0').join(''));
const PARITEIT=['LLLLLL','LLGLGG','LLGGLG','LLGGGL','LGLLGG','LGGLLG','LGGGLL','LGLGLG','LGLGGL','LGGLGL'];

export function ean13Modules(code){
 if(!/^\d{13}$/.test(code))throw Error('EAN-13 heeft 13 cijfers');
 const d=[...code].map(Number),p=PARITEIT[d[0]];
 let bits='101';
 for(let i=1;i<=6;i++)bits+=(p[i-1]==='L'?L:G)[d[i]];
 bits+='01010';
 for(let i=7;i<=12;i++)bits+=R[d[i]];
 return bits+'101';
}

export function ean13Svg(code,{module=4,hoogte=120,stilte=12}={}){
 const bits=ean13Modules(code),breed=(bits.length+2*stilte)*module;
 const balken=[...bits].map((b,i)=>b==='1'?`<rect x="${(i+stilte)*module}" y="10" width="${module}" height="${hoogte}"/>`:'').join('');
 return `<svg xmlns="http://www.w3.org/2000/svg" width="${breed}" height="${hoogte+40}" viewBox="0 0 ${breed} ${hoogte+40}"><rect width="100%" height="100%" fill="#fff"/><g fill="#000">${balken}</g><text x="${breed/2}" y="${hoogte+32}" font-family="monospace" font-size="20" text-anchor="middle">${code}</text></svg>`;
}

export function ean13Rgba(code,{module=3,hoogte=90,stilte=12}={}){
 const bits=ean13Modules(code),breed=(bits.length+2*stilte)*module,hoog=hoogte+20;
 const data=new Uint8ClampedArray(breed*hoog*4).fill(255);
 for(let y=10;y<10+hoogte;y++)for(let x=0;x<breed;x++){
  const m=Math.floor(x/module)-stilte;
  if(m>=0&&m<bits.length&&bits[m]==='1'){const i=(y*breed+x)*4;data[i]=data[i+1]=data[i+2]=0;}
 }
 return {data,width:breed,height:hoog,colorSpace:'srgb'};
}
