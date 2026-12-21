// The apps this project can build. `suite` is the whole one suite (one.html); the others are ONE editor each, like Word / Excel / PowerPoint.
// file = one-src/dist/<file>.html (a self-contained page, built by one-src/bundle.py). exts = file types the app registers with the system.
export const APPS = {
  suite: { name: 'oeper one', bin: 'one-suite', id: 'dev.oeper.one', file: 'one', about: 'oneWord, oneSheet, oneSlide and more, as an app',
    exts: [['oneword', 'oneWord document'], ['onesheet', 'oneSheet spreadsheet'], ['oneslide', 'oneSlide presentation'], ['oneidea', 'oneIdea notes'], ['onesite', 'oneSite page'], ['onedraw', 'oneDraw drawing']] },
  word: { name: 'oneWord', bin: 'oneWord', id: 'dev.oeper.one.word', file: 'oneword', color: '#185abd', letter: 'W', about: 'Documents: write, format and export to Word, PDF and more',
    exts: [['oneword', 'oneWord document'], ['docx', 'Word document'], ['md', 'Markdown document']] },
  sheet: { name: 'oneSheet', bin: 'oneSheet', id: 'dev.oeper.one.sheet', file: 'onesheet', color: '#107c41', letter: 'S', about: 'Spreadsheets with formulas, charts and Excel import',
    exts: [['onesheet', 'oneSheet spreadsheet'], ['xlsx', 'Excel workbook'], ['csv', 'CSV table']] },
  slide: { name: 'oneSlide', bin: 'oneSlide', id: 'dev.oeper.one.slide', file: 'oneslide', color: '#c43e1c', letter: 'P', about: 'Presentations with PowerPoint import',
    exts: [['oneslide', 'oneSlide presentation'], ['pptx', 'PowerPoint presentation']] },
  idea: { name: 'oneIdea', bin: 'oneIdea', id: 'dev.oeper.one.idea', file: 'oneidea', color: '#7719aa', letter: 'I', about: 'Notebooks, mind maps and study tools',
    exts: [['oneidea', 'oneIdea notes']] },
  site: { name: 'oneSite', bin: 'oneSite', id: 'dev.oeper.one.site', file: 'onesite', color: '#00838f', glyph: 'web', about: 'Build and export simple websites',
    exts: [['onesite', 'oneSite page']] },
  draw: { name: 'oneDraw', bin: 'oneDraw', id: 'dev.oeper.one.draw', file: 'onedraw', color: '#e8710a', glyph: 'draw', about: 'An infinite whiteboard for sketches and diagrams',
    exts: [['onedraw', 'oneDraw drawing']] },
  pdf: { name: 'onePDF', bin: 'onePDF', id: 'dev.oeper.one.pdf', file: 'onepdf', color: '#c5221f', glyph: 'picture_as_pdf', about: 'Read, annotate, merge and split PDFs',
    exts: [['pdf', 'PDF document']] },
  lang: { name: 'oneLang', bin: 'oneLang', id: 'dev.oeper.one.lang', file: 'onelang', color: '#1a73e8', glyph: 'translate', about: 'Translate text, documents and websites',
    exts: [] },
};
export const ids = Object.keys(APPS);
