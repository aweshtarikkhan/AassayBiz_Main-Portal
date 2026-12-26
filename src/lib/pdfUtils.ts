import { jsPDF } from "jspdf";
import html2canvas from "html2canvas";

function inferImageMime(url: string, rawType: string, bytes: Uint8Array): string {
  const cleanType = (rawType || "").split(";")[0].trim().toLowerCase();
  if (cleanType.startsWith("image/")) return cleanType;

  // Detect MIME type from magic bytes when a server returns application/octet-stream
  if (bytes.length >= 8 && bytes[0] === 0x89 && bytes[1] === 0x50 && bytes[2] === 0x4e && bytes[3] === 0x47) {
    return "image/png";
  }
  if (bytes.length >= 3 && bytes[0] === 0xff && bytes[1] === 0xd8 && bytes[2] === 0xff) {
    return "image/jpeg";
  }
  if (bytes.length >= 6 && bytes[0] === 0x47 && bytes[1] === 0x49 && bytes[2] === 0x46) {
    return "image/gif";
  }
  if (
    bytes.length >= 12 &&
    bytes[0] === 0x52 && bytes[1] === 0x49 && bytes[2] === 0x46 && bytes[3] === 0x46 &&
    bytes[8] === 0x57 && bytes[9] === 0x45 && bytes[10] === 0x42 && bytes[11] === 0x50
  ) {
    return "image/webp";
  }
  try {
    const head = new TextDecoder("utf-8", { fatal: false }).decode(bytes.slice(0, 256)).trimStart().toLowerCase();
    if (head.startsWith("<svg") || (head.startsWith("<?xml") && head.includes("<svg"))) {
      return "image/svg+xml";
    }
  } catch {
    // ignore decode errors
  }

  const pathOnly = url.split("?")[0].split("#")[0].toLowerCase();
  if (pathOnly.endsWith(".png")) return "image/png";
  if (pathOnly.endsWith(".jpg") || pathOnly.endsWith(".jpeg")) return "image/jpeg";
  if (pathOnly.endsWith(".webp")) return "image/webp";
  if (pathOnly.endsWith(".gif")) return "image/gif";
  if (pathOnly.endsWith(".svg")) return "image/svg+xml";
  return cleanType || "image/png";
}

function downscaleOversizedDataUrl(dataUrl: string, mime: string): Promise<string> {
  if (mime === "image/svg+xml" || mime === "image/gif") {
    return Promise.resolve(dataUrl);
  }
  return new Promise((resolve) => {
    const img = new Image();
    img.onload = () => {
      const nw = img.naturalWidth;
      const nh = img.naturalHeight;
      const maxDim = 1600;
      if (nw <= maxDim && nh <= maxDim) {
        resolve(dataUrl);
        return;
      }
      try {
        const scale = maxDim / Math.max(nw, nh);
        const w = Math.max(1, Math.round(nw * scale));
        const h = Math.max(1, Math.round(nh * scale));
        const canvas = document.createElement("canvas");
        canvas.width = w;
        canvas.height = h;
        const ctx = canvas.getContext("2d");
        if (!ctx) {
          resolve(dataUrl);
          return;
        }
        ctx.imageSmoothingEnabled = true;
        ctx.imageSmoothingQuality = "high";
        ctx.drawImage(img, 0, 0, w, h);
        const outMime = mime === "image/jpeg" ? "image/jpeg" : "image/png";
        const out = outMime === "image/jpeg" ? canvas.toDataURL(outMime, 0.92) : canvas.toDataURL(outMime);
        resolve(out || dataUrl);
      } catch {
        resolve(dataUrl);
      }
    };
    img.onerror = () => resolve(dataUrl);
    img.src = dataUrl;
  });
}

async function fetchImageBlob(url: string, cacheMode: RequestCache): Promise<Blob | null> {
  try {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), 10000);
    const res = await fetch(url, { mode: "cors", cache: cacheMode, signal: controller.signal });
    clearTimeout(timer);
    if (!res.ok) return null;
    return await res.blob();
  } catch {
    return null;
  }
}

