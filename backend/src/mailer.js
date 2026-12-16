import nodemailer from 'nodemailer';

let tr = null;
const transport = () => {
  const user = process.env.GMAIL_USER, pass = process.env.GMAIL_APP_PASSWORD;
  if (!user || !pass) throw new Error('Poczta nie jest skonfigurowana (GMAIL_USER / GMAIL_APP_PASSWORD w .env).');
  return tr || (tr = nodemailer.createTransport({ host: 'smtp.gmail.com', port: 465, secure: true, auth: { user, pass } }));
};

export async function sendMail({ to, subject, html, text }) {
  const from = process.env.MAIL_FROM || ('MineStars <' + process.env.GMAIL_USER + '>');
  await transport().sendMail({ from, to, subject, html, text });
}

const esc = s => String(s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
// Baza dla obrazków w mailach (np. https://twojadomena/textures/). Bez niej mail idzie bez grafiki.
const ASSETS = () => { const v = String(process.env.MAIL_ASSET_BASE || '').trim(); return v ? (v.endsWith('/') ? v : v + '/') : ''; };

// Wspólna, tabelkowa rama maila (działa w Gmailu, Outlooku i na telefonach).
const shell = ({ preheader, title, intro, codeLabel, code, steps, note, image }) => `<!doctype html>
<html lang="pl"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>${esc(title)}</title></head>
<body style="margin:0;padding:0;background:#0d0a06;font-family:'Segoe UI',Arial,sans-serif;">
<div style="display:none;max-height:0;overflow:hidden;opacity:0;color:#0d0a06;">${esc(preheader)}</div>
<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="background:#0d0a06;padding:28px 12px;"><tr><td align="center">
 <table role="presentation" width="560" cellpadding="0" cellspacing="0" style="max-width:560px;width:100%;background:#1c1710;border:2px solid #7a5f36;border-radius:14px;overflow:hidden;">
  <tr><td align="center" style="background:linear-gradient(135deg,#3b2f1d,#1c1710);padding:30px 24px 22px;border-bottom:2px solid #7a5f36;">
   <div style="font-size:11px;letter-spacing:4px;color:#c1a977;font-weight:700;">MINE<span style="color:#a8e879;">STARS</span></div>
   ${image ? `<img src="${esc(image)}" width="84" height="84" alt="" style="display:block;margin:18px auto 0;image-rendering:pixelated;">` : ''}
   <h1 style="margin:18px 0 0;font-size:24px;line-height:1.25;color:#f0dfb8;font-weight:800;">${esc(title)}</h1>
  </td></tr>
  <tr><td style="padding:28px 32px 8px;color:#d9ccaa;font-size:15px;line-height:1.65;">${intro}</td></tr>
  <tr><td align="center" style="padding:10px 32px 20px;">
   <div style="font-size:11px;letter-spacing:2px;color:#a89b7b;font-weight:700;margin-bottom:10px;">${esc(codeLabel)}</div>
   <div style="display:inline-block;background:#0d0a06;border:2px dashed #d6bd80;border-radius:12px;padding:16px 26px;font-family:Consolas,'Courier New',monospace;font-size:28px;letter-spacing:5px;color:#ffe08a;font-weight:700;word-break:break-all;">${esc(code)}</div>
  </td></tr>
  ${steps ? `<tr><td style="padding:6px 32px 8px;"><table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="background:#241d13;border:1px solid #3d3220;border-radius:10px;"><tr><td style="padding:16px 20px;color:#d9ccaa;font-size:14px;line-height:1.7;">${steps}</td></tr></table></td></tr>` : ''}
  <tr><td style="padding:18px 32px 30px;color:#8f836a;font-size:12px;line-height:1.6;">${note}</td></tr>
  <tr><td align="center" style="background:#14100a;border-top:1px solid #3d3220;padding:16px;color:#6f654f;font-size:11px;letter-spacing:1px;">MINESTARS · TWOJA PRZYGODA, TWOJE ZASADY</td></tr>
 </table>
</td></tr></table>
</body></html>`;

export function verifyMail({ code, nick }) {
  const html = shell({
    preheader: 'Twój kod potwierdzający: ' + code,
    title: 'Potwierdź swój adres e-mail',
    intro: 'Cześć <b style="color:#f0dfb8;">' + esc(nick || 'Wędrowcze') + '</b>! Zanim kupisz pelerynę, potwierdź, że ten adres e-mail należy do Ciebie. Wpisz poniższy kod w sklepie w grze.',
    codeLabel: 'KOD POTWIERDZAJĄCY',
    code,
    steps: '',
    note: 'Kod jest ważny przez <b>10 minut</b>. Jeśli to nie Ty o niego prosiłeś, po prostu zignoruj tę wiadomość. Nikt z MineStars nie poprosi Cię o ten kod.',
  });
  return { subject: 'MineStars: kod potwierdzający ' + code, html, text: 'Twój kod potwierdzający MineStars: ' + code + ' (ważny 10 minut).' };
}

export function capeMail({ code, capeName, nick, image }) {
  const html = shell({
    preheader: 'Twój kod do: ' + capeName,
    title: capeName + ' jest Twoja!',
    intro: 'Dziękujemy za zakup, <b style="color:#f0dfb8;">' + esc(nick || 'Wędrowcze') + '</b>! Poniżej znajdziesz swój osobisty kod do prawdziwej peleryny Minecraft. Każdy kod jest unikalny i działa tylko raz.',
    codeLabel: 'TWÓJ KOD PELERYNY',
    code,
    image,
    steps: '<b style="color:#f0dfb8;">Jak odebrać pelerynę:</b><br>1. Wejdź na <b>minecraft.net</b> i zaloguj się na konto Minecraft.<br>2. Znajdź opcję realizacji kodu (<i>Redeem</i>).<br>3. Wklej kod z tego maila i zatwierdź.<br>4. Wybierz pelerynę w swoim profilu i ciesz się nią w grze!',
    note: 'Przechowuj ten kod w bezpiecznym miejscu i nikomu go nie udostępniaj. Po realizacji nie da się go użyć ponownie. W razie problemów odpowiedz na tę wiadomość.',
  });
  return { subject: 'MineStars: Twój kod do ' + capeName, html, text: 'Twój kod do ' + capeName + ': ' + code + '. Odbierz go na minecraft.net (Redeem).' };
}

export const assetUrl = f => { const base = ASSETS(); return base ? base + f : ''; };
