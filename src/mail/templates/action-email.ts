export type ActionEmail = {
  subject: string;
  title: string;
  body: string;
  button: string;
  fallback: string;
  textPrefix: string;
  lang?: string;
};

function escapeHtml(value: string): string {
  return value
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#039;');
}

// An email with one button. Returns the HTML version and the plain text one.
export function renderActionEmail(
  content: ActionEmail,
  link: string,
): { html: string; text: string } {
  const safeTitle = escapeHtml(content.title);
  const safeMessage = escapeHtml(content.body).replace(/\n/g, '<br>');
  const safeButton = escapeHtml(content.button);
  const safeFallback = escapeHtml(content.fallback);
  const safeLink = escapeHtml(link);

  // The language can come from the request, so only known values are used.
  const code = content.lang?.slice(0, 2);
  const lang = code === 'ar' || code === 'fr' ? code : 'en';
  const dir = lang === 'ar' ? 'rtl' : 'ltr';
  const align = lang === 'ar' ? 'right' : 'left';

  // Mail clients ignore much of CSS, hence the tables and inline styles.
  // Colors match the frontend theme.
  const font =
    "font-family:-apple-system,'Segoe UI',Roboto,Helvetica,Arial,sans-serif;";
  const html = `<!doctype html>
<html lang="${lang}" dir="${dir}">
  <head>
    <meta charset="utf-8">
    <meta name="viewport" content="width=device-width, initial-scale=1">
    <meta name="color-scheme" content="light">
    <title>${safeTitle}</title>
  </head>
  <body style="margin:0;padding:0;background-color:#f4f4ec;">
    <div style="display:none;max-height:0;overflow:hidden;opacity:0;">${safeMessage}</div>
    <table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0" bgcolor="#f4f4ec">
      <tr>
        <td align="center" style="padding:32px 16px;">
          <table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0" dir="${dir}"
                 style="max-width:480px;background-color:#ffffff;border:1px solid #e3e3d5;border-radius:16px;">
            <tr>
              <td align="${align}" bgcolor="#234c3c" style="padding:22px 32px;border-radius:15px 15px 0 0;">
                <span dir="ltr" style="${font}font-size:28px;font-weight:700;letter-spacing:-1.5px;color:#ffffff;">dor</span>
              </td>
            </tr>
            <tr>
              <td align="${align}" style="padding:32px;${font}text-align:${align};">
                <h1 style="margin:0 0 12px;font-size:22px;line-height:1.35;color:#17251d;">${safeTitle}</h1>
                <p style="margin:0 0 28px;font-size:15px;line-height:1.65;color:#4d5c53;">${safeMessage}</p>
                <table role="presentation" cellpadding="0" cellspacing="0" border="0">
                  <tr>
                    <td bgcolor="#234c3c" style="border-radius:10px;">
                      <a href="${safeLink}" target="_blank"
                         style="display:inline-block;padding:14px 28px;${font}font-size:15px;font-weight:600;color:#ffffff;text-decoration:none;border-radius:10px;">${safeButton}</a>
                    </td>
                  </tr>
                </table>
              </td>
            </tr>
            <tr>
              <td align="${align}" style="padding:20px 32px 26px;border-top:1px solid #ecece0;${font}text-align:${align};">
                <p style="margin:0 0 6px;font-size:12px;line-height:1.5;color:#728077;">${safeFallback}</p>
                <p dir="ltr" style="margin:0;font-size:12px;line-height:1.5;word-break:break-all;text-align:${align};">
                  <a href="${safeLink}" style="color:#2f6b4f;">${safeLink}</a>
                </p>
              </td>
            </tr>
          </table>
        </td>
      </tr>
    </table>
  </body>
</html>`;

  const text = `${content.title}\n\n${content.body}\n\n${content.textPrefix} ${link}`;

  return { html, text };
}
