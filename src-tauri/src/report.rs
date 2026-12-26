//! PDF rendering of the system report shown on the Hardware page.
//!
//! The report content is assembled in the frontend (the same structure feeds
//! the clipboard copy) and rendered here as an A4 PDF using the Segoe UI and
//! Consolas fonts shipped with Windows, so Ukrainian and English text is
//! embedded correctly without shipping font files.

use crate::error::AppError;
use printpdf::*;
use serde::{Deserialize, Serialize};
use std::fs::File;
use std::path::{Path, PathBuf};

/* ----------------------------- Data contract ----------------------------- */

#[derive(Debug, Clone, Serialize, Deserialize, Default)]
#[serde(rename_all = "camelCase")]
pub struct ReportRow {
    pub label: String,
    pub value: String,
    #[serde(default)]
    pub mono: bool,
}

#[derive(Debug, Clone, Serialize, Deserialize, Default)]
#[serde(rename_all = "camelCase")]
pub struct ReportBlock {
    #[serde(default)]
    pub title: String,
    #[serde(default)]
    pub subtitle: String,
    #[serde(default)]
    pub rows: Vec<ReportRow>,
}

#[derive(Debug, Clone, Serialize, Deserialize, Default)]
#[serde(rename_all = "camelCase")]
pub struct ReportSection {
    pub title: String,
    #[serde(default)]
    pub blocks: Vec<ReportBlock>,
}

#[derive(Debug, Clone, Serialize, Deserialize, Default)]
#[serde(rename_all = "camelCase")]
pub struct ReportDocument {
    pub title: String,
    #[serde(default)]
    pub subtitle: String,
    #[serde(default)]
    pub generated_at: String,
    #[serde(default)]
    pub app_version: String,
    #[serde(default)]
    pub sections: Vec<ReportSection>,
    #[serde(default)]
    pub footer: String,
}

/* ------------------------------- Layout ---------------------------------- */

const PAGE_W: f32 = 210.0;
const PAGE_H: f32 = 297.0;
const MARGIN_X: f32 = 16.0;
const CONTENT_W: f32 = PAGE_W - MARGIN_X * 2.0;
const CONTENT_TOP_FIRST: f32 = 53.0;
const CONTENT_TOP_NEXT: f32 = 24.5;
const CONTENT_BOTTOM: f32 = 278.5;
const PT_TO_MM: f32 = 0.352_778;

const ROW_LABEL_W: f32 = 44.0;
const ROW_GAP: f32 = 4.0;
const ROW_LINE_H: f32 = 4.35;
const ROW_PAD: f32 = 2.0;
const FRESH_AVAIL: f32 = CONTENT_BOTTOM - CONTENT_TOP_NEXT;
const BLOCK_HEADING_H: f32 = 6.0;
const BLOCK_TRAILING_H: f32 = 2.4;
const SECTION_HEADER_H: f32 = 9.0;

type Rgb8 = (u8, u8, u8);

const NAVY: Rgb8 = (11, 15, 28);
const ACCENT: Rgb8 = (88, 132, 255);
const ACCENT2: Rgb8 = (160, 108, 255);
const INK: Rgb8 = (17, 24, 39);
const MUTED: Rgb8 = (92, 104, 124);
const FAINT: Rgb8 = (142, 152, 170);
const LINE: Rgb8 = (224, 228, 237);
const ZEBRA: Rgb8 = (245, 247, 251);
const WHITE: Rgb8 = (255, 255, 255);
const GOOD: Rgb8 = (4, 130, 92);
const WARN: Rgb8 = (176, 112, 8);
const BAD: Rgb8 = (200, 48, 48);

fn rgb(color: Rgb8) -> Color {
    Color::Rgb(Rgb::new(
        color.0 as f32 / 255.0,
        color.1 as f32 / 255.0,
        color.2 as f32 / 255.0,
        None,
    ))
}

