/**
 * EMVCo QR Code (QRIS) payload utilities.
 *
 * A QRIS payload is a flat list of TLV blocks: 2-digit tag, 2-digit length,
 * then the value. Converting a *static* QRIS into a *dynamic* one only needs:
 *   - tag 01 (Point of Initiation) set to "12" instead of "11"
 *   - tag 54 (Transaction Amount) inserted with the exact amount
 *   - tag 63 (CRC) recomputed over everything before it
 */

export type TlvBlock = { tag: string; value: string };

export function parseTlv(payload: string): TlvBlock[] {
  const blocks: TlvBlock[] = [];
  let index = 0;

  while (index < payload.length) {
    const tag = payload.slice(index, index + 2);
    const rawLength = payload.slice(index + 2, index + 4);
    if (tag.length < 2 || rawLength.length < 2) {
      throw new Error("Payload QRIS tidak valid: struktur TLV terpotong.");
    }
    const length = Number.parseInt(rawLength, 10);
    if (!Number.isFinite(length)) {
      throw new Error(`Payload QRIS tidak valid: panjang tag ${tag} bukan angka.`);
    }
    const value = payload.slice(index + 4, index + 4 + length);
    if (value.length !== length) {
      throw new Error(`Payload QRIS tidak valid: nilai tag ${tag} tidak lengkap.`);
    }
    blocks.push({ tag, value });
    index += 4 + length;
  }

  return blocks;
}

export function buildTlv(blocks: TlvBlock[]): string {
  return blocks
    .map(({ tag, value }) => `${tag}${value.length.toString().padStart(2, "0")}${value}`)
    .join("");
}

/** CRC-16/CCITT-FALSE, the checksum EMVCo uses for tag 63. */
export function crc16(input: string): string {
  let crc = 0xffff;
  for (let i = 0; i < input.length; i += 1) {
    crc ^= input.charCodeAt(i) << 8;
    for (let bit = 0; bit < 8; bit += 1) {
      crc = crc & 0x8000 ? ((crc << 1) ^ 0x1021) & 0xffff : (crc << 1) & 0xffff;
    }
  }
  return crc.toString(16).toUpperCase().padStart(4, "0");
}

export function normalizeQrisInput(raw: string): string {
  // Only strip surrounding whitespace and line breaks/tabs from copy-paste.
  // Inner spaces are significant: merchant name (tag 59) and city (tag 60)
  // often contain spaces, and removing them breaks the CRC and TLV lengths.
  return raw.replace(/[\r\n\t]+/g, "").trim();
}

export type QrisInfo = {
  merchantName: string | null;
  merchantCity: string | null;
  isStatic: boolean;
  currency: string | null;
};

export function validateStaticQris(raw: string): QrisInfo {
  const payload = normalizeQrisInput(raw);
  if (payload.length < 30) {
    throw new Error("Payload QRIS terlalu pendek. Tempel seluruh isi hasil scan QR.");
  }
  if (!payload.startsWith("000201")) {
    throw new Error("Payload QRIS harus dimulai dengan 000201.");
  }

  const crcIndex = payload.lastIndexOf("6304");
  if (crcIndex === -1) {
    throw new Error("Payload QRIS tidak memiliki checksum (tag 63).");
  }
  const provided = payload.slice(crcIndex + 4).toUpperCase();
  const expected = crc16(payload.slice(0, crcIndex + 4));
  if (provided !== expected) {
    throw new Error(
      `Checksum QRIS tidak cocok (tertulis ${provided}, seharusnya ${expected}). Pastikan payload tidak terpotong.`,
    );
  }

  const blocks = parseTlv(payload);
  const find = (tag: string) => blocks.find((block) => block.tag === tag)?.value ?? null;

  return {
    merchantName: find("59"),
    merchantCity: find("60"),
    isStatic: find("01") !== "12",
    currency: find("53"),
  };
}

/**
 * Build a dynamic QRIS payload from a static one with the amount locked in.
 */
export function buildDynamicQris(staticPayload: string, amount: number): string {
  if (!Number.isInteger(amount) || amount <= 0) {
    throw new Error("Nominal harus bilangan bulat lebih dari nol.");
  }

  const payload = normalizeQrisInput(staticPayload);
  const crcIndex = payload.lastIndexOf("6304");
  if (crcIndex === -1) {
    throw new Error("Payload QRIS tidak memiliki checksum (tag 63).");
  }

  const blocks = parseTlv(payload.slice(0, crcIndex)).filter((block) => block.tag !== "63");

  const withAmount: TlvBlock[] = [];
  let amountInserted = false;

  for (const block of blocks) {
    if (block.tag === "01") {
      withAmount.push({ tag: "01", value: "12" });
      continue;
    }
    if (block.tag === "54") {
      continue; // replaced below
    }
    // tag 54 must sit right before tag 55/58/59...
    if (!amountInserted && Number.parseInt(block.tag, 10) > 54) {
      withAmount.push({ tag: "54", value: String(amount) });
      amountInserted = true;
    }
    withAmount.push(block);
  }

  if (!amountInserted) {
    withAmount.push({ tag: "54", value: String(amount) });
  }

  const body = `${buildTlv(withAmount)}6304`;
  return `${body}${crc16(body)}`;
}

/** Amount + a small unique suffix so concurrent invoices never collide. */
export function applyUniqueCode(base: number, code: number): number {
  return base + code;
}

/**
 * Extract NMID (National Merchant ID) from an EMVCo QRIS payload.
 * Searches Merchant Account Information tags (26-45 and 51) for sub-tag 02.
 */
export function extractNmid(payload: string | null | undefined): string | null {
  if (!payload) return null;
  try {
    const blocks = parseTlv(normalizeQrisInput(payload));
    for (const block of blocks) {
      const tagNum = Number.parseInt(block.tag, 10);
      if ((tagNum >= 26 && tagNum <= 45) || tagNum === 51) {
        try {
          const subBlocks = parseTlv(block.value);
          const nmid = subBlocks.find((sub) => sub.tag === "02")?.value?.trim();
          if (nmid) return nmid;
        } catch {
          // Ignore malformed nested TLV block and continue searching
        }
      }
    }
    return null;
  } catch {
    return null;
  }
}
