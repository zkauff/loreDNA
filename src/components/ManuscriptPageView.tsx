import { useEffect, useRef, useState } from 'react';
import type { PDFDocumentProxy } from 'pdfjs-dist';
import workerUrl from 'pdfjs-dist/build/pdf.worker.min.mjs?url';
import { ChevronLeft, ChevronRight, Download, LoaderCircle, Pencil } from 'lucide-react';
import { Modal } from './Modal';
import { createManuscriptPdf, pdfFilename, type ManuscriptPageOptions } from '../lib/manuscriptPdf';
import type { Project } from '../types';

interface PreparedPdf { pdf: PDFDocumentProxy; url: string; optionsKey: string }

export function ManuscriptPageView({ project, sceneId, onClose }: { project: Project; sceneId: string; onClose: () => void }) {
  const [options, setOptions] = useState<ManuscriptPageOptions>({ pageSize: 'LETTER' });
  const optionsKey = JSON.stringify(options);
  const [prepared, setPrepared] = useState<PreparedPdf | null>(null);
  const [page, setPage] = useState(1);
  const [zoom, setZoom] = useState('page');
  const [error, setError] = useState('');
  const [renderError, setRenderError] = useState('');
  const [retry, setRetry] = useState(0);
  const [pageText, setPageText] = useState('');
  const [rendered, setRendered] = useState(false);
  const viewport = useRef<HTMLDivElement>(null);
  const canvas = useRef<HTMLCanvasElement>(null);
  const [width, setWidth] = useState(700);
  const [height, setHeight] = useState(700);
  const ready = prepared?.optionsKey === optionsKey ? prepared : null;

  useEffect(() => {
    const element = viewport.current;
    if (!element) return;
    const observer = new ResizeObserver(([entry]) => {
      setWidth(Math.max(200, entry.contentRect.width));
      setHeight(Math.max(200, entry.contentRect.height));
    });
    observer.observe(element);
    return () => observer.disconnect();
  }, []);

  useEffect(() => {
    let cancelled = false;
    let url: string | undefined;
    let loadingTask: ReturnType<typeof import('pdfjs-dist')['getDocument']> | undefined;
    setPrepared(null); setError(''); setPage(1); setRendered(false);
    void (async () => {
      try {
        const [blob, pdfjs] = await Promise.all([createManuscriptPdf(project, options), import('pdfjs-dist')]);
        if (cancelled) return;
        url = URL.createObjectURL(blob);
        pdfjs.GlobalWorkerOptions.workerSrc = workerUrl;
        loadingTask = pdfjs.getDocument({ data: new Uint8Array(await blob.arrayBuffer()) });
        const pdf = await loadingTask.promise;
        if (!cancelled) setPrepared({ pdf, url, optionsKey });
      } catch {
        if (!cancelled) setError('Could not prepare the PDF. Your manuscript is safe. Please try again.');
      }
    })();
    return () => {
      cancelled = true;
      if (url) URL.revokeObjectURL(url);
      void loadingTask?.destroy();
    };
  }, [project, optionsKey, retry]);

  useEffect(() => {
    if (!ready || !canvas.current) return;
    let cancelled = false;
    let renderTask: ReturnType<Awaited<ReturnType<PDFDocumentProxy['getPage']>>['render']> | undefined;
    setRendered(false); setRenderError(''); setPageText('');
    void (async () => {
      try {
        const pdfPage = await ready.pdf.getPage(page);
        if (cancelled || !canvas.current) return;
        const base = pdfPage.getViewport({ scale: 1 });
        const scale = zoom === 'page' ? Math.min(width / base.width, height / base.height)
          : zoom === 'fit' ? Math.min(width / base.width, 1.5) : Number(zoom);
        const view = pdfPage.getViewport({ scale });
        const pixelRatio = Math.min(window.devicePixelRatio || 1, 2);
        const element = canvas.current;
        element.width = Math.floor(view.width * pixelRatio);
        element.height = Math.floor(view.height * pixelRatio);
        element.style.width = `${view.width}px`; element.style.height = `${view.height}px`;
        renderTask = pdfPage.render({ canvas: element, viewport: view, transform: [pixelRatio, 0, 0, pixelRatio, 0, 0] });
        await renderTask.promise;
        const text = await pdfPage.getTextContent();
        if (!cancelled) {
          setPageText(text.items.map(item => 'str' in item ? item.str : '').join(' '));
          setRendered(true);
        }
      } catch {
        if (!cancelled) setRenderError('This page could not be displayed. You can still download the PDF.');
      }
    })();
    return () => { cancelled = true; renderTask?.cancel(); };
  }, [ready, page, width, height, zoom]);

  return <Modal title="Manuscript · Page view" className="page-view-modal" onClose={onClose}>
    <div className="page-view-controls">
      <div className="page-settings">
        <label>Pages<select aria-label="PDF scope" value={options.sceneId ?? 'all'} onChange={event => setOptions(value => ({ ...value, sceneId: event.target.value === 'all' ? undefined : sceneId }))}>
          <option value="all">Whole manuscript</option><option value={sceneId}>Current chapter</option>
        </select></label>
        <label>Paper<select aria-label="Paper size" value={options.pageSize} onChange={event => setOptions(value => ({ ...value, pageSize: event.target.value as ManuscriptPageOptions['pageSize'] }))}>
          <option value="LETTER">US Letter</option><option value="A4">A4</option>
        </select></label>
      </div>
      <div className="page-view-actions">
        <button className="secondary-button" onClick={onClose}><Pencil size={14} />Back to editor</button>
        {ready ? <a className="review-button pdf-download" href={ready.url} download={pdfFilename(project.title)}><Download size={15} />Download PDF</a>
          : <button className="review-button" disabled><Download size={15} />Download PDF</button>}
      </div>
    </div>
    <p className="page-view-note">Read-only preview · Formatting and page breaks match the downloaded PDF.</p>
    <div className="pdf-viewport" ref={viewport} aria-busy={!error && (!ready || !rendered)}>
      {error ? <div className="pdf-message" role="alert"><p>{error}</p><button className="secondary-button" onClick={() => setRetry(value => value + 1)}>Try again</button></div>
        : !ready ? <div className="pdf-message" role="status"><LoaderCircle className="spin" size={24} /><p>Preparing your pages…</p></div>
        : <>
          {renderError && <p className="pdf-message" role="alert">{renderError}</p>}
          <div className="pdf-sheet" style={{ visibility: rendered ? 'visible' : 'hidden' }}>
            <canvas ref={canvas} role="img" aria-label={`Manuscript page ${page} of ${ready.pdf.numPages}`} />
            <p className="sr-only">{pageText}</p>
          </div>
          {!rendered && !renderError && <span className="pdf-rendering" role="status">Rendering page…</span>}
        </>}
    </div>
    <div className="page-view-footer">
      <div className="page-navigation">
        <button className="icon-button" aria-label="Previous page" disabled={!ready || page <= 1} onClick={() => setPage(value => value - 1)}><ChevronLeft size={18} /></button>
        <span aria-live="polite">Page {ready ? page : '—'} of {ready?.pdf.numPages ?? '—'}</span>
        <button className="icon-button" aria-label="Next page" disabled={!ready || page >= ready.pdf.numPages} onClick={() => setPage(value => value + 1)}><ChevronRight size={18} /></button>
      </div>
      <select aria-label="Page zoom" value={zoom} onChange={event => setZoom(event.target.value)}>
        <option value="page">Fit page</option><option value="fit">Fit width</option><option value="1">100%</option><option value="1.5">150%</option><option value="2">200%</option>
      </select>
    </div>
  </Modal>;
}