/* --------------------------- Text measurement ---------------------------- */

fn char_width_em(ch: char) -> f32 {
    match ch {
        ' ' => 0.28,
        'i' | 'l' | 'I' | 'j' | 't' | 'f' | 'r' | '.' | ',' | ':' | ';' | '!' | '|' | '\''
        | '`' | '(' | ')' | '[' | ']' => 0.33,
        '·' => 0.36,
        '’' | '‘' | '“' | '”' => 0.36,
        'm' | 'w' | 'M' | 'W' => 0.86,
        '—' | '–' => 1.0,
        '-' | '_' | '/' | '\\' | '+' | '=' => 0.5,
        c if c.is_ascii_digit() => 0.56,
        c if c.is_ascii_uppercase() => 0.66,
        c if c.is_ascii_lowercase() => 0.52,
        c if (c as u32) >= 0x400 => 0.58,
        _ => 0.62,
    }
}

/// Estimated rendered width of `text` in millimetres. The PDF fonts have no
/// public metric API in printpdf, so wrapping and right alignment rely on this
/// conservative Segoe UI / Consolas width model.
pub fn estimate_width(text: &str, size_pt: f32, mono: bool) -> f32 {
    let em = size_pt * PT_TO_MM;
    let units: f32 = text
        .chars()
        .map(|ch| if mono { 0.55 } else { char_width_em(ch) })
        .sum();
    units * em
}

/// Greedy word wrap using the width model; words longer than a line are split
/// by characters so nothing overflows the column.
pub fn wrap_text(text: &str, max_width: f32, size_pt: f32, mono: bool) -> Vec<String> {
    if text.is_empty() {
        return vec![String::new()];
    }
    let mut lines: Vec<String> = Vec::new();
    for paragraph in text.split('\n') {
        let mut current = String::new();
        for word in paragraph.split_whitespace() {
            let mut remaining = word;
            while !remaining.is_empty() {
                let candidate = if current.is_empty() {
                    remaining.to_string()
                } else {
                    format!("{current} {remaining}")
                };
                if estimate_width(&candidate, size_pt, mono) <= max_width {
                    current = candidate;
                    break;
                }
                if !current.is_empty() {
                    lines.push(std::mem::take(&mut current));
                    continue;
                }
                // A single word is wider than the column: split it by chars.
                let mut chunk = String::new();
                let mut consumed = 0usize;
                for (idx, ch) in remaining.char_indices() {
                    let mut trial = chunk.clone();
                    trial.push(ch);
                    if !chunk.is_empty() && estimate_width(&trial, size_pt, mono) > max_width {
                        break;
                    }
                    chunk.push(ch);
                    consumed = idx + ch.len_utf8();
                }
                lines.push(chunk);
                remaining = &remaining[consumed..];
            }
        }
        lines.push(current);
    }
    lines
}

fn fit_text(text: &str, max_width: f32, size_pt: f32) -> String {
    if estimate_width(text, size_pt, false) <= max_width {
        return text.to_string();
    }
    let mut out = String::new();
    for ch in text.chars() {
        let mut trial = out.clone();
        trial.push(ch);
        trial.push('…');
        if estimate_width(&trial, size_pt, false) > max_width {
            break;
        }
        out.push(ch);
    }
    out.push('…');
    out
}

fn health_color(row: &ReportRow) -> Rgb8 {
    if !row.label.trim().eq_ignore_ascii_case("health") {
        return INK;
    }
    let value = row.value.trim().to_ascii_lowercase();
    if value.starts_with("healthy") {
        GOOD
    } else if value.starts_with("warning") {
        WARN
    } else if value.starts_with("unhealthy") {
        BAD
    } else {
        INK
    }
}

/* -------------------------------- Fonts ---------------------------------- */

struct Fonts {
    regular: IndirectFontRef,
    bold: IndirectFontRef,
    mono: IndirectFontRef,
}

