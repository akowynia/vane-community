import { ChatArtifactRecord, ChatArtifactVersionRecord } from '@/lib/types';
import {
  contentToStructuredJson,
  getDefaultExtensionForArtifact,
  getMimeTypeForArtifact,
  markdownTableToSafeCsv,
  markdownTableToSafeTsv,
  sanitizeArtifactFilename,
  stripThinkingFromArtifact,
} from './helpers';
import { getArtifactModeConfig } from './modes';
import { parseMarkdownToSlides } from './slidesParser';
import { generateDocxUint8Array } from '@/lib/export/exportDocx';
import { generateXlsxUint8Array } from '@/lib/export/exportXlsx';
import { generatePptxUint8Array } from '@/lib/presentation/exportPptx';
import {
  buildNotePrintDocumentHtml,
  PrintSourceItem,
} from '@/lib/utils/printExport';

export interface RenderedArtifactDownload {
  data: Uint8Array | string;
  mimeType: string;
  filename: string;
  ext: string;
  isActiveMarkup: boolean;
}

function mapSources(rawSources: any[]): Array<{
  title?: string;
  url?: string;
  snippet?: string;
}> {
  if (!Array.isArray(rawSources)) return [];
  return rawSources.map((s: any) => ({
    title: s?.metadata?.title || s?.title,
    url: s?.metadata?.url || s?.url,
    snippet: s?.content || s?.snippet,
  }));
}

function toPrintSources(rawSources: any[]): PrintSourceItem[] {
  if (!Array.isArray(rawSources)) return [];
  return rawSources.map((s: any, idx: number) => ({
    id: idx + 1,
    metadata: {
      title:
        s?.metadata?.title ||
        s?.title ||
        s?.metadata?.url ||
        `Source [${idx + 1}]`,
      url: s?.metadata?.url || s?.url || '',
      snippet: s?.content || s?.snippet || '',
    },
    pageContent: s?.content || s?.snippet || '',
  }));
}

/**
 * Renders an artifact (or specific historical version) into the requested export format.
 */
