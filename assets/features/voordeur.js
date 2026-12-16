// Het script van index.html. Stond tot 27/11/2026 in de pagina zelf; verhuisd zodat de browser geen script
// uit een pagina meer hoeft toe te laten (beveiligingskop zonder 'unsafe-inline', doorlichting M2).
    // Rol-gebaseerde voordeur: coach -> dashboard, klant -> app, anders login.
    import { huidigeSessie } from '/assets/supabase.js';
    import { loginAdres, redenZonderSessie } from '/assets/services/login-state.js';
    try {
      const s = await huidigeSessie();
      location.replace(!s ? loginAdres('/app/login.html', redenZonderSessie(location)) : ['coach', 'admin'].includes(s.role) ? '/coach/' : '/app/');
    } catch {
      document.getElementById('status').textContent = 'Je sessie kon niet geladen worden. Open de inlogpagina om opnieuw te proberen.';
      const link = document.createElement('a'); link.href = '/app/login.html'; link.className = 'knop'; link.textContent = 'Naar inloggen'; document.querySelector('main').append(link);
    }
  