fn fonts_dir() -> PathBuf {
    let windir = std::env::var_os("WINDIR")
        .map(PathBuf::from)
        .unwrap_or_else(|| PathBuf::from(r"C:\Windows"));
    windir.join("Fonts")
}

fn find_font(names: &[&str]) -> Option<PathBuf> {
    let dir = fonts_dir();
    names
        .iter()
        .map(|name| dir.join(name))
        .find(|path| path.is_file())
}

fn load_font(doc: &PdfDocumentReference, path: &Path) -> Result<IndirectFontRef, AppError> {
    let mut file = File::open(path).map_err(|err| {
        AppError::new(
            "PDF_FONT",
            format!("Не вдалося відкрити шрифт {}: {err}", path.display()),
        )
    })?;
    doc.add_external_font_with_subsetting(&mut file, true)
        .map_err(|err| {
            AppError::new(
                "PDF_FONT",
                format!("Не вдалося вбудувати шрифт {}: {err}", path.display()),
            )
        })
}

fn load_fonts(doc: &PdfDocumentReference) -> Result<Fonts, AppError> {
    let regular_path = find_font(&[
        "segoeui.ttf",
        "arial.ttf",
        "calibri.ttf",
        "tahoma.ttf",
        "verdana.ttf",
    ])
    .ok_or_else(|| {
        AppError::new(
            "PDF_FONT",
            "Не знайдено системний шрифт Windows для створення PDF",
        )
    })?;
    let bold_path = find_font(&[
        "segoeuib.ttf",
        "arialbd.ttf",
        "calibrib.ttf",
        "tahomabd.ttf",
        "verdanab.ttf",
    ])
    .unwrap_or_else(|| regular_path.clone());
    let mono_path =
        find_font(&["consola.ttf", "cour.ttf", "lucon.ttf"]).unwrap_or_else(|| regular_path.clone());

    Ok(Fonts {
        regular: load_font(doc, &regular_path)?,
        bold: load_font(doc, &bold_path)?,
        mono: load_font(doc, &mono_path)?,
    })
}

/* ------------------------------- Renderer -------------------------------- */

struct Renderer<'a> {
    doc: &'a PdfDocumentReference,
    document: &'a ReportDocument,
    regular: IndirectFontRef,
    bold: IndirectFontRef,
    mono: IndirectFontRef,
    page: PdfPageIndex,
    layer: PdfLayerIndex,
    y: f32,
    page_number: usize,
    page_layers: Vec<(PdfPageIndex, PdfLayerIndex)>,
}

impl<'a> Renderer<'a> {
    fn layer(&self) -> PdfLayerReference {
        self.doc.get_page(self.page).get_layer(self.layer)
    }

    fn fill_rect(
        &self,
        layer: &PdfLayerReference,
        x: f32,
        top: f32,
        width: f32,
        height: f32,
        color: Rgb8,
    ) {
        layer.set_fill_color(rgb(color));
        layer.add_rect(Rect::new(
            Mm(x),
            Mm(PAGE_H - top - height),
            Mm(x + width),
            Mm(PAGE_H - top),
        ));
    }

    fn stroke_line(
        &self,
        layer: &PdfLayerReference,
        x1: f32,
        x2: f32,
        top: f32,
        thickness: f32,
        color: Rgb8,
    ) {
        layer.set_outline_color(rgb(color));
        layer.set_outline_thickness(thickness);
        layer.add_line(Line {
            points: vec![
                (Point::new(Mm(x1), Mm(PAGE_H - top)), false),
                (Point::new(Mm(x2), Mm(PAGE_H - top)), false),
            ],
            is_closed: false,
        });
    }

    fn text(
        &self,
        layer: &PdfLayerReference,
        value: &str,
        x: f32,
        top: f32,
        size: f32,
        font: &IndirectFontRef,
        color: Rgb8,
    ) {
        if value.is_empty() {
            return;
        }
        layer.set_fill_color(rgb(color));
        let baseline = PAGE_H - top - size * PT_TO_MM * 0.80;
        layer.use_text(value, size, Mm(x), Mm(baseline), font);
    }

