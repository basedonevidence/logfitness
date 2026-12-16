// Side-effect import from shell.js. Registration failure never blocks the online app.
export async function registerPwa(){
 if(typeof window==='undefined'||typeof document==='undefined')return null;
 if(!document.querySelector('link[rel="manifest"]')){const link=document.createElement('link');link.rel='manifest';link.href='/manifest.json';document.head.append(link);}
 if(!document.querySelector('meta[name="theme-color"]')){const meta=document.createElement('meta');meta.name='theme-color';meta.content='#0f0f0f';document.head.append(meta);}
 if(!window.isSecureContext||!('serviceWorker' in navigator))return null;
 try{return await navigator.serviceWorker.register('/sw.js',{scope:'/',type:'module',updateViaCache:'none'});}
 catch{return null;}
}
if(typeof window!=='undefined')void registerPwa();
