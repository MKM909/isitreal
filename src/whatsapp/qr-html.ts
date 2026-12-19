import qrcode from "qrcode-terminal";

const QR_CELL = /\u001b\[(40|47)m  \u001b\[0m/g;

export function createWhatsAppQrPage(pairingPayload: string): string {
  if (!pairingPayload.trim() || pairingPayload.length > 4_096) {
    throw new Error("The WhatsApp pairing payload is invalid.");
  }

  let terminalQr = "";
  qrcode.generate(pairingPayload, { small: false }, (value) => { terminalQr = value; });
  const rows = terminalQr.split(/\r?\n/)
    .map((line) => [...line.matchAll(QR_CELL)].map((match) => match[1] === "40"))
    .filter((row) => row.length > 0);
  if (rows.length === 0 || rows.some((row) => row.length !== rows[0]?.length)) {
    throw new Error("The WhatsApp QR code could not be rendered.");
  }

  const quietZone = 4;
  const svgSize = rows[0]!.length + quietZone * 2;
  const darkCells: string[] = [];
  rows.forEach((row, y) => row.forEach((isDark, x) => {
    if (isDark) darkCells.push(`M${x + quietZone} ${y + quietZone}h1v1h-1z`);
  }));
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${svgSize} ${svgSize}" role="img" aria-label="Temporary WhatsApp linking QR code" shape-rendering="crispEdges"><rect width="${svgSize}" height="${svgSize}" fill="#fff"/><path fill="#111" d="${darkCells.join("")}"/></svg>`;

  return page(`<div class="qr">${svg}</div><p>On the spare WhatsApp account, open <strong>Linked devices</strong> and scan this code.</p><p class="private">This page refreshes every 5 seconds. Keep it private; the QR code can link your WhatsApp account.</p>`);
}

export function createWhatsAppQrStatusPage(message: string): string {
  return page(`<p role="status">${escapeHtml(message.slice(0, 240))}</p><p class="private">No pairing QR is shown on this page.</p>`);
}

function page(content: string): string {
  return `<!doctype html>
<html lang="en">
<head>
  <meta charset="utf-8">
  <meta name="viewport" content="width=device-width, initial-scale=1">
  <meta http-equiv="refresh" content="5">
  <title>Is It Real WhatsApp linking</title>
  <style>
    :root { color-scheme: light; font-family: system-ui, sans-serif; background: #f6f6f6; color: #171717; }
    body { margin: 0; min-height: 100vh; display: grid; place-items: center; padding: 24px; box-sizing: border-box; }
    main { width: min(100%, 480px); padding: 28px; box-sizing: border-box; text-align: center; background: #fff; border: 1px solid #e5e5e5; border-radius: 20px; box-shadow: 0 12px 36px #00000012; }
    h1 { margin: 0 0 12px; font-size: 1.5rem; }
    p { line-height: 1.55; }
    .qr { width: min(100%, 360px); margin: 20px auto; }
    .qr svg { display: block; width: 100%; height: auto; }
    .private { color: #7f1d1d; font-size: .9rem; }
  </style>
</head>
<body><main><h1>Link Is It Real to WhatsApp</h1>${content}</main></body>
</html>`;
}

function escapeHtml(value: string): string {
  return value.replace(/[&<>"']/g, (character) => ({
    "&": "&amp;",
    "<": "&lt;",
    ">": "&gt;",
    '"': "&quot;",
    "'": "&#39;",
  })[character] ?? character);
}