    fn text_right(
        &self,
        layer: &PdfLayerReference,
        value: &str,
        right: f32,
        top: f32,
        size: f32,
        font: &IndirectFontRef,
        color: Rgb8,
    ) {
        let width = estimate_width(value, size, false);
        self.text(layer, value, right - width, top, size, font, color);
    }

    fn draw_first_page_header(&self, layer: &PdfLayerReference) {
        self.fill_rect(layer, 0.0, 0.0, PAGE_W, 36.0, NAVY);
        self.fill_rect(layer, 0.0, 36.0, 58.0, 1.2, ACCENT);
        self.fill_rect(layer, 58.0, 36.0, 94.0, 1.2, ACCENT2);
        self.fill_rect(layer, 152.0, 36.0, PAGE_W - 152.0, 1.2, ACCENT);

        // Logo tile
        self.fill_rect(layer, MARGIN_X, 12.6, 11.0, 11.0, ACCENT);
        self.text(layer, "PC", MARGIN_X + 2.95, 16.3, 11.0, &self.bold, WHITE);

        self.text(
            layer,
            "PC COMMAND CENTER",
            MARGIN_X + 15.6,
            12.6,
            8.2,
            &self.bold,
            (150, 172, 255),
        );
        self.text(
            layer,
            &fit_text(
                self.document.title.trim(),
                CONTENT_W - 15.6 - 58.0,
                21.0,
            ),
            MARGIN_X + 15.6,
            17.0,
            21.0,
            &self.bold,
            WHITE,
        );

        self.text_right(
            layer,
            &self.document.generated_at,
            PAGE_W - MARGIN_X,
            13.2,
            8.6,
            &self.regular,
            (196, 204, 228),
        );
        if !self.document.app_version.trim().is_empty() {
            self.text_right(
                layer,
                &format!("PC Command Center {}", self.document.app_version.trim()),
                PAGE_W - MARGIN_X,
                18.6,
                8.0,
                &self.regular,
                (146, 158, 190),
            );
        }

        if !self.document.subtitle.trim().is_empty() {
            self.text(
                layer,
                self.document.subtitle.trim(),
                MARGIN_X,
                42.4,
                9.4,
                &self.regular,
                MUTED,
            );
        }
        self.stroke_line(layer, MARGIN_X, PAGE_W - MARGIN_X, 49.2, 0.6, LINE);
    }

    fn draw_running_header(&self, layer: &PdfLayerReference) {
        self.fill_rect(layer, 0.0, 0.0, PAGE_W, 14.0, NAVY);
        self.fill_rect(layer, 0.0, 14.0, 66.0, 0.9, ACCENT);
        self.fill_rect(layer, 66.0, 14.0, 78.0, 0.9, ACCENT2);
        self.fill_rect(layer, 144.0, 14.0, PAGE_W - 144.0, 0.9, ACCENT);

        self.text(layer, "PC Command Center", MARGIN_X, 4.8, 9.0, &self.bold, WHITE);
        let offset = estimate_width("PC Command Center", 9.0, false) * 1.04 + 2.4;
        self.text(
            layer,
            "— System Report",
            MARGIN_X + offset,
            4.8,
            9.0,
            &self.regular,
            (176, 186, 214),
        );
        self.text_right(
            layer,
            &self.document.generated_at,
            PAGE_W - MARGIN_X,
            5.0,
            8.0,
            &self.regular,
            (176, 186, 214),
        );
    }

    fn begin_first_page(&mut self) {
        self.page_layers.push((self.page, self.layer));
        let layer = self.layer();
        self.draw_first_page_header(&layer);
        self.y = CONTENT_TOP_FIRST;
    }