function cleanSignaturePaperBg(dataUrl: string, mime: string): Promise<string> {
  if (mime === "image/svg+xml" || mime === "image/gif") return Promise.resolve(dataUrl);
  return new Promise((resolve) => {
    const img = new Image();
    img.onload = () => {
      try {
        const w = img.naturalWidth;
        const h = img.naturalHeight;
        if (!w || !h) return resolve(dataUrl);
        const canvas = document.createElement("canvas");
        canvas.width = w;
        canvas.height = h;
        const ctx = canvas.getContext("2d");
        if (!ctx) return resolve(dataUrl);
        ctx.drawImage(img, 0, 0, w, h);
        const imgData = ctx.getImageData(0, 0, w, h);
        const d = imgData.data;

        // Only run knockout if corners look opaque & light/grey (typical photographed signature)
        const corners = [0, (w - 1) * 4, (h - 1) * w * 4, ((h - 1) * w + (w - 1)) * 4];
        let opaqueLight = 0;
        let maxPaperLuma = 0;
        let minPaperLuma = 255;
        for (const idx of corners) {
          const r = d[idx], g = d[idx + 1], b = d[idx + 2], a = d[idx + 3];
          const luma = 0.299 * r + 0.587 * g + 0.114 * b;
          if (a > 235 && luma > 125) {
            opaqueLight++;
            if (luma > maxPaperLuma) maxPaperLuma = luma;
            if (luma < minPaperLuma) minPaperLuma = luma;
          }
        }
        if (opaqueLight < 3) return resolve(dataUrl);

        // Make pixels close to or brighter than paper tone transparent, preserving ink cleanly
        const cutoff = Math.max(120, minPaperLuma - 24);
        const feather = cutoff - 32;
        for (let i = 0; i < d.length; i += 4) {
          const r = d[i], g = d[i + 1], b = d[i + 2], a = d[i + 3];
          if (a === 0) continue;
          const luma = 0.299 * r + 0.587 * g + 0.114 * b;
          const sat = Math.max(r, g, b) - Math.min(r, g, b);
          if (luma >= cutoff && sat < 40) {
            d[i + 3] = 0;
          } else if (luma > feather && sat < 40) {
            const ratio = (cutoff - luma) / (cutoff - feather);
            d[i + 3] = Math.round(a * Math.max(0, Math.min(1, ratio)));
          }
        }
        ctx.putImageData(imgData, 0, 0);
        resolve(canvas.toDataURL("image/png") || dataUrl);
      } catch {
        resolve(dataUrl);
      }
    };
    img.onerror = () => resolve(dataUrl);
    img.src = dataUrl;
  });
}

async function urlToDataUrl(url: string, knockOutPaper = false): Promise<string | null> {
  try {
    // Prefer no-store first so we never reuse a non-CORS cached <img> response.
    let blob = await fetchImageBlob(url, "no-store");
    if (!blob) {
      blob = await fetchImageBlob(url, "default");
    }
    if (!blob) return null;

    const buf = await blob.arrayBuffer();
    const bytes = new Uint8Array(buf);
    const mime = inferImageMime(url, blob.type, bytes);
    const normalizedBlob = blob.type === mime ? blob : new Blob([buf], { type: mime });

    const dataUrl = await new Promise<string | null>((resolve) => {
      const reader = new FileReader();
      reader.onloadend = () => resolve(typeof reader.result === "string" ? reader.result : null);
      reader.onerror = () => resolve(null);
      reader.readAsDataURL(normalizedBlob);
    });
    if (!dataUrl) return null;
    const scaled = await downscaleOversizedDataUrl(dataUrl, mime);
    return knockOutPaper ? await cleanSignaturePaperBg(scaled, mime) : scaled;
  } catch {
    return null;
  }
}

async function waitForImagesLoaded(root: HTMLElement): Promise<void> {
  const imgs = Array.from(root.querySelectorAll("img"));
  await Promise.all(
    imgs.map((img) => {
      if (img.complete) return Promise.resolve();
      return new Promise<void>((resolve) => {
        const done = () => {
          clearTimeout(timer);
          img.removeEventListener("load", done);
          img.removeEventListener("error", done);
          resolve();
        };
        const timer = setTimeout(done, 6000);
        img.addEventListener("load", done, { once: true });
        img.addEventListener("error", done, { once: true });
      });
    })
  );
}

