/**
 * The two emails for each booking, styled like the website: one to the owner and
 * one to the customer.
 *
 * Mail apps ignore most modern CSS, so these use tables and inline styles. The
 * logo's description stands in for it in mail apps that block images.
 */

// The live website, which holds the logo and text.html. That page opens Messages
// with the text filled in, because email apps such as Gmail remove links that
// open Messages directly.
const SITE_URL = "https://stanelectrician.com/";

const BUSINESS_PHONE = "(404) 936-7444";

const EMAIL_FONT = "font-family:Arial,Helvetica,sans-serif;";

/** Google doesn't alert you about events your own script adds, so email them. */
function notifyOwner(request, start, replaced) {
  const note = replaced
    ? "This replaces the same customer's booking for " + formatWhen(new Date(replaced.start)) + "."
    : "";
  const phone = toUsNumber(request.phone);

  MailApp.sendEmail({
    to: Session.getEffectiveUser().getEmail(),
    replyTo: request.email,
    name: "STAN ELECTRIC website",
    subject: "New booking: " + request.service + ", " + formatWhen(start),
    // Shown by mail apps that don't display HTML.
    body: formatWhen(start) + "\n\n" + (note && note + "\n\n") + describe(request),
    htmlBody: emailPage(start, {
      label: "NEW BOOKING",
      heading: request.name,
      note: note,
      buttons: phone
        ? emailButton("Text customer", ownerTextLink(phone, request, start), true)
          + emailButton("Call", "tel:" + phone, false)
        : "",
      rows: [
        ["Service", request.service],
        ["What they need done", request.task],
        ["Project details", request.details],
        ["ZIP Code", request.zip],
        ["Phone", request.phone],
        ["Email", request.email]
      ],
      footer: "This appointment is already in your Google Calendar."
    })
  });
}

/** Replies go to the owner, whose account sends this. */
function notifyCustomer(request, start, replaced) {
  const firstName = friendlyName(request);
  const message = "We received your request and will contact you to discuss your project.";
  const note = replaced
    ? "This replaces your earlier request for " + formatWhen(new Date(replaced.start)) + "."
    : "";
  const footer = "Need to change or cancel? Call or text " + BUSINESS_PHONE + ", or reply to this email.";

  MailApp.sendEmail({
    to: request.email,
    name: "STAN ELECTRIC",
    subject: "We received your request for " + formatWhen(start),
    body: [message, note, formatWhen(start), describe(request), footer].filter(Boolean).join("\n\n"),
    htmlBody: emailPage(start, {
      label: "REQUEST RECEIVED",
      heading: firstName ? "Thank you, " + firstName : "Thank you",
      message: message,
      note: note,
      buttons: emailButton("Add to Google Calendar", calendarLink(request, start), true)
        + emailButton("Call us", "tel:" + toUsNumber(BUSINESS_PHONE), false)
        + emailButton("Text us", customerTextLink(request, start), false),
      rows: [
        ["Service", request.service],
        ["What you need done", request.task],
        ["Project details", request.details],
        ["ZIP Code", request.zip],
        ["Phone", request.phone]
      ],
      footer: footer
    })
  });
}

function formatWhen(date) {
  return Utilities.formatDate(date, CONFIG.TIME_ZONE, "EEEE, MMMM d, yyyy 'at' h:mm a");
}