    fn new_page(&mut self) {
        let (page, layer) = self.doc.add_page(
            Mm(PAGE_W),
            Mm(PAGE_H),
            format!("Page {}", self.page_number + 1),
        );
        self.page = page;
        self.layer = layer;
        self.page_number += 1;
        self.page_layers.push((page, layer));
        let layer_ref = self.layer();
        self.draw_running_header(&layer_ref);
        self.y = CONTENT_TOP_NEXT;
    }

    fn ensure_space(&mut self, height: f32) {
        if self.y + height > CONTENT_BOTTOM {
            self.new_page();
        }
    }

    fn row_height(&self, row: &ReportRow) -> f32 {
        let value_w = PAGE_W - MARGIN_X - (MARGIN_X + ROW_LABEL_W + ROW_GAP);
        let value_size = if row.mono { 8.1 } else { 8.8 };
        let label_lines = wrap_text(&row.label, ROW_LABEL_W, 7.6, false).len();
        let value_lines = wrap_text(&row.value, value_w, value_size, row.mono).len();
        let lines = label_lines.max(value_lines).max(1);
        ROW_PAD * 2.0 + lines as f32 * ROW_LINE_H
    }

    fn block_height(&self, block: &ReportBlock) -> f32 {
        let has_heading =
            !block.title.trim().is_empty() || !block.subtitle.trim().is_empty();
        let rows: f32 = block.rows.iter().map(|row| self.row_height(row)).sum();
        rows + if has_heading {
            BLOCK_HEADING_H + BLOCK_TRAILING_H
        } else {
            0.0
        }
    }

    fn draw_section_header(&mut self, title: &str) {
        let layer = self.layer();
        self.fill_rect(&layer, MARGIN_X, self.y + 0.45, 2.0, 4.0, ACCENT);
        self.text(
            &layer,
            &title.trim().to_uppercase(),
            MARGIN_X + 4.8,
            self.y + 0.05,
            10.4,
            &self.bold,
            INK,
        );
        self.y += 5.9;
        self.stroke_line(&layer, MARGIN_X, PAGE_W - MARGIN_X, self.y, 0.6, LINE);
        self.y += 3.0;
    }

    fn draw_block(&mut self, block: &ReportBlock) {
        let title = block.title.trim();
        let subtitle = block.subtitle.trim();
        let has_heading = !title.is_empty() || !subtitle.is_empty();

        // Keep a block together on one page whenever it fits on a fresh page;
        // very tall blocks may still split row by row.
        let full_height = self.block_height(block);
        let keep_height = if full_height <= FRESH_AVAIL {
            full_height
        } else {
            BLOCK_HEADING_H + ROW_PAD * 2.0 + ROW_LINE_H * 2.0
        };
        if self.y + keep_height > CONTENT_BOTTOM {
            self.new_page();
        }

        if has_heading {
            let layer = self.layer();
            let subtitle_width = if subtitle.is_empty() {
                0.0
            } else {
                estimate_width(subtitle, 8.0, false)
            };
            if !title.is_empty() {
                let max_title = (CONTENT_W - 1.0 - subtitle_width - 8.0).max(30.0);
                self.text(
                    &layer,
                    &fit_text(title, max_title, 9.6),
                    MARGIN_X + 0.5,
                    self.y + 0.3,
                    9.6,
                    &self.bold,
                    INK,
                );
            }
            if !subtitle.is_empty() {
                self.text_right(
                    &layer,
                    subtitle,
                    PAGE_W - MARGIN_X - 0.5,
                    self.y + 0.8,
                    8.0,
                    &self.regular,
                    MUTED,
                );
            }
            self.y += BLOCK_HEADING_H;
        }
        for (index, row) in block.rows.iter().enumerate() {
            self.draw_row(row, index % 2 == 1);
        }
        if has_heading {
            self.y += BLOCK_TRAILING_H;
        }
    }

