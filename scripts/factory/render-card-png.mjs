#!/usr/bin/env node
/**
 * Renders either an existing blog SVG or a generated dark charcoal/clay metric card
 * into a 2x retina watermarked PNG (1200x675) for Typefully X/Substack uploads.
 */
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { Resvg } from "@resvg/resvg-js";

function escapeXml(str) {
  return String(str || "")
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;");
}

function wrapLines(text, maxChars = 42, maxLines = 3) {
  const words = String(text || "").split(/\s+/).filter(Boolean);
  const lines = [];
  let current = "";
  for (const word of words) {
    if ((current ? `${current} ${word}` : word).length > maxChars) {
      if (current) lines.push(current);
      current = word;
      if (lines.length === maxLines - 1) break;
    } else {
      current = current ? `${current} ${word}` : word;
    }
  }
  if (current && lines.length < maxLines) lines.push(current);
  return lines;
}

/**
 * Build a minimalist 16:9 dark charcoal (#30302E), ivory (#FAF9F5), clay (#D97757)
 * cover/data card SVG carrying one big finding + optional comparison bars.
 */
export function buildDataCardSvg({
  headline,
  heroStat,
  subline,
  bars = [],
}) {
  const titleLines = wrapLines(headline, 36, 2);
  const barSvg = bars
    .slice(0, 3)
    .map((bar, idx) => {
      const y = 390 + idx * 62;
      const pct = Math.max(4, Math.min(100, Number(bar.pct ?? 50)));
      const width = Math.round((760 * pct) / 100);
      const fill = bar.highlight ? "#D97757" : "#B5B3AA";
      return `
        <text x="64" y="${y}" font-family="DM Sans, Helvetica, Arial, sans-serif" font-size="22" fill="#FAF9F5">${escapeXml(bar.label)}</text>
        <text x="1136" y="${y}" text-anchor="end" font-family="DM Mono, Menlo, monospace" font-size="22" fill="${fill}">${escapeXml(bar.valueText)}</text>
        <rect x="64" y="${y + 12}" width="1072" height="14" rx="4" fill="#3C3C39"/>
        <rect x="64" y="${y + 12}" width="${Math.round((1072 * pct) / 100)}" height="14" rx="4" fill="${fill}"/>
      `;
    })
    .join("");

  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 1200 675" width="1200" height="675">
  <rect width="1200" height="675" fill="#30302E"/>
  <rect x="24" y="24" width="1152" height="627" rx="20" fill="#31312F" stroke="#474743" stroke-width="2"/>
  <text x="64" y="135" font-family="Newsreader, Georgia, serif" font-weight="600" font-size="52" fill="#D97757">${escapeXml(heroStat)}</text>
  ${titleLines
    .map(
      (line, i) =>
        `<text x="64" y="${210 + i * 52}" font-family="Newsreader, Georgia, serif" font-weight="500" font-size="40" fill="#FAF9F5">${escapeXml(line)}</text>`
    )
    .join("")}
  <text x="64" y="${225 + titleLines.length * 52}" font-family="DM Sans, Helvetica, Arial, sans-serif" font-size="22" fill="#B5B3AA">${escapeXml(subline)}</text>
  ${barSvg}
  <text x="64" y="616" font-family="DM Mono, Menlo, monospace" font-size="18" fill="#B5B3AA">@0xadityaa</text>
  <text x="1136" y="616" text-anchor="end" font-family="DM Mono, Menlo, monospace" font-size="18" fill="#B5B3AA">0xadityaa.dev</text>
</svg>`;
}

/**
 * Render an existing SVG file or raw SVG string into a 1200px-wide PNG file.
 */
export function renderSvgToPng({ svgPath = null, svgString = null, outPath }) {
  let xml = svgString;
  if (!xml && svgPath) {
    xml = fs.readFileSync(svgPath, "utf8");
    // Stamp a subtle attribution footer onto existing 560px blog SVGs if not already present.
    if (!xml.includes("@0xadityaa")) {
      xml = xml.replace(
        /<\/svg>\s*$/i,
        `<text x="536" y="18" text-anchor="end" font-family="DM Mono, Menlo, monospace" font-size="11" fill="#B5B3AA">@0xadityaa</text></svg>`
      );
    }
  }
  if (!xml) throw new Error("Either svgPath or svgString is required");

  const resvg = new Resvg(xml, {
    fitTo: { mode: "width", value: 1200 },
    background: "#30302E",
  });
  const pngBuffer = resvg.render().asPng();
  fs.mkdirSync(path.dirname(outPath), { recursive: true });
  fs.writeFileSync(outPath, pngBuffer);
  return { outPath, bytes: pngBuffer.length };
}

if (import.meta.url === `file://${process.argv[1]}`) {
  if (process.argv.includes("--self-test")) {
    const tmpOut = path.join(os.tmpdir(), `factory-card-test-${Date.now()}.png`);
    const svg = buildDataCardSvg({
      heroStat: "23,895 tokens",
      headline: "Ten MCP servers before your first word",
      subline: "Measured tool-schema overhead across 11 servers",
      bars: [
        { label: "10 MCP servers loaded", valueText: "23,895 tok", pct: 95, highlight: true },
        { label: "Actual user prompt", valueText: "600 tok", pct: 6, highlight: false },
      ],
    });
    const res = renderSvgToPng({ svgString: svg, outPath: tmpOut });
    const magic = fs.readFileSync(tmpOut).subarray(0, 4).toString("hex");
    fs.unlinkSync(tmpOut);
    if (magic !== "89504e47" || res.bytes < 5000) {
      throw new Error(`Invalid PNG render (${magic}, ${res.bytes} bytes)`);
    }
    console.log(`render-card-png self-test passed (${res.bytes} bytes).`);
  }
}
