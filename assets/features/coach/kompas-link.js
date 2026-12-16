// De link naar het Kompas van deze klant op het klantprofiel van de coach. Gewoon script (geen module), zodat
// de link klopt voor de rest van de pagina laadt. Stond tot 27/11/2026 in coach/klant.html zelf (doorlichting M2).
document.getElementById("kompas-link").href="/coach/kompas.html?id="+encodeURIComponent(new URLSearchParams(location.search).get("id")||"");