    fn draw_row(&mut self, row: &ReportRow, zebra: bool) {
        let value_x = MARGIN_X + ROW_LABEL_W + ROW_GAP;
        let value_w = PAGE_W - MARGIN_X - value_x;
        let value_size = if row.mono { 8.1 } else { 8.8 };

        let mut labels = wrap_text(&row.label, ROW_LABEL_W, 7.6, false);
        let mut values = wrap_text(&row.value, value_w, value_size, row.mono);
        let total = labels.len().max(values.len()).max(1);
        while labels.len() < total {
            labels.push(String::new());
        }
        while values.len() < total {
            values.push(String::new());
        }
        let value_color = health_color(row);

        let mut index = 0usize;
        while index < total {
            let remaining = total - index;
            let available = CONTENT_BOTTOM - self.y;
            let fit = if available > ROW_PAD * 2.0 + ROW_LINE_H {
                (((available - ROW_PAD * 2.0) / ROW_LINE_H).floor() as usize).max(1)
            } else {
                0
            };
            if fit == 0 {
                self.new_page();
                continue;
            }
            let take = remaining.min(fit);
            let chunk_h = ROW_PAD * 2.0 + take as f32 * ROW_LINE_H;
            let layer = self.layer();
            if zebra {
                self.fill_rect(&layer, MARGIN_X - 2.5, self.y, CONTENT_W + 5.0, chunk_h, ZEBRA);
            }
            for line in 0..take {
                let top = self.y + ROW_PAD + line as f32 * ROW_LINE_H;
                let label = &labels[index + line];
                if !label.is_empty() {
                    self.text(&layer, label, MARGIN_X + 0.5, top, 7.6, &self.bold, MUTED);
                }
                let value = &values[index + line];
                if !value.is_empty() {
                    let font = if row.mono { &self.mono } else { &self.regular };
                    self.text(&layer, value, value_x, top, value_size, font, value_color);
                }
            }
            self.y += chunk_h;
            index += take;
            if index < total {
                self.new_page();
            }
        }
    }

    fn draw_footers(&self) {
        let total = self.page_layers.len();
        let footer = if self.document.footer.trim().is_empty() {
            "PC Command Center · System Report"
        } else {
            self.document.footer.trim()
        };
        for (index, (page, layer_index)) in self.page_layers.iter().enumerate() {
            let layer = self.doc.get_page(*page).get_layer(*layer_index);
            self.stroke_line(&layer, MARGIN_X, PAGE_W - MARGIN_X, 281.5, 0.6, LINE);
            self.text(&layer, footer, MARGIN_X, 283.6, 7.4, &self.regular, FAINT);
            self.text_right(
                &layer,
                &format!("Page {} of {}", index + 1, total),
                PAGE_W - MARGIN_X,
                283.6,
                7.4,
                &self.regular,
                FAINT,
            );
        }
    }
}

/// Renders the report document to PDF bytes (A4, pages added as needed).
pub fn render_report_pdf(document: &ReportDocument) -> Result<Vec<u8>, AppError> {
    let title = if document.title.trim().is_empty() {
        "PC Command Center — System Report"
    } else {
        document.title.trim()
    };
    let (doc, page, layer) = PdfDocument::new(title, Mm(PAGE_W), Mm(PAGE_H), "Report");
    let fonts = load_fonts(&doc)?;
    let mut renderer = Renderer {
        doc: &doc,
        document,
        regular: fonts.regular,
        bold: fonts.bold,
        mono: fonts.mono,
        page,
        layer,
        y: CONTENT_TOP_FIRST,
        page_number: 1,
        page_layers: Vec::new(),
    };

    renderer.begin_first_page();
    for (index, section) in document.sections.iter().enumerate() {
        if index > 0 {
            renderer.y += 2.7;
        }
        // Keep the section title together with its first block (or with a few
        // rows when the first block is taller than a page).
        let first_height = section
            .blocks
            .first()
            .map(|block| renderer.block_height(block))
            .unwrap_or(0.0);
        let keep = if first_height <= FRESH_AVAIL {
            first_height
        } else {
            BLOCK_HEADING_H + ROW_PAD * 2.0 + ROW_LINE_H * 2.0
        };
        renderer.ensure_space(SECTION_HEADER_H + keep + 0.5);
        renderer.draw_section_header(&section.title);
        for block in &section.blocks {
            renderer.draw_block(block);
        }
    }
    renderer.draw_footers();
    drop(renderer);

    doc.save_to_bytes().map_err(|err| {
        AppError::new(
            "PDF_FAILED",
            format!("Не вдалося сформувати PDF: {err}"),
        )
    })
}