// html2canvas 1.4.1 instantiates `new FontMetrics(document)` against the LIVE `document`
// (not `clonedDoc`), appending `<span>Hidden Text</span><img src=SMALL_IMAGE width=1 height=1>`.
// Tailwind Preflight's `img { display: block }` pushes that 1x1 img onto a second line below
// the span, inflating `baseline = img.offsetTop - span.offsetTop + 2` and shifting ALL text
// downward into/below boxes and pills across every template.
const HTML2CANVAS_MEASURE_IMG_CSS = `
  img[src^="data:image/gif;base64,R0lGODlhAQABAIAAAAAAAP///yH5BAEAAAAALAAAAAABAAEAAAIBRAA7"] {
    display: inline !important;
    vertical-align: baseline !important;
    margin: 0 !important;
    padding: 0 !important;
    border: 0 !important;
    max-width: none !important;
    height: 1px !important;
    width: 1px !important;
  }
`;

export function applyPaperDimensionsToClone(
  el: HTMLElement | null,
  pW: number,
  pH: number,
  paperKey: string
) {
  if (!el) return;
  const targetPxWidth = Math.round(pW * 3.779528);
  const targetPxHeight = Math.round(pH * 3.779528);
  el.style.width = `${targetPxWidth}px`;
  el.style.maxWidth = `${targetPxWidth}px`;
  el.style.minWidth = `${targetPxWidth}px`;
  if (paperKey !== "pos80") {
    el.style.minHeight = `${targetPxHeight}px`;
    el.style.display = "flex";
    el.style.flexDirection = "column";
  }
  el.style.boxShadow = "none";
  el.style.border = "none";
  el.style.borderRadius = "0";
  el.style.margin = "0";
  el.style.boxSizing = "border-box";
}

/**
 * Captures an HTML element to a canvas while inlining external <img> URLs as data URIs
 * and fixing html2canvas FontMetrics baseline measurement on the live document so text
 * stays centered in boxes/pills and logos, signatures, and QR images always render.
 */
