# Lichaamstekening van de spierkaart: herkomst en licentie

De vlakken in `man.json` en `vrouw.json` komen uit **MuscleMap** van Melih Colpan
(https://github.com/melihcolpan/MuscleMap), onder de MIT-licentie hieronder.

Wat er veranderd is: de padgegevens zijn uit de Swift-bronbestanden gehaald, afgerond op één decimaal en per
spier van Loggen 2 samengevoegd; de deelgroepen van MuscleMap (zoals bovenste en onderste borst) zijn weggelaten.
Bijwerken: `node scripts/sync-spierkaart.mjs "<map met een kopie van MuscleMap>"`.

```
MIT License

Copyright (c) 2026 Melih Colpan

Permission is hereby granted, free of charge, to any person obtaining a copy
of this software and associated documentation files (the "Software"), to deal
in the Software without restriction, including without limitation the rights
to use, copy, modify, merge, publish, distribute, sublicense, and/or sell
copies of the Software, and to permit persons to whom the Software is
furnished to do so, subject to the following conditions:

The above copyright notice and this permission notice shall be included in all
copies or substantial portions of the Software.

THE SOFTWARE IS PROVIDED "AS IS", WITHOUT WARRANTY OF ANY KIND, EXPRESS OR
IMPLIED, INCLUDING BUT NOT LIMITED TO THE WARRANTIES OF MERCHANTABILITY,
FITNESS FOR A PARTICULAR PURPOSE AND NONINFRINGEMENT. IN NO EVENT SHALL THE
AUTHORS OR COPYRIGHT HOLDERS BE LIABLE FOR ANY CLAIM, DAMAGES OR OTHER
LIABILITY, WHETHER IN AN ACTION OF CONTRACT, TORT OR OTHERWISE, ARISING FROM,
OUT OF OR IN CONNECTION WITH THE SOFTWARE OR THE USE OR OTHER DEALINGS IN THE
SOFTWARE.
```