/* ------------------------------- Command --------------------------------- */

fn default_report_name() -> String {
    format!(
        "PC-Command-Center-Report-{}.pdf",
        chrono::Local::now().format("%Y-%m-%d")
    )
}

/// Opens a native "Save as" dialog and writes the report as a PDF file.
/// Returns the saved path, or `None` when the user cancels the dialog.
#[tauri::command]
pub async fn export_report_pdf(
    document: ReportDocument,
    dialog_title: Option<String>,
    default_file_name: Option<String>,
) -> Result<Option<String>, AppError> {
    let suggested = default_file_name
        .map(|name| sanitize_file_name(&name))
        .filter(|name| !name.is_empty())
        .unwrap_or_else(default_report_name);
    let title = dialog_title
        .filter(|value| !value.trim().is_empty())
        .unwrap_or_else(|| "Save system report as PDF".to_string());

    let picked = rfd::AsyncFileDialog::new()
        .set_title(title)
        .add_filter("PDF", &["pdf"])
        .set_file_name(&suggested)
        .save_file()
        .await;
    let Some(handle) = picked else {
        return Ok(None);
    };

    let mut path = handle.path().to_path_buf();
    let has_pdf_extension = path
        .extension()
        .map(|ext| ext.eq_ignore_ascii_case("pdf"))
        .unwrap_or(false);
    if !has_pdf_extension {
        path.set_extension("pdf");
    }

    let bytes = tokio::task::spawn_blocking(move || render_report_pdf(&document))
        .await
        .map_err(|err| AppError::new("PDF_FAILED", format!("Помилка формування PDF: {err}")))??;

    let target = path.clone();
    tokio::task::spawn_blocking(move || std::fs::write(&target, bytes))
        .await
        .map_err(|err| AppError::new("PDF_FAILED", format!("Не вдалося записати PDF: {err}")))?
        .map_err(|err| {
            AppError::new(
                "PDF_FAILED",
                format!("Не вдалося записати PDF у {}: {err}", path.display()),
            )
        })?;

    Ok(Some(path.to_string_lossy().to_string()))
}

