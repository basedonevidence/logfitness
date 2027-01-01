// Een mailserver die enkel op deze computer luistert en niets doorstuurt. Ze onthoudt wat ze kreeg, zodat een test met de
// echte mailcode (nodemailer) kan nakijken wat er zou vertrekken.
import net from 'node:net';

const GEBRUIKER = 'afzender@mdk.example.test';

/** `valtWeg`: de verbinding breekt af nadat het bericht binnen is, voor de server dat bevestigt.
 *  `weigering`: het antwoord waarmee de server de ontvanger weigert. */
export async function nepMailserver({ wachtwoord, valtWeg = false, weigering = null }) {
  const berichten = [], wachtwoorden = [], verbindingen = new Set();
  const server = net.createServer(verbinding => {
    verbindingen.add(verbinding);
    let rest = '', bericht = null;
    const zeg = tekst => verbinding.write(`${tekst}\r\n`);
    const opdrachten = {
      EHLO: () => zeg('250-nep\r\n250 AUTH PLAIN'),
      AUTH: regel => {
        const [, , code] = Buffer.from(regel.split(' ')[2], 'base64').toString('utf8').split('\0');
        wachtwoorden.push(code);
        zeg(code === wachtwoord ? '235 Aanvaard' : '535 5.7.8 Username and Password not accepted');
      },
      RCPT: () => zeg(weigering || '250 OK'),
      DATA: () => { bericht = []; zeg('354 Ga verder'); },
      QUIT: () => { zeg('221 Dag'); verbinding.end(); },
    };
    verbinding.on('error', () => {});
    verbinding.on('data', stuk => {
      const regels = (rest + stuk).split('\r\n');
      rest = regels.pop();
      for (const regel of regels) {
        if (!bericht) (opdrachten[regel.split(' ')[0].toUpperCase()] || (() => zeg('250 OK')))(regel);
        else if (regel !== '.') bericht.push(regel);
        else {
          berichten.push(bericht.join('\n'));
          bericht = null;
          if (valtWeg) verbinding.destroy(); else zeg('250 OK');
        }
      }
    });
    zeg('220 nep');
  });
  await new Promise(klaar => server.listen(0, '127.0.0.1', klaar));
  return {
    berichten, wachtwoorden,
    /** De instellingen zoals ze op Vercel staan, met dit wachtwoord ingevuld. */
    env: code => ({
      MDK_SMTP_HOST: '127.0.0.1', MDK_SMTP_PORT: String(server.address().port), MDK_SMTP_USER: GEBRUIKER,
      MDK_SMTP_PASS: code, MDK_MAIL_FROM: `MDK Personal Coaching <${GEBRUIKER}>`,
    }),
    stop: () => new Promise(klaar => { for (const v of verbindingen) v.destroy(); server.close(klaar); }),
  };
}
