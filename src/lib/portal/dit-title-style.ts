/**
 * DIT-style title wording (TypeScript mirror of scripts/lib/dit-title-style.mjs).
 * Keep in sync when changing catalogue title rules.
 */

export function clean(s: string | null | undefined, max = 280): string {
  return String(s ?? "")
    .replace(/\s+/g, " ")
    .replace(/[|\[\]]/g, " ")
    .trim()
    .slice(0, max);
}

const COMPONENT_RE =
  /\b(arduino|esp32|esp8266|gsm\b|gprs|rfid|mqtt|zigbee|xbee|8051|stm32|raspberry|node\s*mcu|pic\s*micro|labview|matlab|scada|plc\b)/i;

/** True when the visible title still names parts or boards. */
export function titleLooksComponentHeavy(title: string | null | undefined): boolean {
  return COMPONENT_RE.test(String(title ?? ""));
}

/** Portal helper: same rules as catalogue backfill (subset). */
export function toDitStyleTitle(raw: string, original?: string | null): string {
  let t = clean(raw);
  const src = clean(original ?? raw, 400);
  if (t.length < 12 && src.length >= 12) t = src;

  t = t
    .replace(/\bArduino\b/gi, "")
    .replace(/\bESP32\b/gi, "")
    .replace(/\bGSM\b/gi, "")
    .replace(/\bRFID\b/gi, "")
    .replace(/\bIoT[- ]?based\b/gi, "networked")
    .replace(/\s{2,}/g, " ")
    .trim();

  if (!/^(design|development|implementation)\s+/i.test(t) && t.length > 14) {
    const core = t.replace(/^(an?|the)\s+/i, "");
    t = `Design and development of ${core.charAt(0).toLowerCase()}${core.slice(1)}`;
  }

  return clean(t.charAt(0).toUpperCase() + t.slice(1), 280);
}