export async function captureElementToCanvas(
  element: HTMLElement,
  options: Partial<Parameters<typeof html2canvas>[1]> = {}
): Promise<HTMLCanvasElement> {
  if (typeof document !== "undefined" && (document as any).fonts?.ready) {
    await Promise.race([
      (document as any).fonts.ready.catch(() => {}),
      new Promise((r) => setTimeout(r, 1500)),
    ]);
  }

  await waitForImagesLoaded(element);

  const imgs = Array.from(element.querySelectorAll("img"));
  const urlMeta = new Map<string, boolean>();
  imgs.forEach((img) => {
    const src = img.currentSrc || img.getAttribute("src") || "";
    if (!src || src.startsWith("data:")) return;
    const isSig =
      (img.alt || "").toLowerCase().includes("signature") ||
      img.style.mixBlendMode === "multiply" ||
      getComputedStyle(img).mixBlendMode === "multiply";
    urlMeta.set(src, Boolean(urlMeta.get(src) || isSig));
  });

  const inlinedMap = new Map<string, string>();
  await Promise.all(
    Array.from(urlMeta.entries()).map(async ([url, isSig]) => {
      const dataUrl = await urlToDataUrl(url, isSig);
      if (dataUrl) inlinedMap.set(url, dataUrl);
    })
  );

  // Inject into LIVE document.head because html2canvas creates `new FontMetrics(document)`.
  const liveFixStyle = document.createElement("style");
  liveFixStyle.setAttribute("data-html2canvas-fontmetrics-fix", "true");
  liveFixStyle.textContent = HTML2CANVAS_MEASURE_IMG_CSS;
  document.head.appendChild(liveFixStyle);

  const userOnClone = options.onclone;
  try {
    return await html2canvas(element, {
      scale: 2,
      useCORS: true,
      logging: false,
      backgroundColor: "#ffffff",
      ...options,
      onclone: (clonedDoc, clonedEl) => {
        const normStyle = clonedDoc.createElement("style");
        normStyle.textContent = `
          * {
            -webkit-font-smoothing: antialiased;
          }
          ${HTML2CANVAS_MEASURE_IMG_CSS}
          svg {
            display: inline-block !important;
            vertical-align: middle !important;
            flex-shrink: 0 !important;
          }
          table th,
          table td {
            vertical-align: middle !important;
          }
        `;
        clonedDoc.head.appendChild(normStyle);

        // Scope strictly to `clonedEl` (NOT `clonedDoc`, which includes sidebar/header images).
        const origImgs = Array.from(element.querySelectorAll("img"));
        const clonedImgs = Array.from(clonedEl.querySelectorAll("img"));
        clonedImgs.forEach((cImg, idx) => {
          const rawSrc = cImg.getAttribute("src") || "";
          const absSrc = cImg.src || "";
          let absoluteFromRaw = "";
          try {
            if (rawSrc && typeof window !== "undefined") {
              absoluteFromRaw = new URL(rawSrc, window.location.href).href;
            }
          } catch {
            // ignore invalid URL
          }
          const resolved =
            inlinedMap.get(absSrc) ||
            (absoluteFromRaw ? inlinedMap.get(absoluteFromRaw) : undefined) ||
            inlinedMap.get(rawSrc);

          const indexedOrig =
            clonedImgs.length === origImgs.length ? origImgs[idx] : undefined;
          const origImg =
            indexedOrig &&
            ((indexedOrig.getAttribute("src") || "") === rawSrc ||
              indexedOrig.currentSrc === absSrc ||
              (absoluteFromRaw && indexedOrig.currentSrc === absoluteFromRaw))
              ? indexedOrig
              : origImgs.find(
                  (o) =>
                    (o.getAttribute("src") || "") === rawSrc ||
                    o.currentSrc === absSrc ||
                    (absoluteFromRaw && o.currentSrc === absoluteFromRaw)
                );

          if (resolved) {
            cImg.removeAttribute("crossorigin");
            cImg.removeAttribute("loading");
            cImg.loading = "eager";
            cImg.decoding = "sync";
            cImg.setAttribute("src", resolved);
            cImg.src = resolved;
          }
          const blend = cImg.style.mixBlendMode || (origImg ? getComputedStyle(origImg).mixBlendMode : "");
          if (blend === "multiply") {
            cImg.style.mixBlendMode = "normal";
          }
          // html2canvas ignores CSS object-fit: contain and stretches non-matching aspect boxes.
          // Snap rendered width/height to the natural aspect ratio inside the original box.
          const fit = cImg.style.objectFit || (origImg ? getComputedStyle(origImg).objectFit : "");
          if (fit === "contain" && origImg && origImg.naturalWidth > 0 && origImg.naturalHeight > 0) {
            const rect = origImg.getBoundingClientRect();
            if (rect.width > 0 && rect.height > 0) {
              const natRatio = origImg.naturalWidth / origImg.naturalHeight;
              const boxRatio = rect.width / rect.height;
              if (Math.abs(natRatio - boxRatio) > 0.02) {
                if (natRatio > boxRatio) {
                  cImg.style.width = `${rect.width}px`;
                  cImg.style.height = `${rect.width / natRatio}px`;
                } else {
                  cImg.style.height = `${rect.height}px`;
                  cImg.style.width = `${rect.height * natRatio}px`;
                }
              }
            }
          }
        });
        if (userOnClone) {
          userOnClone(clonedDoc, clonedEl);
        }
      },
    });
  } finally {
    liveFixStyle.remove();
  }
}

export const exportFullPagePDF = async (elementId: string, filename: string) => {
  const element = document.getElementById(elementId);
  if (!element) return;

  const canvas = await captureElementToCanvas(element, { scale: 2 });
  const imgData = canvas.toDataURL("image/jpeg", 1.0);
  const pdf = new jsPDF("p", "mm", "a4");
  
  const pdfWidth = pdf.internal.pageSize.getWidth();
  const pdfHeight = pdf.internal.pageSize.getHeight();
  const imgHeight = (canvas.height * pdfWidth) / canvas.width;
  
  let heightLeft = imgHeight;
  let position = 0;
  
  pdf.addImage(imgData, "JPEG", 0, position, pdfWidth, imgHeight);
  heightLeft -= pdfHeight;
  
  while (heightLeft > 0) {
    position -= pdfHeight;
    pdf.addPage();
    pdf.addImage(imgData, "JPEG", 0, position, pdfWidth, imgHeight);
    heightLeft -= pdfHeight;
  }
  
  pdf.save(`${filename}.pdf`);
};
