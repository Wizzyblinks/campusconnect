import { PNG } from "pngjs";
import jsQR from "jsqr";
import jpeg from "jpeg-js";
import sharp from "sharp";
import zxing from "@zxing/library";

const {
  BinaryBitmap,
  HybridBinarizer,
  LuminanceSource,
  BarcodeFormat,
  DecodeHintType,
  MultiFormatReader,
} = zxing;

class VerificationLuminanceSource extends LuminanceSource {
  constructor(width, height, luminance) {
    super(width, height);
    this.luminance = luminance;
  }
  getRow(y, row) {
    const start = y * this.width;
    const result = row || new Uint8ClampedArray(this.width);
    result.set(this.luminance.subarray(start, start + this.width));
    return result;
  }
  getMatrix() {
    return this.luminance;
  }
  isCropSupported() {
    return true;
  }
  crop() {
    return this;
  }
  isRotateSupported() {
    return true;
  }
  rotate() {
    return this;
  }
}

const toLuminance = (data, width, height) => {
  const luminance = new Uint8ClampedArray(width * height);
  for (let index = 0; index < luminance.length; index += 1) {
    const offset = index * 4;
    luminance[index] = Math.round(
      0.299 * data[offset] +
      0.587 * data[offset + 1] +
      0.114 * data[offset + 2],
    );
  }
  return luminance;
};

const decodeWithSharp = async (buffer, mimeType) => {
  if (!["image/jpeg", "image/png", "image/webp"].includes(mimeType)) {
    return null;
  }
  const { data, info } = await sharp(buffer)
    .ensureAlpha()
    .raw()
    .toBuffer({ resolveWithObject: true });
  return {
    data: new Uint8ClampedArray(data),
    width: info.width,
    height: info.height,
  };
};

export const decodeQrCode = async (buffer, mimeType) => {
  try {
    let image;
    if (mimeType === "image/png") {
      const png = PNG.sync.read(buffer);
      image = { data: new Uint8ClampedArray(png.data), width: png.width, height: png.height };
    } else if (mimeType === "image/jpeg") {
      const jpegImage = jpeg.decode(buffer, { useTArray: true });
      image = { data: jpegImage.data, width: jpegImage.width, height: jpegImage.height };
    } else {
      image = await decodeWithSharp(buffer, mimeType);
    }
    if (!image) return { status: "unsupported", data: "", format: "" };

    const result = jsQR(image.data, image.width, image.height);
    return result?.data
      ? { status: "decoded", data: result.data, format: "QR_CODE" }
      : { status: "not_found", data: "", format: "" };
  } catch {
    return { status: "invalid", data: "", format: "" };
  }
};

export const decodeSupportedBarcode = async (buffer, mimeType) => {
  try {
    const image = await decodeWithSharp(buffer, mimeType);
    if (!image) return { status: "unsupported", data: "", format: "" };
    const luminance = toLuminance(image.data, image.width, image.height);
    const source = new VerificationLuminanceSource(image.width, image.height, luminance);
    const bitmap = new BinaryBitmap(new HybridBinarizer(source));
    const hints = new Map();
    hints.set(DecodeHintType.POSSIBLE_FORMATS, [
      BarcodeFormat.CODE_128,
      BarcodeFormat.CODE_39,
      BarcodeFormat.EAN_13,
      BarcodeFormat.EAN_8,
      BarcodeFormat.UPC_A,
      BarcodeFormat.UPC_E,
      BarcodeFormat.ITF,
    ]);
    const reader = new MultiFormatReader();
    reader.setHints(hints);
    const decoded = reader.decode(bitmap);
    return {
      status: "decoded",
      data: decoded.getText(),
      format: decoded.getBarcodeFormat?.()?.toString?.() || "barcode",
    };
  } catch {
    return { status: "not_found", data: "", format: "" };
  }
};

export const inspectRitmanQrPayload = (payload, institutionName = "") => {
  if (!payload) {
    return { status: "not_found", officialEndpoint: "", reason: "No QR code was decoded" };
  }

  let url;
  try {
    url = new URL(payload);
  } catch {
    return { status: "invalid", officialEndpoint: "", reason: "Decoded QR data is not a valid URL" };
  }

  const isRitman =
    institutionName.trim().toLowerCase().includes("ritman") ||
    url.hostname.toLowerCase() === "campus.ritmanuniversity.org";

  if (!isRitman) {
    return { status: "unavailable", officialEndpoint: "", reason: "No authorised verification adapter matches this institution" };
  }

  if (url.protocol !== "https:" || url.hostname !== "campus.ritmanuniversity.org" ||
      url.pathname !== "/school-gate-checkin/card" ||
      !url.searchParams.get("code")) {
    return { status: "invalid", officialEndpoint: "", reason: "QR payload does not match the Ritman card verification structure" };
  }

  return {
    status: "unavailable",
    officialEndpoint: "https://campus.ritmanuniversity.org/school-gate-checkin/card",
    reason: "QR structure detected, but official identity verification service behaviour is not confirmed",
  };
};