function emailPage(start, content) {
  const format = (date, pattern) => Utilities.formatDate(date, CONFIG.TIME_ZONE, pattern);
  const day = format(start, "EEEE, MMMM d");
  const hours = format(start, "h:mm a") + " – " + format(slotEnd(start), "h:mm a");
  const rows = content.rows.map(([label, value]) => emailRow(label, value)).join("");

  return `<!DOCTYPE html>
<html lang="en">
<head>
<meta charset="UTF-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<meta name="color-scheme" content="light only">
</head>
<body style="margin:0;padding:0;background:#f6f6f4;">
<table role="presentation" width="100%" cellpadding="0" cellspacing="0" bgcolor="#f6f6f4">
<tr><td align="center" style="padding:24px 12px;">
<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="max-width:560px;">

<tr><td bgcolor="#111111" style="${EMAIL_FONT}padding:28px;border-radius:12px 12px 0 0;color:#ffffff;">
<img src="${SITE_URL}logo-light.png" width="150" alt="STAN ELECTRIC" style="display:block;width:150px;height:auto;border:0;font-size:18px;font-weight:bold;letter-spacing:2px;color:#ffffff;">
<div style="padding-top:36px;font-size:12px;font-weight:bold;letter-spacing:2px;color:#e0b400;">${escapeHtml(content.label)}</div>
<div style="padding-top:8px;font-size:32px;line-height:36px;font-weight:bold;letter-spacing:-1px;">${escapeHtml(day)}</div>
<div style="padding-top:8px;font-size:18px;line-height:26px;color:#cccccc;">${escapeHtml(hours)}</div>
</td></tr>

<tr><td bgcolor="#ffffff" style="${EMAIL_FONT}padding:28px;border:1px solid #e2e2e2;border-top:0;border-radius:0 0 12px 12px;color:#111111;">
<div style="font-size:24px;line-height:30px;font-weight:bold;">${escapeHtml(content.heading)}</div>
${content.message ? `<div style="padding-top:8px;font-size:16px;line-height:24px;color:#444444;">${escapeHtml(content.message)}</div>` : ""}
${content.note ? `<div style="margin-top:14px;padding:12px 14px;background:#fdf6dc;border-left:4px solid #e0b400;font-size:15px;line-height:22px;">${escapeHtml(content.note)}</div>` : ""}
${content.buttons ? `<div style="padding-top:18px;">${content.buttons}</div>` : ""}
<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="margin-top:10px;">${rows}</table>
</td></tr>

<tr><td align="center" style="${EMAIL_FONT}padding:18px;font-size:13px;line-height:20px;color:#777777;">${escapeHtml(content.footer)}</td></tr>

</table>
</td></tr>
</table>
</body>
</html>`;
}

/** The first name, or "" if it doesn't look like one, such as a web address. */
function friendlyName(request) {
  const firstName = request.name.split(/\s+/)[0];
  return /^[\p{L}'’-]{1,20}$/u.test(firstName) ? firstName : "";
}

/** Opens Google Calendar with the appointment filled in, ready to save. */
function calendarLink(request, start) {
  // "2027-01-08T13:00:00.000Z" becomes "20270108T130000Z".
  const stamp = (date) => date.toISOString().replace(/[-:]|\.\d+/g, "");
  return "https://calendar.google.com/calendar/render?action=TEMPLATE"
    + "&text=" + encodeURIComponent("STAN ELECTRIC – " + request.service)
    + "&dates=" + stamp(start) + "/" + stamp(slotEnd(start))
    + "&details=" + encodeURIComponent("Questions? Call or text " + BUSINESS_PHONE + ".");
}

/** Lets the owner text the customer a confirmation. */
function ownerTextLink(phone, request, start) {
  const firstName = friendlyName(request);
  return textLink(phone, (firstName ? "Hi " + firstName : "Hi")
    + ", this is STAN ELECTRIC. We received your request for "
    + formatWhen(start) + ". Reply here with any questions.");
}

/** Lets the customer text the business about the request. */
function customerTextLink(request, start) {
  const firstName = friendlyName(request);
  return textLink(toUsNumber(BUSINESS_PHONE), (firstName ? "Hi, this is " + firstName : "Hi")
    + ". I have a question about my request for " + formatWhen(start) + ": ");
}

/** The number and text go after the #, which browsers don't send to the website. */
function textLink(phone, text) {
  return SITE_URL + "text.html#to=" + encodeURIComponent(phone) + "&text=" + encodeURIComponent(text);
}

function emailButton(label, link, primary) {
  const colors = primary
    ? "background:#111111;color:#ffffff;border:1px solid #111111;"
    : "background:#ffffff;color:#111111;border:1px solid #cccccc;";
  return `<a href="${escapeHtml(link)}" style="${EMAIL_FONT}${colors}display:inline-block;margin:0 10px 10px 0;padding:14px 22px;border-radius:7px;font-size:16px;font-weight:bold;text-decoration:none;">${label}</a>`;
}

function emailRow(label, value) {
  return `<tr><td style="${EMAIL_FONT}padding:13px 0;border-top:1px solid #e8e8e8;">
<div style="font-size:13px;line-height:18px;color:#777777;">${label}</div>
<div style="padding-top:3px;font-size:16px;line-height:24px;font-weight:bold;color:#111111;word-break:break-word;">${escapeHtml(value).replace(/\n/g, "<br>")}</div>
</td></tr>`;
}

function escapeHtml(value) {
  return String(value)
    .replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;").replace(/'/g, "&#39;");
}
