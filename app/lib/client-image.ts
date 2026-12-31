export const MAX_SOURCE_IMAGE_BYTES = 50 * 1024 * 1024;

export type ImagePurpose =
  | "community-logo"
  | "community-banner"
  | "ministry-banner"
  | "cell-cover"
  | "login-logo"
  | "login-background"
  | "visual-editor-image"
  | "post-image"
  | "profile-photo"
  | "platform-logo"
  | "platform-feed-banner"
  | "feedback-evidence";

// Capas ficam no servidor e aparecem em listas: nítidas, mas leves para abrir no celular.
const COVERS = new Set<ImagePurpose>(["community-banner", "ministry-banner", "cell-cover"]);
const LARGE_BACKGROUNDS = new Set<ImagePurpose>([
  "login-background",
  "platform-feed-banner",
]);

const COMPACT_ASSETS = new Set<ImagePurpose>([
  "login-logo",
  "profile-photo",
  "platform-logo",
]);

export async function prepareImageForUpload(file: File, purpose: ImagePurpose) {
  validateSourceImage(file);
  // Fotos frequentes precisam caber no feed e no avatar sem carregar megapixels
  // desnecessários. Todo alvo fica abaixo do teto da rota em worker/index.ts. Papéis de parede, logos e evidências mantêm seu perfil.
  const profile = purpose === "profile-photo"
    ? { maximum: 512, targetBytes: 160 * 1024 }
    : purpose === "post-image"
      ? { maximum: 1920, targetBytes: 600 * 1024 }
      : purpose === "community-logo"
        ? { maximum: 768, targetBytes: 300 * 1024 }
      : COVERS.has(purpose)
        ? { maximum: 2400, targetBytes: 1024 * 1024 }
      : LARGE_BACKGROUNDS.has(purpose)
    ? { maximum: 4096, targetBytes: 4 * 1024 * 1024 }
    : COMPACT_ASSETS.has(purpose)
      ? { maximum: 2048, targetBytes: 2 * 1024 * 1024 }
      : { maximum: 3200, targetBytes: (purpose === "feedback-evidence" ? 1.8 : 4) * 1024 * 1024 };
  const qualities = purpose === "profile-photo" || purpose === "post-image"
    ? [0.86, 0.8, 0.74, 0.68]
    : [0.96, 0.9, 0.84, 0.76, 0.68];
  const blob = await convertToWebp(file, profile.maximum, profile.targetBytes, qualities);
  return new File(
    [blob],
    `${file.name.replace(/\.[^.]+$/, "") || "imagem"}.${blob.type === "image/jpeg" ? "jpg" : blob.type === "image/png" ? "png" : "webp"}`,
    { type: blob.type, lastModified: Date.now() },
  );
}

function validateSourceImage(file: File) {
  if (!file.type.startsWith("image/") || file.type === "image/svg+xml") {
    throw new Error(
      "Escolha uma imagem válida. SVG não é aceito por segurança; use JPG, PNG, WebP, GIF, BMP ou AVIF.",
    );
  }
  if (file.size < 1 || file.size > MAX_SOURCE_IMAGE_BYTES) {
    throw new Error(
      "A imagem original deve ter no máximo 50 MB para a conversão automática.",
    );
  }
}

async function convertToWebp(
  file: File,
  maximumDimension: number,
  targetBytes: number,
  qualities: number[],
) {
  let bitmap: ImageBitmap;
  try {
    bitmap = await createImageBitmap(file);
  } catch {
    throw new Error(
      "O navegador não conseguiu abrir esta imagem. Tente JPG, PNG, WebP, GIF, BMP ou AVIF.",
    );
  }
  try {
    let smallest: Blob | null = null;
    const dimensions = [
      maximumDimension,
      Math.round(maximumDimension * 0.82),
      Math.round(maximumDimension * 0.68),
      Math.round(maximumDimension * 0.5),
      Math.round(maximumDimension * 0.35),
    ];
    // Navegador que não grava WebP devolve PNG: serve se couber; senão, JPEG sobre branco.
    let format: "image/webp" | "image/jpeg" = "image/webp";
    for (const maximum of dimensions) {
      const scale = Math.min(1, maximum / Math.max(bitmap.width, bitmap.height));
      const canvas = document.createElement("canvas");
      canvas.width = Math.max(1, Math.round(bitmap.width * scale));
      canvas.height = Math.max(1, Math.round(bitmap.height * scale));
      const context = canvas.getContext("2d", { alpha: true });
      if (!context) continue;
      context.imageSmoothingEnabled = true;
      context.imageSmoothingQuality = "high";
      context.drawImage(bitmap, 0, 0, canvas.width, canvas.height);
      for (const quality of qualities) {
        let candidate = await canvasToBlob(canvas, quality, format);
        if (candidate && format === "image/webp" && candidate.type !== "image/webp" && candidate.size > targetBytes) {
          format = "image/jpeg";
        }
        if (format === "image/jpeg") {
          context.globalCompositeOperation = "destination-over";
          context.fillStyle = "#ffffff";
          context.fillRect(0, 0, canvas.width, canvas.height);
          candidate = await canvasToBlob(canvas, quality, format);
        }
        if (!candidate) continue;
        if (!smallest || candidate.size < smallest.size) smallest = candidate;
        if (candidate.size <= targetBytes) return candidate;
      }
    }
    if (smallest && smallest.size <= targetBytes) return smallest;
    throw new Error(
      "Não foi possível otimizar esta imagem sem comprometer a qualidade. Tente outra foto.",
    );
  } finally {
    bitmap.close();
  }
}

function canvasToBlob(canvas: HTMLCanvasElement, quality: number, format: string) {
  return new Promise<Blob | null>((resolve) =>
    canvas.toBlob(resolve, format, quality),
  );
}