export async function renderArtifactForDownload(params: {
  artifact: ChatArtifactRecord;
  requestedFormat?: string | null;
  targetVersion?: ChatArtifactVersionRecord | null;
}): Promise<RenderedArtifactDownload> {
  const { artifact, requestedFormat, targetVersion } = params;

  const title = targetVersion?.title || artifact.title;
  const rawContent = targetVersion?.content ?? artifact.content;
  const content = stripThinkingFromArtifact(rawContent);
  const kind = targetVersion?.kind || artifact.kind;
  const mode = targetVersion?.mode || artifact.mode || 'general';
  const styleCfg = artifact.docxStyleConfig || {};

  const effectiveFormat = (
    requestedFormat ||
    getDefaultExtensionForArtifact(
      kind,
      artifact.language,
      artifact.targetFormat,
    )
  )
    .toLowerCase()
    .trim();

  const sourcesList = mapSources(artifact.sources || []);
  const modeCfg = getArtifactModeConfig(mode);

  if (effectiveFormat === 'docx') {
    const docxBytes = await generateDocxUint8Array({
      documentTitle: title,
      includeSources: styleCfg.includeSources ?? true,
      includeMetadata: styleCfg.includeMetadata ?? true,
      pageSize: styleCfg.pageSize || 'A4',
      theme: styleCfg.theme || modeCfg.defaultTheme,
      includeCover: styleCfg.includeCover ?? false,
      includeToc: styleCfg.includeToc ?? false,
      includePageNumbers: styleCfg.includePageNumbers ?? true,
      author: styleCfg.author || 'Artur Kowynia',
      organization: styleCfg.organization,
      documentNumber: styleCfg.documentNumber,
      reportingPeriod: styleCfg.reportingPeriod,
      documentTypeLabel: modeCfg.label,
      singleDocumentMode: true,
      sections: [
        {
          title,
          subtitle: styleCfg.subtitle,
          date: new Date(
            targetVersion?.createdAt || artifact.updatedAt,
          ).toLocaleDateString(),
          content,
          sources: sourcesList,
        },
      ],
    });

    return {
      data: docxBytes,
      mimeType:
        'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
      filename: sanitizeArtifactFilename(title, 'docx'),
      ext: 'docx',
      isActiveMarkup: false,
    };
  }

  if (effectiveFormat === 'xlsx') {
    const xlsxBytes = await generateXlsxUint8Array({
      documentTitle: title,
      content,
      theme: styleCfg.theme || modeCfg.defaultTheme,
      author: styleCfg.author || 'Artur Kowynia',
      sources: styleCfg.includeSources === false ? [] : sourcesList,
    });

    return {
      data: xlsxBytes,
      mimeType:
        'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
      filename: sanitizeArtifactFilename(title, 'xlsx'),
      ext: 'xlsx',
      isActiveMarkup: false,
    };
  }

  if (effectiveFormat === 'pptx') {
    const slides = parseMarkdownToSlides(content, title);
    const pptxBytes = await generatePptxUint8Array({
      title,
      slides: slides as any,
      theme: styleCfg.slideTheme || 'warm-gold',
      sources: artifact.sources || [],
      includeSpeakerNotes: true,
      includeSources: styleCfg.includeSources ?? true,
    });

    return {
      data: pptxBytes,
      mimeType:
        'application/vnd.openxmlformats-officedocument.presentationml.presentation',
      filename: sanitizeArtifactFilename(title, 'pptx'),
      ext: 'pptx',
      isActiveMarkup: false,
    };
  }

  if (effectiveFormat === 'html' || effectiveFormat === 'pdf') {
    if (kind === 'html' && effectiveFormat === 'html') {
      return {
        data: content,
        mimeType: 'text/html; charset=utf-8',
        filename: sanitizeArtifactFilename(title, 'html'),
        ext: 'html',
        isActiveMarkup: true,
      };
    }

    const subtitleParts = [
      mode !== 'general' ? modeCfg.label : null,
      styleCfg.documentNumber,
      styleCfg.reportingPeriod,
      styleCfg.subtitle,
    ].filter(Boolean);

    const html = await buildNotePrintDocumentHtml({
      title,
      content,
      sources: toPrintSources(artifact.sources || []),
      includeSources: styleCfg.includeSources ?? true,
      metaSubtitle: subtitleParts.join(' • ') || undefined,
      pdfStyle: styleCfg.theme || modeCfg.defaultTheme || 'vane',
    });

    return {
      data: html,
      mimeType: 'text/html; charset=utf-8',
      filename: sanitizeArtifactFilename(title, 'html'),
      ext: 'html',
      isActiveMarkup: true,
    };
  }

  if (effectiveFormat === 'csv') {
    return {
      data: markdownTableToSafeCsv(content),
      mimeType: 'text/csv; charset=utf-8',
      filename: sanitizeArtifactFilename(title, 'csv'),
      ext: 'csv',
      isActiveMarkup: false,
    };
  }

  if (effectiveFormat === 'tsv') {
    return {
      data: markdownTableToSafeTsv(content),
      mimeType: 'text/tab-separated-values; charset=utf-8',
      filename: sanitizeArtifactFilename(title, 'tsv'),
      ext: 'tsv',
      isActiveMarkup: false,
    };
  }

  if (effectiveFormat === 'json') {
    return {
      data: contentToStructuredJson({
        title,
        kind,
        mode,
        content,
        currentVersion: targetVersion?.versionNumber || artifact.currentVersion,
        updatedAt: targetVersion?.createdAt || artifact.updatedAt,
        sources: artifact.sources,
      }),
      mimeType: 'application/json; charset=utf-8',
      filename: sanitizeArtifactFilename(title, 'json'),
      ext: 'json',
      isActiveMarkup: false,
    };
  }

  if (effectiveFormat === 'yaml' || effectiveFormat === 'yml') {
    return {
      data: content,
      mimeType: 'application/yaml; charset=utf-8',
      filename: sanitizeArtifactFilename(title, 'yaml'),
      ext: 'yaml',
      isActiveMarkup: false,
    };
  }

  if (effectiveFormat === 'xml') {
    return {
      data: content,
      mimeType: 'application/xml; charset=utf-8',
      filename: sanitizeArtifactFilename(title, 'xml'),
      ext: 'xml',
      isActiveMarkup: true,
    };
  }

  if (effectiveFormat === 'md') {
    return {
      data: content,
      mimeType: 'text/markdown; charset=utf-8',
      filename: sanitizeArtifactFilename(title, 'md'),
      ext: 'md',
      isActiveMarkup: false,
    };
  }

  if (effectiveFormat === 'txt') {
    return {
      data: content,
      mimeType: 'text/plain; charset=utf-8',
      filename: sanitizeArtifactFilename(title, 'txt'),
      ext: 'txt',
      isActiveMarkup: false,
    };
  }

  const fallbackExt = getDefaultExtensionForArtifact(
    kind,
    artifact.language,
    artifact.targetFormat,
  );
  const mimeType = getMimeTypeForArtifact(kind, artifact.language);
  return {
    data: content,
    mimeType: `${mimeType}; charset=utf-8`,
    filename: sanitizeArtifactFilename(title, fallbackExt),
    ext: fallbackExt,
    isActiveMarkup: fallbackExt === 'svg' || fallbackExt === 'html',
  };
}