fn sanitize_file_name(name: &str) -> String {
    let trimmed = name.trim();
    let cleaned: String = trimmed
        .chars()
        .map(|ch| match ch {
            '<' | '>' | ':' | '"' | '/' | '\\' | '|' | '?' | '*' => '-',
            ch if ch.is_control() => ' ',
            ch => ch,
        })
        .collect();
    let cleaned = cleaned.trim().trim_matches('.').to_string();
    if cleaned.is_empty() {
        default_report_name()
    } else if cleaned.to_ascii_lowercase().ends_with(".pdf") {
        cleaned
    } else {
        format!("{cleaned}.pdf")
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    fn sample_document(sections: usize) -> ReportDocument {
        let mut blocks = Vec::new();
        for index in 0..14 {
            blocks.push(ReportBlock {
                title: format!("Block {index}"),
                subtitle: "NVMe · SSD".to_string(),
                rows: vec![
                    ReportRow {
                        label: "Model".to_string(),
                        value: "KINGSTON SNV3S1000G".to_string(),
                        mono: true,
                    },
                    ReportRow {
                        label: "Health".to_string(),
                        value: "Healthy (OK)".to_string(),
                        mono: false,
                    },
                    ReportRow {
                        label: "Description".to_string(),
                        value: "Довгий опис українською мовою для перевірки перенесення рядків і коректного відображення кирилиці у PDF-документі.".to_string(),
                        mono: false,
                    },
                ],
            });
        }
        ReportDocument {
            title: "System Report".to_string(),
            subtitle: "Windows 11 Pro 26H2 · DESKTOP-5RFCKQ9 · x64".to_string(),
            generated_at: "26 Dec 2026 · 18:55".to_string(),
            app_version: "1.0.0".to_string(),
            sections: (0..sections.max(1))
                .map(|index| ReportSection {
                    title: format!("Section {index}"),
                    blocks: if index == 0 { blocks.clone() } else { vec![ReportBlock { title: "Motherboard".to_string(), subtitle: String::new(), rows: vec![ReportRow { label: "Manufacturer".to_string(), value: "Gigabyte Technology Co., Ltd.".to_string(), mono: false }] }] },
                })
                .collect(),
            footer: String::new(),
        }
    }

    #[test]
    fn text_wrapping_splits_words_and_long_tokens() {
        let lines = wrap_text("one two three four five six seven eight", 30.0, 9.0, false);
        assert!(lines.len() > 1);
        for line in &lines {
            assert!(estimate_width(line, 9.0, false) <= 30.5, "line too wide: {line}");
        }
        let joined = lines.join(" ");
        assert_eq!(joined, "one two three four five six seven eight");

        let long = wrap_text("A_very_long_unbreakable_token_that_exceeds_the_column_width", 25.0, 9.0, false);
        assert!(long.len() > 1);
        assert_eq!(long.concat(), "A_very_long_unbreakable_token_that_exceeds_the_column_width");
        for line in &long {
            assert!(estimate_width(line, 9.0, false) <= 26.0);
        }
    }

    #[test]
    fn empty_and_multiline_text_wrap_preserves_lines() {
        assert_eq!(wrap_text("", 50.0, 9.0, false), vec![String::new()]);
        let lines = wrap_text("first line\nsecond line", 80.0, 9.0, false);
        assert_eq!(lines, vec!["first line".to_string(), "second line".to_string()]);
    }

    #[test]
    fn file_names_are_sanitized_with_pdf_extension() {
        assert_eq!(sanitize_file_name("report"), "report.pdf");
        assert_eq!(sanitize_file_name("  My:Report?.PDF "), "My-Report-.PDF");
        assert_eq!(sanitize_file_name(""), default_report_name());
    }

    #[test]
    fn report_is_rendered_as_a_valid_multi_page_pdf() {
        if find_font(&["segoeui.ttf", "arial.ttf"]).is_none() {
            return;
        }
        let document = sample_document(1);
        let bytes = render_report_pdf(&document).expect("PDF should render");
        assert!(bytes.starts_with(b"%PDF-"), "missing PDF header");
        assert!(bytes.len() > 5_000, "PDF is unexpectedly small: {}", bytes.len());

        let parsed = lopdf::Document::load_mem(&bytes).expect("PDF should parse");
        let pages = parsed.get_pages().len();
        assert!(pages >= 2, "expected the sample report to span pages, got {pages}");

        // Font subsetting keeps the embedded report compact.
        assert!(bytes.len() < 1_500_000, "PDF unexpectedly large: {}", bytes.len());
    }

    #[test]
    fn empty_report_still_produces_one_page() {
        if find_font(&["segoeui.ttf", "arial.ttf"]).is_none() {
            return;
        }
        let document = ReportDocument {
            title: "System Report".to_string(),
            ..ReportDocument::default()
        };
        let bytes = render_report_pdf(&document).expect("PDF should render");
        let parsed = lopdf::Document::load_mem(&bytes).expect("PDF should parse");
        assert_eq!(parsed.get_pages().len(), 1);
    }
}
