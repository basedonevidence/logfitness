// Waar opent iemand de app? Het beginscherm kiest daarmee welke stappen het toont. Zuivere code, met de `navigator` van de
// browser als invoer.
const ANDERE_APP = /Instagram|FBAN|FBAV|FB_IAB|musical_ly|BytedanceWebview|TikTok|Snapchat|Pinterest|LinkedInApp|\bLine\//i;
const ANDERE_IPHONE_BROWSER = /CriOS|FxiOS|EdgiOS|OPT\/|DuckDuckGo|Ddg\//, ANDERE_ANDROID_BROWSER = /SamsungBrowser|Firefox|EdgA|OPR\/|DuckDuckGo|Ddg\//;

export function welkToestel(nav, opBeginscherm = false) {
  const naam = String(nav.userAgent || ''), alsApp = nav.standalone === true || opBeginscherm;
  // Een iPad zegt sinds iPadOS 13 dat hij een Mac is; een Mac heeft geen aanraakscherm.
  const iphone = /iPhone|iPad|iPod/.test(naam) || (nav.platform === 'MacIntel' && nav.maxTouchPoints > 1), android = /Android/.test(naam);
  return { alsApp, iphone, android, inAndereApp: ANDERE_APP.test(naam) || (android && /; wv\)/.test(naam)), andereBrowser: !alsApp && ((iphone && ANDERE_IPHONE_BROWSER.test(naam)) || (android && ANDERE_ANDROID_BROWSER.test(naam))) };
}
