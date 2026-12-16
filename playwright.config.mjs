import {defineConfig,devices} from '@playwright/test';
// Elke spec draait onder de strenge beveiligingskop voor scripts (zie tests/helpers/csp-streng.mjs).
import './tests/helpers/csp-streng.mjs';
export default defineConfig({testDir:'./tests/browser',fullyParallel:false,workers:1,timeout:20000,reporter:'list',outputDir:'.local/browser-results',projects:[{name:'mobile-webkit',use:{...devices['iPhone 13'],browserName:'webkit',serviceWorkers:'block'}},
 // De rapportwerkruimte wordt ook op een echt bureaublad bediend: slepen om te ordenen is
 // muisgedrag en werd onder een telefoonprofiel nooit aangeraakt.
 {name:'desktop-webkit',testMatch:/coach-report\.spec\.mjs/,use:{browserName:'webkit',viewport:{width:1280,height:900},isMobile:false,hasTouch:false,serviceWorkers:'block'}}]});
