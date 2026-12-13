"""
Pure-Python Vector PDF (%PDF-1.4), Excel SpreadsheetML (.xls), and CSV export generators.
Generates corporate Salary Slip PDF matching the structured side-by-side Earnings/Deductions layout.
"""
import base64
import csv
import io
import json
import struct
import zlib
from datetime import datetime
from html import escape
from typing import Any, Dict, List, Optional, Tuple


def _pdf_escape(text: str) -> str:
    safe = "".join(ch if 32 <= ord(ch) <= 126 else " " for ch in str(text or ""))
    return safe.replace("\\", "\\\\").replace("(", "\\(").replace(")", "\\)")


def _fmt_money_2(val: Any) -> str:
    try:
        return f"{float(val or 0):,.2f}"
    except Exception:
        return "0.00"


def _fmt_date_dmy(val: Any) -> str:
    s = str(val or "").strip()
    if not s:
        return "—"
    try:
        dt = datetime.strptime(s[:10], "%Y-%m-%d")
        return dt.strftime("%d %b %Y")
    except Exception:
        return s


def _hex_to_rgb(hex_color: str, fallback: Tuple[float, float, float] = (0.06, 0.09, 0.16)) -> Tuple[float, float, float]:
    h = (hex_color or "").strip().lstrip("#")
    if len(h) == 6:
        try:
            return (int(h[0:2], 16) / 255.0, int(h[2:4], 16) / 255.0, int(h[4:6], 16) / 255.0)
        except Exception:
            pass
    return fallback


def _to_rupees_prefix_words(raw_words: str) -> str:
    w = (raw_words or "").strip()
    if not w:
        return "Rupees Zero Only"
    if w.endswith("Rupees Only"):
        core = w[: -len("Rupees Only")].strip()
        return f"Rupees {core} Only"
    return w


def _rounded_rect_path(x: float, y: float, w: float, h: float, r: float) -> str:
    """Emit cubic-Bezier approximated rounded rectangle PDF path (bottom-left x,y)."""
    k = 0.5522847498 * r
    x2, y2 = x + w, y + h
    return (
        f"{x + r:.2f} {y:.2f} m "
        f"{x2 - r:.2f} {y:.2f} l "
        f"{x2 - r + k:.2f} {y:.2f} {x2:.2f} {y + r - k:.2f} {x2:.2f} {y + r:.2f} c "
        f"{x2:.2f} {y2 - r:.2f} l "
        f"{x2:.2f} {y2 - r + k:.2f} {x2 - r + k:.2f} {y2:.2f} {x2 - r:.2f} {y2:.2f} c "
        f"{x + r:.2f} {y2:.2f} l "
        f"{x + r - k:.2f} {y2:.2f} {x:.2f} {y2 - r + k:.2f} {x:.2f} {y2 - r:.2f} c "
        f"{x:.2f} {y + r:.2f} l "
        f"{x:.2f} {y + r - k:.2f} {x + r - k:.2f} {y:.2f} {x + r:.2f} {y:.2f} c h"
    )


def _top_rounded_rect_path(x: float, y: float, w: float, h: float, r: float) -> str:
    k = 0.5522847498 * r
    x2, y2 = x + w, y + h
    return (
        f"{x:.2f} {y:.2f} m "
        f"{x2:.2f} {y:.2f} l "
        f"{x2:.2f} {y2 - r:.2f} l "
        f"{x2:.2f} {y2 - r + k:.2f} {x2 - r + k:.2f} {y2:.2f} {x2 - r:.2f} {y2:.2f} c "
        f"{x + r:.2f} {y2:.2f} l "
        f"{x + r - k:.2f} {y2:.2f} {x:.2f} {y2 - r + k:.2f} {x:.2f} {y2 - r:.2f} c "
        f"{x:.2f} {y:.2f} l h"
    )


def _bottom_rounded_rect_path(x: float, y: float, w: float, h: float, r: float) -> str:
    k = 0.5522847498 * r
    x2, y2 = x + w, y + h
    return (
        f"{x + r:.2f} {y:.2f} m "
        f"{x2 - r:.2f} {y:.2f} l "
        f"{x2 - r + k:.2f} {y:.2f} {x2:.2f} {y + r - k:.2f} {x2:.2f} {y + r:.2f} c "
        f"{x2:.2f} {y2:.2f} l "
        f"{x:.2f} {y2:.2f} l "
        f"{x:.2f} {y + r:.2f} l "
        f"{x:.2f} {y + r - k:.2f} {x + r - k:.2f} {y:.2f} {x + r:.2f} {y:.2f} c h"
    )


def _draw_rupee_glyph(ops: List[str], x: float, y: float, size: float, rgb: Tuple[float, float, float]) -> None:
    """Draw a vector Indian Rupee (₹) glyph cleanly independent of Helvetica Type1 encoding."""
    s = size
    lw = max(0.85, s * 0.115)
    ops.append(f"q {rgb[0]:.3f} {rgb[1]:.3f} {rgb[2]:.3f} RG {lw:.2f} w 1 J 1 j")
    # Top bar & middle bar
    ops.append(f"{x:.2f} {y + s:.2f} m {x + s * 0.68:.2f} {y + s:.2f} l S")
    ops.append(f"{x:.2f} {y + s * 0.72:.2f} m {x + s * 0.68:.2f} {y + s * 0.72:.2f} l S")
    # Curved bowl from top bar down to middle stem + diagonal stroke
    ops.append(
        f"{x + s * 0.25:.2f} {y + s:.2f} m "
        f"{x + s * 0.60:.2f} {y + s:.2f} {x + s * 0.60:.2f} {y + s * 0.44:.2f} {x + s * 0.14:.2f} {y + s * 0.44:.2f} c "
        f"{x + s * 0.56:.2f} {y:.2f} l S"
    )
    ops.append("Q")


def _draw_text(
    ops: List[str],
    x: float,
    y: float,
    text: str,
    *,
    font: str = "/F1",
    size: float = 10.0,
    rgb: Tuple[float, float, float] = (0.06, 0.09, 0.16),
    align: str = "left",
    underline: bool = False,
) -> None:
    esc = _pdf_escape(text)
    approx_w = len(str(text or "")) * size * (0.50 if font == "/F1" else 0.53)
    tx = x
    if align == "right":
        tx = x - approx_w
    elif align == "center":
        tx = x - (approx_w / 2.0)
    ops.append(f"BT {font} {size:.1f} Tf {rgb[0]:.3f} {rgb[1]:.3f} {rgb[2]:.3f} rg {tx:.2f} {y:.2f} Td ({esc}) Tj ET")
    if underline and text:
        ops.append(f"q {rgb[0]:.3f} {rgb[1]:.3f} {rgb[2]:.3f} RG 0.6 w {tx:.2f} {y - 2.0:.2f} m {tx + approx_w:.2f} {y - 2.0:.2f} l S Q")


def _paeth_predictor(a: int, b: int, c: int) -> int:
    p = a + b - c
    pa = abs(p - a)
    pb = abs(p - b)
    pc = abs(p - c)
    if pa <= pb and pa <= pc:
        return a
    if pb <= pc:
        return b
    return c


def _trim_rgb_whitespace(
    rgb: bytes,
    width: int,
    height: int,
    pad: int = 4,
    threshold: int = 245,
) -> Tuple[bytes, int, int]:
    """Crop excess near-white outer padding from an RGB buffer without touching interior pixels."""
    if width <= 2 or height <= 2 or len(rgb) < width * height * 3:
        return rgb, width, height
    row_bytes = width * 3
    miny = -1
    for y in range(height):
        row = rgb[y * row_bytes : (y + 1) * row_bytes]
        if min(row) < threshold:
            miny = y
            break
    if miny == -1:
        return rgb, width, height
    maxy = miny
    for y in range(height - 1, miny - 1, -1):
        row = rgb[y * row_bytes : (y + 1) * row_bytes]
        if min(row) < threshold:
            maxy = y
            break
    minx = width
    maxx = -1
    for y in range(miny, maxy + 1):
        base = y * row_bytes
        for x in range(minx):
            p = base + x * 3
            if rgb[p] < threshold or rgb[p + 1] < threshold or rgb[p + 2] < threshold:
                minx = x
                break
        for x in range(width - 1, maxx, -1):
            p = base + x * 3
            if rgb[p] < threshold or rgb[p + 1] < threshold or rgb[p + 2] < threshold:
                maxx = x
                break
    if maxx < minx:
        return rgb, width, height
    x0 = max(0, minx - pad)
    y0 = max(0, miny - pad)
    x1 = min(width, maxx + 1 + pad)
    y1 = min(height, maxy + 1 + pad)
    if x0 == 0 and y0 == 0 and x1 == width and y1 == height:
        return rgb, width, height
    out = bytearray()
    for y in range(y0, y1):
        base = y * row_bytes
        out.extend(rgb[base + x0 * 3 : base + x1 * 3])
    return bytes(out), (x1 - x0), (y1 - y0)


def _parse_png_to_pdf_image(raw_bytes: bytes, trim_whitespace: bool = True) -> Optional[Dict[str, Any]]:
    """Decode non-interlaced 8-bit PNG into an RGB FlateDecode PDF Image XObject composited over white."""
    if not raw_bytes.startswith(b"\x89PNG\r\n\x1a\n"):
        return None
    pos = 8
    ihdr: Optional[Tuple[int, int, int, int, int, int, int]] = None
    plte = b""
    trns = b""
    idat_chunks: List[bytes] = []
    while pos + 8 <= len(raw_bytes):
        length, ctype = struct.unpack(">I4s", raw_bytes[pos : pos + 8])
        pos += 8
        cdata = raw_bytes[pos : pos + length]
        pos += length + 4  # skip chunk data + CRC
        if ctype == b"IHDR" and len(cdata) >= 13:
            ihdr = struct.unpack(">IIBBBBB", cdata[:13])
        elif ctype == b"PLTE":
            plte = cdata
        elif ctype == b"tRNS":
            trns = cdata
        elif ctype == b"IDAT":
            idat_chunks.append(cdata)
        elif ctype == b"IEND":
            break
    if not ihdr or not idat_chunks:
        return None
    width, height, bit_depth, color_type, _cm, _fm, interlace = ihdr
    if bit_depth != 8 or interlace != 0 or width <= 0 or height <= 0 or width > 3000 or height > 3000:
        return None
    bpp_map = {0: 1, 2: 3, 3: 1, 4: 2, 6: 4}
    bpp = bpp_map.get(color_type)
    if not bpp:
        return None
    raw_scan = zlib.decompress(b"".join(idat_chunks))
    stride = width * bpp
    if len(raw_scan) < height * (1 + stride):
        return None

    rgb_out = bytearray()
    prev = bytearray(stride)
    idx_in = 0
    for _y in range(height):
        ftype = raw_scan[idx_in]
        idx_in += 1
        scan = raw_scan[idx_in : idx_in + stride]
        idx_in += stride
        recon = bytearray(stride)
        if ftype == 0:
            recon[:] = scan
        elif ftype == 1:
            for i in range(stride):
                left = recon[i - bpp] if i >= bpp else 0
                recon[i] = (scan[i] + left) & 0xFF
        elif ftype == 2:
            for i in range(stride):
                recon[i] = (scan[i] + prev[i]) & 0xFF
        elif ftype == 3:
            for i in range(stride):
                left = recon[i - bpp] if i >= bpp else 0
                recon[i] = (scan[i] + ((left + prev[i]) >> 1)) & 0xFF
        elif ftype == 4:
            for i in range(stride):
                left = recon[i - bpp] if i >= bpp else 0
                up = prev[i]
                up_left = prev[i - bpp] if i >= bpp else 0
                recon[i] = (scan[i] + _paeth_predictor(left, up, up_left)) & 0xFF
        else:
            return None

        if color_type == 2:
            rgb_out.extend(recon)
        elif color_type == 0:
            for px in range(0, stride):
                g = recon[px]
                rgb_out.extend((g, g, g))
        elif color_type == 3:
            for px in range(0, stride):
                pi = recon[px]
                r, g, b = plte[pi * 3 : pi * 3 + 3] if pi * 3 + 3 <= len(plte) else (255, 255, 255)
                a = trns[pi] if pi < len(trns) else 255
                if a == 255:
                    rgb_out.extend((r, g, b))
                else:
                    inv = 255 - a
                    rgb_out.extend((
                        (r * a + 255 * inv + 127) // 255,
                        (g * a + 255 * inv + 127) // 255,
                        (b * a + 255 * inv + 127) // 255,
                    ))
        elif color_type == 4:
            for px in range(0, stride, 2):
                g, a = recon[px], recon[px + 1]
                v = g if a == 255 else (g * a + 255 * (255 - a) + 127) // 255
                rgb_out.extend((v, v, v))
        elif color_type == 6:
            for px in range(0, stride, 4):
                r, g, b, a = recon[px], recon[px + 1], recon[px + 2], recon[px + 3]
                if a == 255:
                    rgb_out.extend((r, g, b))
                else:
                    inv = 255 - a
                    rgb_out.extend((
                        (r * a + 255 * inv + 127) // 255,
                        (g * a + 255 * inv + 127) // 255,
                        (b * a + 255 * inv + 127) // 255,
                    ))
        prev = recon

    final_rgb = bytes(rgb_out)
    final_w, final_h = width, height
    if trim_whitespace:
        final_rgb, final_w, final_h = _trim_rgb_whitespace(final_rgb, width, height)

    return {
        "width": final_w,
        "height": final_h,
        "color_space": "/DeviceRGB",
        "filter": "/FlateDecode",
        "data": zlib.compress(final_rgb),
    }


def _parse_jpeg_to_pdf_image(raw_bytes: bytes) -> Optional[Dict[str, Any]]:
    """Inspect JPEG SOF marker to build a /DCTDecode PDF Image XObject."""
    if not raw_bytes.startswith(b"\xff\xd8"):
        return None
    pos = 2
    n = len(raw_bytes)
    while pos + 4 <= n:
        if raw_bytes[pos] != 0xFF:
            pos += 1
            continue
        while pos < n and raw_bytes[pos] == 0xFF:
            pos += 1
        if pos >= n:
            break
        marker = raw_bytes[pos]
        pos += 1
        if marker in (0xD8, 0xD9, 0x01) or (0xD0 <= marker <= 0xD7):
            continue
        if pos + 2 > n:
            break
        seg_len = struct.unpack(">H", raw_bytes[pos : pos + 2])[0]
        if 0xC0 <= marker <= 0xCF and marker not in (0xC4, 0xC8, 0xCC):
            if pos + 8 <= n:
                _prec, height, width, comps = struct.unpack(">BHHB", raw_bytes[pos + 2 : pos + 8])
                if width > 0 and height > 0:
                    cs = "/DeviceGray" if comps == 1 else ("/DeviceCMYK" if comps == 4 else "/DeviceRGB")
                    return {
                        "width": width,
                        "height": height,
                        "color_space": cs,
                        "filter": "/DCTDecode",
                        "data": raw_bytes,
                    }
            break
        pos += seg_len
    return None


def _parse_data_url_to_pdf_image(data_url: str, trim_whitespace: bool = True) -> Optional[Dict[str, Any]]:
    """Parse data:image/(png|jpeg|jpg);base64,... string into a PDF Image XObject dict."""
    s = (data_url or "").strip()
    if not s.startswith("data:image/") or ";base64," not in s:
        return None
    try:
        header, b64 = s.split(",", 1)
        raw_bytes = base64.b64decode(b64)
        hl = header.lower()
        if "jpeg" in hl or "jpg" in hl:
            return _parse_jpeg_to_pdf_image(raw_bytes)
        if "png" in hl:
            return _parse_png_to_pdf_image(raw_bytes, trim_whitespace=trim_whitespace)
    except Exception:
        return None
    return None


def _fit_box(w: float, h: float, max_w: float, max_h: float) -> Tuple[float, float]:
    scale = min(max_w / max(1.0, float(w)), max_h / max(1.0, float(h)))
    return (float(w) * scale, float(h) * scale)


def _assemble_pdf_pages(
    page_streams: List[str],
    page_w: float,
    page_h: float,
    images: Optional[Dict[str, Dict[str, Any]]] = None,
) -> bytes:
    """Assemble multi-page %PDF-1.4 document with F1..F4 fonts and optional Image XObjects."""
    objects: List[bytes] = [
        b"1 0 obj\n<< /Type /Catalog /Pages 2 0 R >>\nendobj\n",
        b"",  # 2: Pages placeholder
        b"3 0 obj\n<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica >>\nendobj\n",
        b"4 0 obj\n<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica-Bold >>\nendobj\n",
        b"5 0 obj\n<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica-Oblique >>\nendobj\n",
        b"6 0 obj\n<< /Type /Font /Subtype /Type1 /BaseFont /Courier >>\nendobj\n",
    ]
    next_id = 7
    xobj_entries: List[str] = []
    for img_name, img_info in sorted((images or {}).items()):
        img_id = next_id
        next_id += 1
        img_data = img_info["data"]
        img_hdr = (
            f"{img_id} 0 obj\n"
            f"<< /Type /XObject /Subtype /Image /Width {int(img_info['width'])} /Height {int(img_info['height'])} "
            f"/ColorSpace {img_info['color_space']} /BitsPerComponent 8 "
            f"/Filter {img_info['filter']} /Length {len(img_data)} >>\nstream\n"
        ).encode("ascii")
        objects.append(img_hdr + img_data + b"\nendstream\nendobj\n")
        xobj_entries.append(f"/{img_name} {img_id} 0 R")

    xobj_clause = f" /XObject << {' '.join(xobj_entries)} >>" if xobj_entries else ""
    page_ids: List[int] = []
    for stream in page_streams:
        sbytes = stream.encode("latin-1", errors="replace")
        cid = next_id
        pid = next_id + 1
        next_id += 2
        page_ids.append(pid)
        objects.append(
            f"{cid} 0 obj\n<< /Length {len(sbytes)} >>\nstream\n".encode("ascii")
            + sbytes
            + b"\nendstream\nendobj\n"
        )
        objects.append(
            f"{pid} 0 obj\n<< /Type /Page /Parent 2 0 R /MediaBox [0 0 {int(page_w)} {int(page_h)}] "
            f"/Resources << /Font << /F1 3 0 R /F2 4 0 R /F3 5 0 R /F4 6 0 R >>{xobj_clause} >> /Contents {cid} 0 R >>\nendobj\n".encode("ascii")
        )
    kids = " ".join(f"{pid} 0 R" for pid in page_ids)
    objects[1] = f"2 0 obj\n<< /Type /Pages /Kids [{kids}] /Count {len(page_ids)} >>\nendobj\n".encode("ascii")

    out = bytearray(b"%PDF-1.4\n")
    offsets = [0]
    for obj in objects:
        offsets.append(len(out))
        out.extend(obj)
    xref_pos = len(out)
    out.extend(f"xref\n0 {len(objects) + 1}\n".encode("ascii"))
    out.extend(b"0000000000 65535 f \n")
    for off in offsets[1:]:
        out.extend(f"{off:010d} 00000 n \n".encode("ascii"))
    out.extend(f"trailer\n<< /Size {len(objects) + 1} /Root 1 0 R >>\nstartxref\n{xref_pos}\n%%EOF\n".encode("ascii"))
    return bytes(out)


def build_simple_pdf(lines: List[str], title: str = "Aixobee Document") -> bytes:
    """Build a valid multi-line A4 portrait PDF-1.4 binary document for tabular reports."""
    pages_lines: List[List[str]] = []
    chunk_size = 52
    for i in range(0, max(1, len(lines)), chunk_size):
        pages_lines.append(lines[i : i + chunk_size])
    streams: List[str] = []
    for p_lines in pages_lines:
        ops = ["BT", "/F4 11 Tf", "40 800 Td", f"({_pdf_escape(title)}) Tj", "/F1 9.5 Tf", "0 -22 Td"]
        for idx, line in enumerate(p_lines):
            if idx > 0:
                ops.append("0 -14 Td")
            ops.append(f"({_pdf_escape(line)}) Tj")
        ops.append("ET")
        streams.append("\n".join(ops))
    return _assemble_pdf_pages(streams, 595, 842)


def _wrap_text_lines(text: str, max_chars: int = 44, max_lines: int = 2) -> List[str]:
    words = str(text or "").strip().split()
    if not words:
        return []
    lines: List[str] = []
    cur = ""
    for w in words:
        cand = f"{cur} {w}".strip() if cur else w
        if len(cand) <= max_chars or not cur:
            cur = cand
        else:
            lines.append(cur)
            cur = w
            if len(lines) >= max_lines - 1:
                break
    if cur and len(lines) < max_lines:
        lines.append(cur[:max_chars])
    elif lines:
        lines[-1] = lines[-1][:max_chars]
    return lines


def generate_payslip_pdf(
    payslip: Any,
    lines: List[Any],
    company: Any,
    period: Any = None,
    settings: Optional[Dict[str, Any]] = None,
    branding_override: Optional[Dict[str, Any]] = None,
) -> bytes:
    """
    Render the corporate vector Salary Slip PDF with a 3-section header
    (LEFT: Company Logo, CENTER: Company Name & Address, RIGHT: SALARY SLIP + Month + Contact Details),
    employee info panel, side-by-side Earnings & Deductions tables, Net Payable banner,
    Notes bullets, and Authorized Signatory footer.
    """
    cfg = settings or {}
    det: Dict[str, Any] = {}
    try:
        det = json.loads(getattr(company, "statutory_config_json", "{}") or "{}").get("company_details", {})
    except Exception:
        det = {}

    if branding_override:
        comp_name = (branding_override.get("company_name") or "").strip() or (
            getattr(company, "name", "Nexus Tech India Pvt Ltd") if company else "Nexus Tech India Pvt Ltd"
        )
        company_address = (branding_override.get("address") or "").strip() or "India"
        hr_email = (branding_override.get("hr_email") or "").strip() or "hr@nexushrms.com"
        website = (branding_override.get("website") or "").strip() or "www.nexushrms.com"
        payment_mode = (branding_override.get("payment_mode") or "").strip() or "Bank Transfer"
        signatory_title = (branding_override.get("signatory_title") or "").strip() or "Authorized Signatory"
        signatory_subtitle = (branding_override.get("signatory_subtitle") or "").strip() or "HR Department"
        notes = branding_override.get("notes") or [
            "This is a computer-generated salary slip and does not require a signature.",
            "All amounts are in Indian Rupees (INR).",
            f"For any queries, please contact the HR department at {hr_email}.",
        ]
        show_zero = bool(branding_override.get("show_zero_lines_on_pdf", True))
        logo_url = (branding_override.get("company_logo_data_url") or "").strip()
        sig_url = (branding_override.get("signature_data_url") or "").strip()
    else:
        comp_name = (cfg.get("company_display_name") or "").strip() or (
            getattr(company, "name", "Nexus Tech India Pvt Ltd") if company else "Nexus Tech India Pvt Ltd"
        )
        addr_parts = [det.get("street", ""), det.get("city", ""), det.get("state", ""), det.get("zip", "")]
        addr_auto = ", ".join([p for p in addr_parts if p]) or getattr(company, "country_name", "India")
        company_address = (cfg.get("company_address") or "").strip() or addr_auto
        hr_email = (cfg.get("hr_email") or "").strip() or det.get("email", "") or "hr@nexushrms.com"
        website = (cfg.get("company_website") or "").strip() or det.get("website", "") or "www.nexushrms.com"
        payment_mode = (cfg.get("default_payment_mode") or "").strip() or "Bank Transfer"
        signatory_title = (cfg.get("signatory_title") or "").strip() or "Authorized Signatory"
        signatory_subtitle = (cfg.get("signatory_subtitle") or "").strip() or "HR Department"
        notes = cfg.get("slip_notes") or [
            "This is a computer-generated salary slip and does not require a signature.",
            "All amounts are in Indian Rupees (INR).",
            f"For any queries, please contact the HR department at {hr_email}.",
        ]
        show_zero = bool(cfg.get("show_zero_lines_on_pdf", True))
        logo_url = (cfg.get("company_logo_data_url") or "").strip() or det.get("logo_data_url", "")
        sig_url = (cfg.get("signature_data_url") or "").strip() or det.get("signature_data_url", "")

    period_name = getattr(period, "name", "") if period else ""
    if not period_name:
        period_name = getattr(payslip, "period_code", "December 2026")
    date_start = _fmt_date_dmy(getattr(period, "date_start", "2026-12-01") if period else "2026-12-01")
    date_end = _fmt_date_dmy(getattr(period, "date_end", "2026-12-31") if period else "2026-12-31")
    pay_date = _fmt_date_dmy(getattr(period, "deadline_date", "") if period else "")
    if pay_date == "—":
        pay_date = date_end

    # Filter payslip lines according to Display Policy & Appears on Payslip
    def _visible(ln: Any) -> bool:
        if hasattr(ln, "appears_on_payslip") and not getattr(ln, "appears_on_payslip", True):
            return False
        dp = getattr(ln, "display_policy", "always") or "always"
        if dp == "never":
            return False
        amt = float(getattr(ln, "prorated_amount", 0) or 0)
        if dp == "non_zero" and amt == 0.0 and not show_zero:
            return False
        return True

    earnings = [l for l in lines if l.category == "earning" and _visible(l)]
    deductions = [l for l in lines if l.category == "employee_deduction" and _visible(l)]
    if not deductions and show_zero:
        # Provide clean empty placeholders only if zero deductions exist at all
        deductions = []

    W, H = 842.0, 595.0  # A4 Landscape matching reference slip layout
    BLUE_DARK = (0.071, 0.235, 0.451)     # #123C73
    BLUE_HEADER = (0.090, 0.369, 0.659)   # #175EA8
    BLUE_PILL = (0.855, 0.918, 0.976)     # #DAEAF9
    BLUE_FOOT = (0.843, 0.910, 0.980)     # #D7E8FA
    BLUE_BANNER = (0.882, 0.933, 0.984)   # #E1EEFB
    CARD_BG = (0.973, 0.984, 1.000)       # #F8FBFF
    BORDER = (0.796, 0.835, 0.882)        # #CBD5E1
    NAVY = (0.059, 0.090, 0.165)          # #0F172A
    SLATE = (0.278, 0.333, 0.412)         # #475569
    DIVIDER = (0.886, 0.910, 0.941)       # #E2E8F0

    logo_img = _parse_data_url_to_pdf_image(logo_url, trim_whitespace=True)
    sig_img = _parse_data_url_to_pdf_image(sig_url, trim_whitespace=True)
    pdf_images: Dict[str, Dict[str, Any]] = {}
    if logo_img:
        pdf_images["ImLogo"] = logo_img
    if sig_img:
        pdf_images["ImSig"] = sig_img

    ops: List[str] = []
    # Pure white page canvas so uploaded opaque-white logos & signatures blend seamlessly
    ops.append(f"1.000 1.000 1.000 rg 0 0 {W:.0f} {H:.0f} re f")

    # 1. Header Band (3 balanced sections: LEFT = Logo, CENTER = Company Name & Address, RIGHT = SALARY SLIP + Month + Contact)
    hdr_cy = 532.0
    if logo_img:
        draw_w, draw_h = _fit_box(logo_img["width"], logo_img["height"], 132.0, 50.0)
        draw_y = hdr_cy - (draw_h / 2.0)
        ops.append(f"q {draw_w:.2f} 0 0 {draw_h:.2f} 38.00 {draw_y:.2f} cm /ImLogo Do Q")
    else:
        # Cleanly scaled default geometric 'A' emblem (46 x 46 pt) vertically centered at hdr_cy
        ops.append(f"q {BLUE_DARK[0]:.3f} {BLUE_DARK[1]:.3f} {BLUE_DARK[2]:.3f} rg 38 509 m 59 555 l 66 542 l 51 509 l h f Q")
        ops.append(f"q {BLUE_HEADER[0]:.3f} {BLUE_HEADER[1]:.3f} {BLUE_HEADER[2]:.3f} rg 59 555 m 82 509 l 69 509 l 59 532 l h f Q")
        ops.append(f"q {BLUE_HEADER[0]:.3f} {BLUE_HEADER[1]:.3f} {BLUE_HEADER[2]:.3f} rg 52 519 m 70 519 l 66 527 l 55 527 l h f Q")

    # CENTER: Company Name & Company Address (cx = 384.0)
    center_x = 384.0
    name_len = len(comp_name)
    name_size = 17.0 if name_len <= 28 else (14.5 if name_len <= 36 else 12.5)
    addr_lines = _wrap_text_lines(company_address, max_chars=48, max_lines=2) or ["India"]
    if len(addr_lines) >= 2:
        _draw_text(ops, center_x, 541.0, comp_name[:46], font="/F2", size=name_size, rgb=BLUE_DARK, align="center")
        _draw_text(ops, center_x, 521.0, addr_lines[0], font="/F1", size=9.5, rgb=SLATE, align="center")
        _draw_text(ops, center_x, 507.0, addr_lines[1], font="/F1", size=9.5, rgb=SLATE, align="center")
    else:
        _draw_text(ops, center_x, 536.0, comp_name[:46], font="/F2", size=name_size, rgb=BLUE_DARK, align="center")
        _draw_text(ops, center_x, 515.0, addr_lines[0], font="/F1", size=9.5, rgb=SLATE, align="center")

    # RIGHT: Vertical Divider + SALARY SLIP Title + Payroll Month Pill + Company Contact Details
    ops.append(f"q {BORDER[0]:.3f} {BORDER[1]:.3f} {BORDER[2]:.3f} RG 1.0 w 588 494 m 588 568 l S Q")
    _draw_text(ops, 604.0, 550.0, "SALARY SLIP", font="/F2", size=15.5, rgb=NAVY)
    pill_w = min(198.0, max(136.0, len(period_name) * 7.2 + 30.0))
    ops.append(f"q {BLUE_PILL[0]:.3f} {BLUE_PILL[1]:.3f} {BLUE_PILL[2]:.3f} rg {_rounded_rect_path(604, 524, pill_w, 18.5, 9)} f Q")
    _draw_text(ops, 604.0 + (pill_w / 2.0), 529.5, period_name[:26], font="/F2", size=9.5, rgb=BLUE_DARK, align="center")
    # Mail + Globe icons and contact text
    ops.append(f"q {SLATE[0]:.3f} {SLATE[1]:.3f} {SLATE[2]:.3f} RG 0.9 w 604 508 10 7 re S 604 515 m 609 511 l 614 515 l S Q")
    ops.append(f"q {SLATE[0]:.3f} {SLATE[1]:.3f} {SLATE[2]:.3f} RG 0.9 w 609 494 m 614 494 614 503 609 503 c 604 503 604 494 609 494 c S 604 498.5 m 614 498.5 l S Q")
    _draw_text(ops, 620.0, 508.5, hr_email[:34], font="/F1", size=9.0, rgb=NAVY)
    _draw_text(ops, 620.0, 495.0, website[:34], font="/F1", size=9.0, rgb=NAVY)

    # 2. Employee & Pay Card
    ops.append(f"q {CARD_BG[0]:.3f} {CARD_BG[1]:.3f} {CARD_BG[2]:.3f} rg {BORDER[0]:.3f} {BORDER[1]:.3f} {BORDER[2]:.3f} RG 0.9 w {_rounded_rect_path(36, 372, 770, 106, 9)} B Q")
    ops.append(f"q {BORDER[0]:.3f} {BORDER[1]:.3f} {BORDER[2]:.3f} RG 0.8 w 421 384 m 421 466 l S Q")

    # Left Avatar Circle
    ops.append(f"q {BLUE_HEADER[0]:.3f} {BLUE_HEADER[1]:.3f} {BLUE_HEADER[2]:.3f} RG 1.4 w {_rounded_rect_path(52, 430, 30, 30, 15)} S Q")
    ops.append(f"q {BLUE_HEADER[0]:.3f} {BLUE_HEADER[1]:.3f} {BLUE_HEADER[2]:.3f} RG 1.2 w {_rounded_rect_path(62, 446, 10, 10, 5)} S Q")
    ops.append(f"q {BLUE_HEADER[0]:.3f} {BLUE_HEADER[1]:.3f} {BLUE_HEADER[2]:.3f} RG 1.2 w 58 434 m 62 442 72 442 76 434 c S Q")

    _draw_text(ops, 96, 450, str(payslip.employee_name or ""), font="/F2", size=12.5, rgb=NAVY)
    left_rows = [
        ("Employee ID", payslip.employee_code or "—"),
        ("Designation", payslip.designation or "Employee"),
        ("Department", payslip.department_name or "General"),
        ("Joining Date", _fmt_date_dmy(payslip.joining_date)),
    ]
    ly = 432.0
    for lbl, val in left_rows:
        _draw_text(ops, 96, ly, lbl, font="/F1", size=9.5, rgb=SLATE)
        _draw_text(ops, 184, ly, ":", font="/F1", size=9.5, rgb=SLATE)
        _draw_text(ops, 198, ly, str(val)[:32], font="/F1", size=9.5, rgb=NAVY)
        ly -= 16.5

    # Right Pay Info Icons & Rows
    right_rows = [
        ("Pay Period", f"{date_start} - {date_end}"),
        ("Pay Date", pay_date),
        ("Payment Mode", payment_mode),
        ("Bank Account", payslip.masked_bank or "—"),
    ]
    ry = 448.0
    for idx, (lbl, val) in enumerate(right_rows):
        ops.append(f"q {SLATE[0]:.3f} {SLATE[1]:.3f} {SLATE[2]:.3f} RG 0.8 w {442:.2f} {ry - 1:.2f} 9 8 re S Q")
        _draw_text(ops, 460, ry, lbl, font="/F1", size=9.5, rgb=SLATE)
        _draw_text(ops, 566, ry, ":", font="/F1", size=9.5, rgb=SLATE)
        _draw_text(ops, 580, ry, str(val)[:32], font="/F1", size=9.5, rgb=NAVY)
        ry -= 19.5

    # 3. Side-by-Side Earnings & Deductions Tables
    max_rows = max(len(earnings), len(deductions), 4)
    row_pitch = 23.0 if max_rows <= 6 else (19.0 if max_rows <= 8 else 16.0)
    header_h = 28.0
    footer_h = 28.0
    body_h = max(112.0, max_rows * row_pitch + 14.0)
    tbl_top = 358.0
    tbl_bottom = max(146.0, tbl_top - header_h - body_h - footer_h)
    tbl_h = tbl_top - tbl_bottom

    def _draw_side_table(x: float, w: float, title_left: str, rows_list: List[Any], footer_label: str, footer_amt: Any):
        # Card background + outer border
        ops.append(f"q 1.0 1.0 1.0 rg {BORDER[0]:.3f} {BORDER[1]:.3f} {BORDER[2]:.3f} RG 0.9 w {_rounded_rect_path(x, tbl_bottom, w, tbl_h, 8)} B Q")
        # Blue header bar
        ops.append(f"q {BLUE_HEADER[0]:.3f} {BLUE_HEADER[1]:.3f} {BLUE_HEADER[2]:.3f} rg {_top_rounded_rect_path(x, tbl_top - header_h, w, header_h, 8)} f Q")
        _draw_text(ops, x + 16, tbl_top - 18.5, title_left, font="/F2", size=11.0, rgb=(1.0, 1.0, 1.0))
        _draw_text(ops, x + w - 34, tbl_top - 18.5, "Amount (", font="/F2", size=10.5, rgb=(1.0, 1.0, 1.0), align="right")
        _draw_rupee_glyph(ops, x + w - 31, tbl_top - 18.5, 8.2, (1.0, 1.0, 1.0))
        _draw_text(ops, x + w - 21, tbl_top - 18.5, ")", font="/F2", size=10.5, rgb=(1.0, 1.0, 1.0))

        # Rows
        cur_y = tbl_top - header_h - 19.0
        for idx, r in enumerate(rows_list):
            if cur_y < tbl_bottom + footer_h + 6:
                break
            if getattr(r, "space_above", False) and idx > 0:
                cur_y -= 4.0
            indent = 12.0 if getattr(r, "is_indented", False) else 0.0
            is_bold = bool(getattr(r, "is_bold", False))
            is_italic = bool(getattr(r, "is_italic", False))
            font_use = "/F2" if is_bold else ("/F3" if is_italic else "/F1")
            color_use = _hex_to_rgb(getattr(r, "display_color", ""), fallback=NAVY)
            _draw_text(
                ops,
                x + 16 + indent,
                cur_y,
                str(getattr(r, "component_name", "") or getattr(r, "rule_name", ""))[:36],
                font=font_use,
                size=9.5,
                rgb=color_use,
                underline=bool(getattr(r, "is_underline", False)),
            )
            if not getattr(r, "is_title_only", False):
                _draw_text(
                    ops,
                    x + w - 16,
                    cur_y,
                    _fmt_money_2(getattr(r, "prorated_amount", 0)),
                    font=font_use,
                    size=9.5,
                    rgb=color_use,
                    align="right",
                )
            if idx < len(rows_list) - 1:
                sep_y = cur_y - (row_pitch * 0.36)
                ops.append(f"q {DIVIDER[0]:.3f} {DIVIDER[1]:.3f} {DIVIDER[2]:.3f} RG 0.6 w {x + 12:.2f} {sep_y:.2f} m {x + w - 12:.2f} {sep_y:.2f} l S Q")
            cur_y -= row_pitch

        # Bottom Totals Footer Strip
        ops.append(f"q {BLUE_FOOT[0]:.3f} {BLUE_FOOT[1]:.3f} {BLUE_FOOT[2]:.3f} rg {_bottom_rounded_rect_path(x, tbl_bottom, w, footer_h, 8)} f Q")
        _draw_text(ops, x + 16, tbl_bottom + 9.5, footer_label, font="/F2", size=10.5, rgb=NAVY)
        _draw_text(ops, x + w - 16, tbl_bottom + 9.5, _fmt_money_2(footer_amt), font="/F2", size=10.5, rgb=NAVY, align="right")

    _draw_side_table(36.0, 373.0, "Earnings", earnings, "Total Earnings (A)", payslip.gross_earnings)
    _draw_side_table(433.0, 373.0, "Deductions", deductions, "Total Deductions (B)", payslip.total_deductions)

    # 4. Net Payable (A - B) Banner
    banner_y = 84.0
    banner_h = 46.0
    ops.append(f"q {BLUE_BANNER[0]:.3f} {BLUE_BANNER[1]:.3f} {BLUE_BANNER[2]:.3f} rg 0.745 0.835 0.941 RG 0.9 w {_rounded_rect_path(36, banner_y, 770, banner_h, 9)} B Q")
    # Wallet icon
    ops.append(f"q {NAVY[0]:.3f} {NAVY[1]:.3f} {NAVY[2]:.3f} RG 1.1 w {_rounded_rect_path(54, banner_y + 13, 22, 16, 3)} S {68:.2f} {banner_y + 18:.2f} 8 6 re S Q")
    _draw_text(ops, 86, banner_y + 18, "Net Payable (A - B)", font="/F2", size=11.5, rgb=NAVY)
    ops.append(f"q 0.68 0.78 0.90 RG 0.9 w 234 {banner_y + 9:.2f} m 234 {banner_y + banner_h - 9:.2f} l S Q")

    # Vector ₹ + Big Blue Net Amount
    _draw_rupee_glyph(ops, 258, banner_y + 15.5, 14.5, BLUE_HEADER)
    _draw_text(ops, 276, banner_y + 15.5, _fmt_money_2(payslip.net_payable), font="/F2", size=18.5, rgb=BLUE_HEADER)
    ops.append(f"q 0.68 0.78 0.90 RG 0.9 w 464 {banner_y + 9:.2f} m 464 {banner_y + banner_h - 9:.2f} l S Q")

    # Amount in Words
    _draw_text(ops, 484, banner_y + 27, "Amount in Words", font="/F2", size=9.0, rgb=NAVY)
    words_line = _to_rupees_prefix_words(payslip.amount_in_words)
    _draw_text(ops, 484, banner_y + 12, words_line[:62], font="/F3", size=9.5, rgb=NAVY)

    # 5. Footer: Notes & Signature
    _draw_text(ops, 38, 62, "Notes:", font="/F2", size=9.0, rgb=NAVY)
    ny = 49.0
    for nline in list(notes)[:3]:
        _draw_text(ops, 42, ny, f"-  {str(nline)}", font="/F1", size=8.3, rgb=SLATE)
        ny -= 12.0

    # Uploaded Signature Image OR Vector cursive signature curve + Authorized Signatory block
    if sig_img:
        s_w, s_h = _fit_box(sig_img["width"], sig_img["height"], 124.0, 34.0)
        s_x = 720.0 - (s_w / 2.0)
        ops.append(f"q {s_w:.2f} 0 0 {s_h:.2f} {s_x:.2f} 44.00 cm /ImSig Do Q")
    else:
        ops.append(
            f"q {NAVY[0]:.3f} {NAVY[1]:.3f} {NAVY[2]:.3f} RG 1.2 w "
            f"668 50 m 678 72 686 44 696 62 c 702 72 706 48 716 58 c 724 66 734 52 752 60 c S Q"
        )
    ops.append(f"q {SLATE[0]:.3f} {SLATE[1]:.3f} {SLATE[2]:.3f} RG 0.8 w 648 42 m 792 42 l S Q")
    _draw_text(ops, 720, 30, signatory_title, font="/F2", size=9.5, rgb=NAVY, align="center")
    _draw_text(ops, 720, 18, signatory_subtitle, font="/F1", size=8.5, rgb=SLATE, align="center")

    return _assemble_pdf_pages(["\n".join(ops)], W, H, images=pdf_images)


def generate_report_pdf(title: str, headers: List[str], rows: List[List[Any]]) -> bytes:
    lines = [" | ".join(str(h) for h in headers), "-" * 84]
    for r in rows:
        lines.append(" | ".join(str(c) for c in r))
    if not rows:
        lines.append("No records matched the selected filter.")
    return build_simple_pdf(lines, title=f"Aixobee Report - {title}")


def generate_report_csv(headers: List[str], rows: List[List[Any]]) -> str:
    buf = io.StringIO()
    writer = csv.writer(buf)
    writer.writerow(headers)
    for r in rows:
        writer.writerow(r)
    return buf.getvalue()


def generate_report_xls(title: str, headers: List[str], rows: List[List[Any]]) -> bytes:
    xml_rows = ['<Row>' + ''.join(f'<Cell><Data ss:Type="String">{escape(str(h))}</Data></Cell>' for h in headers) + '</Row>']
    for r in rows:
        cells = []
        for c in r:
            if isinstance(c, (int, float)):
                cells.append(f'<Cell><Data ss:Type="Number">{c}</Data></Cell>')
            else:
                cells.append(f'<Cell><Data ss:Type="String">{escape(str(c))}</Data></Cell>')
        xml_rows.append('<Row>' + ''.join(cells) + '</Row>')
    xml = (
        '<?xml version="1.0"?>'
        '<?mso-application progid="Excel.Sheet"?>'
        '<Workbook xmlns="urn:schemas-microsoft-com:office:spreadsheet" '
        'xmlns:ss="urn:schemas-microsoft-com:office:spreadsheet">'
        f'<Worksheet ss:Name="{escape(title[:30])}"><Table>'
        + "".join(xml_rows)
        + '</Table></Worksheet></Workbook>'
    )
    return xml.encode("utf-8")


def generate_employee_resume_pdf(
    emp: Any,
    company: Any = None,
    *,
    attendance_count: int = 0,
    leave_count: int = 0,
    payslip_count: int = 0,
    settings: Optional[Dict[str, Any]] = None,
) -> bytes:
    """
    Generate an A4 Portrait Vector PDF (%PDF-1.4) for an Employee Profile
    in a structured Standard Odoo Employee Resume layout (two-column timeline,
    skills bars, work/reporting details, and company branding).
    """
    cfg = settings or {}
    det: Dict[str, Any] = {}
    try:
        det = json.loads(getattr(company, "statutory_config_json", "{}") or "{}").get("company_details", {})
    except Exception:
        det = {}

    comp_name = (cfg.get("company_display_name") or "").strip() or (
        getattr(company, "name", "Aixobee") if company else "Aixobee"
    )
    comp_country = getattr(company, "country_name", getattr(emp, "country_code", "")) if company else getattr(emp, "country_code", "")
    hr_email = (cfg.get("hr_email") or "").strip() or det.get("email", "") or "hr@nexushrms.com"
    logo_url = (cfg.get("company_logo_data_url") or "").strip() or det.get("logo_data_url", "")
    avatar_url = (getattr(emp, "avatar_url", "") or "").strip()

    W, H = 595.0, 842.0  # A4 Portrait
    BLUE_DARK = (0.071, 0.235, 0.451)     # #123C73
    BLUE_ACCENT = (0.090, 0.369, 0.659)   # #175EA8
    BLUE_PILL = (0.855, 0.918, 0.976)     # #DAEAF9
    SIDEBAR_BG = (0.957, 0.969, 0.984)    # #F4F7FB
    CARD_BG = (0.973, 0.984, 1.000)       # #F8FBFF
    BORDER = (0.816, 0.855, 0.902)        # #D0DAE6
    NAVY = (0.059, 0.090, 0.165)          # #0F172A
    SLATE = (0.290, 0.353, 0.431)         # #4A5A6E
    MUTED = (0.450, 0.510, 0.580)
    GREEN_BG = (0.863, 0.969, 0.910)
    GREEN_FG = (0.063, 0.490, 0.286)
    ROSE_BG = (0.996, 0.886, 0.886)
    ROSE_FG = (0.745, 0.118, 0.204)

    pdf_images: Dict[str, Dict[str, Any]] = {}
    logo_img = _parse_data_url_to_pdf_image(logo_url, trim_whitespace=True)
    avatar_img = _parse_data_url_to_pdf_image(avatar_url, trim_whitespace=False)
    if logo_img:
        pdf_images["ImLogo"] = logo_img
    if avatar_img:
        pdf_images["ImAvatar"] = avatar_img

    ops: List[str] = []
    # White canvas background
    ops.append(f"1.000 1.000 1.000 rg 0 0 {W:.0f} {H:.0f} re f")

    # Top accent bar
    ops.append(f"{BLUE_DARK[0]:.3f} {BLUE_DARK[1]:.3f} {BLUE_DARK[2]:.3f} rg 0 {H - 6:.0f} {W:.0f} 6 re f")

    # 1. Company Letterhead Header (y = 758..820)
    if logo_img:
        lw, lh = _fit_box(logo_img["width"], logo_img["height"], 108.0, 38.0)
        ops.append(f"q {lw:.2f} 0 0 {lh:.2f} 34.00 {788.0 - (lh / 2.0):.2f} cm /ImLogo Do Q")
    else:
        ops.append(f"q {BLUE_DARK[0]:.3f} {BLUE_DARK[1]:.3f} {BLUE_DARK[2]:.3f} rg 34 771 m 49 805 l 55 795 l 43 771 l h f Q")
        ops.append(f"q {BLUE_ACCENT[0]:.3f} {BLUE_ACCENT[1]:.3f} {BLUE_ACCENT[2]:.3f} rg 49 805 m 66 771 l 56 771 l 49 788 l h f Q")

    name_x = 152.0 if logo_img else 78.0
    _draw_text(ops, name_x, 793.0, comp_name[:40], font="/F2", size=13.5, rgb=BLUE_DARK)
    _draw_text(ops, name_x, 777.0, f"{comp_country}  |  {hr_email}"[:58], font="/F1", size=8.5, rgb=SLATE)

    # Right header: Document Type Badge & Active/Archived Pill
    _draw_text(ops, 561.0, 795.0, "EMPLOYEE RESUME", font="/F2", size=12.5, rgb=NAVY, align="right")
    is_active = getattr(emp, "active", True) is not False
    st_bg = GREEN_BG if is_active else ROSE_BG
    st_fg = GREEN_FG if is_active else ROSE_FG
    st_lbl = "ACTIVE" if is_active else "ARCHIVED"
    ops.append(f"q {st_bg[0]:.3f} {st_bg[1]:.3f} {st_bg[2]:.3f} rg {_rounded_rect_path(491, 769, 70, 17, 8)} f Q")
    _draw_text(ops, 526.0, 774.0, st_lbl, font="/F2", size=8.0, rgb=st_fg, align="center")
    ops.append(f"q {BORDER[0]:.3f} {BORDER[1]:.3f} {BORDER[2]:.3f} RG 0.8 w 34 756 m 561 756 l S Q")

    # 2. Hero Profile Card (y = 640..744)
    ops.append(f"q {CARD_BG[0]:.3f} {CARD_BG[1]:.3f} {CARD_BG[2]:.3f} rg {BORDER[0]:.3f} {BORDER[1]:.3f} {BORDER[2]:.3f} RG 0.9 w {_rounded_rect_path(34, 640, 527, 104, 8)} B Q")

    # Employee Photo or Initials Box (x = 48..122, y = 655..729)
    ops.append(f"q {BLUE_PILL[0]:.3f} {BLUE_PILL[1]:.3f} {BLUE_PILL[2]:.3f} rg {BORDER[0]:.3f} {BORDER[1]:.3f} {BORDER[2]:.3f} RG 0.8 w {_rounded_rect_path(48, 655, 74, 74, 8)} B Q")
    if avatar_img:
        aw, ah = _fit_box(avatar_img["width"], avatar_img["height"], 70.0, 70.0)
        ax = 48.0 + (74.0 - aw) / 2.0
        ay = 655.0 + (74.0 - ah) / 2.0
        ops.append(f"q {aw:.2f} 0 0 {ah:.2f} {ax:.2f} {ay:.2f} cm /ImAvatar Do Q")
    else:
        initials = "".join([w[0].upper() for w in str(getattr(emp, "name", "E")).split()[:2]]) or "EM"
        ops.append(f"q {BLUE_DARK[0]:.3f} {BLUE_DARK[1]:.3f} {BLUE_DARK[2]:.3f} rg {_rounded_rect_path(48, 655, 74, 74, 8)} f Q")
        _draw_text(ops, 85.0, 684.0, initials, font="/F2", size=22.0, rgb=(1.0, 1.0, 1.0), align="center")

    emp_name = str(getattr(emp, "name", "Employee") or "Employee")
    job_title = str(getattr(emp, "job_title", "Staff Member") or "Staff Member")
    emp_code = str(getattr(emp, "employee_code", "EMP") or "EMP")
    dept_name = str(getattr(emp, "department_name", "") or "General")

    _draw_text(ops, 138.0, 712.0, emp_name[:38], font="/F2", size=19.0, rgb=NAVY)
    _draw_text(ops, 138.0, 693.0, f"{job_title}  •  {dept_name}"[:58], font="/F2", size=10.5, rgb=BLUE_ACCENT)

    # Code badge at top-right of Hero Card
    code_w = max(68.0, len(emp_code) * 6.5 + 20.0)
    ops.append(f"q {BLUE_PILL[0]:.3f} {BLUE_PILL[1]:.3f} {BLUE_PILL[2]:.3f} rg {_rounded_rect_path(545 - code_w, 710, code_w, 18, 9)} f Q")
    _draw_text(ops, 545.0 - (code_w / 2.0), 715.5, emp_code, font="/F4", size=8.5, rgb=BLUE_DARK, align="center")

    # Contact quick grid inside Hero Card
    _draw_text(ops, 138.0, 669.0, f"Email: {getattr(emp, 'work_email', '') or '—'}"[:44], font="/F1", size=8.8, rgb=SLATE)
    _draw_text(ops, 138.0, 653.0, f"Mobile: {getattr(emp, 'mobile_phone', '') or '—'}"[:44], font="/F1", size=8.8, rgb=SLATE)
    _draw_text(ops, 368.0, 669.0, f"Phone: {getattr(emp, 'work_phone', '') or '—'}"[:32], font="/F1", size=8.8, rgb=SLATE)
    _draw_text(ops, 368.0, 653.0, f"Branch: {getattr(emp, 'branch', '') or 'Main Office'}, {getattr(emp, 'country_code', '')}"[:34], font="/F1", size=8.8, rgb=SLATE)

    # 3. Left Sidebar Column (x = 34..218, y = 58..624)
    ops.append(f"q {SIDEBAR_BG[0]:.3f} {SIDEBAR_BG[1]:.3f} {SIDEBAR_BG[2]:.3f} rg {BORDER[0]:.3f} {BORDER[1]:.3f} {BORDER[2]:.3f} RG 0.8 w {_rounded_rect_path(34, 58, 184, 566, 8)} B Q")

    def _left_section_title(y_pos: float, title: str) -> float:
        _draw_text(ops, 48.0, y_pos, title, font="/F2", size=8.8, rgb=BLUE_DARK)
        ops.append(f"q {BLUE_ACCENT[0]:.3f} {BLUE_ACCENT[1]:.3f} {BLUE_ACCENT[2]:.3f} RG 1.1 w 48 {y_pos - 5:.2f} m 204 {y_pos - 5:.2f} l S Q")
        return y_pos - 20.0

    ly = _left_section_title(600.0, "WORK & REPORTING")
    work_items = [
        ("Company", comp_name[:26]),
        ("Department", dept_name[:26]),
        ("Manager", (getattr(emp, "manager_name", "") or "Direct to Board")[:26]),
        ("Coach", (getattr(emp, "manager_name", "") or "—")[:26]),
        ("Location", str(getattr(emp, "work_location_type", "office") or "office").title()),
        ("Hours", (getattr(emp, "working_hours", "") or "40 Hours/Week")[:26]),
        ("Type", (getattr(emp, "employee_type", "") or "Full-Time")[:26]),
    ]
    for lbl, val in work_items:
        _draw_text(ops, 48.0, ly, lbl.upper(), font="/F2", size=6.8, rgb=MUTED)
        _draw_text(ops, 48.0, ly - 9.5, val or "—", font="/F1", size=8.5, rgb=NAVY)
        ly -= 24.0

    ly -= 8.0
    ly = _left_section_title(ly, "SKILLS & COMPETENCIES")
    try:
        skills_list = json.loads(getattr(emp, "skills_json", "[]") or "[]")
    except Exception:
        skills_list = []
    if not skills_list:
        _draw_text(ops, 48.0, ly, "No custom skills recorded yet.", font="/F3", size=8.2, rgb=MUTED)
        ly -= 18.0
    else:
        for sk in skills_list[:6]:
            if ly < 210:
                break
            sk_name = str(sk.get("skill", "Skill"))[:22]
            sk_lvl = str(sk.get("level", ""))[:12]
            pct = max(5, min(100, int(float(sk.get("progress", 80) or 80))))
            _draw_text(ops, 48.0, ly, f"{sk_name}", font="/F2", size=8.2, rgb=NAVY)
            _draw_text(ops, 204.0, ly, f"{pct}%", font="/F2", size=7.8, rgb=BLUE_ACCENT, align="right")
            # Progress track & fill bar
            bar_y = ly - 7.0
            ops.append(f"q 0.855 0.886 0.925 rg {_rounded_rect_path(48, bar_y, 156, 4.5, 2.2)} f Q")
            fill_w = max(6.0, 156.0 * (pct / 100.0))
            ops.append(f"q {BLUE_ACCENT[0]:.3f} {BLUE_ACCENT[1]:.3f} {BLUE_ACCENT[2]:.3f} rg {_rounded_rect_path(48, bar_y, fill_w, 4.5, 2.2)} f Q")
            if sk_lvl:
                _draw_text(ops, 48.0, bar_y - 9.0, sk_lvl, font="/F1", size=7.0, rgb=MUTED)
                ly -= 30.0
            else:
                ly -= 24.0

    if ly > 165:
        ly -= 6.0
        ly = _left_section_title(ly, "STATUTORY & CONTRACT")
        stat_items = [
            ("Nationality", (getattr(emp, "nationality", "") or comp_country or "—")[:26]),
            ("ID / National No", (getattr(emp, "identification_id", "") or "—")[:26]),
            ("Contract Start", _fmt_date_dmy(getattr(emp, "contract_start", ""))),
            ("Contract End", _fmt_date_dmy(getattr(emp, "contract_end", ""))),
            ("Biometric Badge", (getattr(emp, "biometric_id", "") or "—")[:26]),
        ]
        for lbl, val in stat_items:
            if ly < 72:
                break
            _draw_text(ops, 48.0, ly, lbl.upper(), font="/F2", size=6.8, rgb=MUTED)
            _draw_text(ops, 48.0, ly - 9.5, val or "—", font="/F1", size=8.5, rgb=NAVY)
            ly -= 23.0

    # 4. Right Resume Body Column (x = 232..561, y = 58..624)
    def _right_section(y_pos: float, title: str) -> float:
        _draw_text(ops, 232.0, y_pos, title, font="/F2", size=9.5, rgb=BLUE_DARK)
        ops.append(f"q {BORDER[0]:.3f} {BORDER[1]:.3f} {BORDER[2]:.3f} RG 0.8 w 232 {y_pos - 5:.2f} m 561 {y_pos - 5:.2f} l S Q")
        return y_pos - 20.0

    ry = _right_section(600.0, "PROFESSIONAL SUMMARY")
    mgr_txt = f"reporting to {getattr(emp, 'manager_name', '')}" if getattr(emp, "manager_name", "") else "within executive leadership"
    bio_text = (
        f"{emp_name} serves as {job_title} in the {dept_name} department at {comp_name} "
        f"({getattr(emp, 'branch', 'Main Office')}, {getattr(emp, 'country_code', '')}), {mgr_txt}. "
        f"Contract active since {_fmt_date_dmy(getattr(emp, 'contract_start', ''))} under {getattr(emp, 'working_hours', 'Standard 40h/week')} schedule."
    )
    for b_line in _wrap_text_lines(bio_text, max_chars=66, max_lines=3):
        _draw_text(ops, 232.0, ry, b_line, font="/F1", size=8.8, rgb=SLATE)
        ry -= 12.5

    ry -= 12.0
    ry = _right_section(ry, "RESUME  —  EXPERIENCE & EDUCATION")
    try:
        resume_list = json.loads(getattr(emp, "resume_json", "[]") or "[]")
    except Exception:
        resume_list = []

    if not resume_list:
        resume_list = [
            {
                "type": "Experience",
                "title": job_title,
                "org": f"{comp_name} ({dept_name})",
                "period": f"{_fmt_date_dmy(getattr(emp, 'contract_start', ''))} - Present",
            }
        ]

    # Timeline vertical guide line
    tl_top = ry + 4.0
    tl_rows = min(len(resume_list), 6)
    tl_bottom = max(210.0, ry - (tl_rows - 1) * 40.0 - 8.0)
    ops.append(f"q {BLUE_PILL[0]:.3f} {BLUE_PILL[1]:.3f} {BLUE_PILL[2]:.3f} RG 1.8 w 243 {tl_top:.2f} m 243 {tl_bottom:.2f} l S Q")

    for entry in resume_list[:6]:
        if ry < 215:
            break
        etype = str(entry.get("type", "Experience") or "Experience")
        etitle = str(entry.get("title", "Role") or "Role")[:48]
        eorg = str(entry.get("org", comp_name) or comp_name)[:42]
        eperiod = str(entry.get("period", "") or "")[:24]
        # Circular timeline milestone dot
        ops.append(f"q {BLUE_ACCENT[0]:.3f} {BLUE_ACCENT[1]:.3f} {BLUE_ACCENT[2]:.3f} rg 243 {ry + 3:.2f} 3.2 0 360 arc f Q")
        # White center dot look
        ops.append(
            f"q {BLUE_ACCENT[0]:.3f} {BLUE_ACCENT[1]:.3f} {BLUE_ACCENT[2]:.3f} rg "
            f"{_rounded_rect_path(239.5, ry - 0.5, 7, 7, 3.5)} f Q"
        )
        _draw_text(ops, 256.0, ry + 1.0, etitle, font="/F2", size=9.5, rgb=NAVY)
        ops.append(f"q {BLUE_PILL[0]:.3f} {BLUE_PILL[1]:.3f} {BLUE_PILL[2]:.3f} rg {_rounded_rect_path(496, ry - 1, 65, 13, 6)} f Q")
        _draw_text(ops, 528.5, ry + 2.5, etype[:12].upper(), font="/F2", size=6.8, rgb=BLUE_DARK, align="center")
        _draw_text(ops, 256.0, ry - 12.0, f"{eorg}   •   {eperiod}".strip(" •"), font="/F1", size=8.4, rgb=SLATE)
        ry -= 38.0

    ry -= 10.0
    if ry > 165:
        ry = _right_section(ry, "HR RECORD & ACTIVITY SNAPSHOT")
        cards_data = [
            ("Work Sessions", f"{attendance_count} Logs"),
            ("Leave Requests", f"{leave_count} Records"),
            ("Payslips Issued", f"{payslip_count} Slips"),
        ]
        cx = 232.0
        for clbl, cval in cards_data:
            ops.append(f"q {CARD_BG[0]:.3f} {CARD_BG[1]:.3f} {CARD_BG[2]:.3f} rg {BORDER[0]:.3f} {BORDER[1]:.3f} {BORDER[2]:.3f} RG 0.7 w {_rounded_rect_path(cx, ry - 32, 104, 38, 6)} B Q")
            _draw_text(ops, cx + 10.0, ry - 8.0, clbl.upper(), font="/F2", size=6.8, rgb=MUTED)
            _draw_text(ops, cx + 10.0, ry - 22.0, cval, font="/F2", size=10.0, rgb=BLUE_DARK)
            cx += 112.0
        ry -= 52.0

    if ry > 115:
        ry = _right_section(ry, "PRIVATE & EMERGENCY DETAILS")
        priv_rows = [
            ("Private Address", (getattr(emp, "private_address", "") or "—")[:52]),
            ("Emergency Contact", f"{getattr(emp, 'emergency_contact', '') or '—'}  {getattr(emp, 'emergency_phone', '') or ''}".strip()),
            ("Passport / Bank", f"{getattr(emp, 'passport_id', '') or '—'}   |   {getattr(emp, 'bank_iban', '') or '—'}"[:54]),
        ]
        for plbl, pval in priv_rows:
            if ry < 68:
                break
            _draw_text(ops, 232.0, ry, plbl, font="/F2", size=8.2, rgb=SLATE)
            _draw_text(ops, 344.0, ry, pval or "—", font="/F1", size=8.4, rgb=NAVY)
            ry -= 15.5

    # 5. Footer (y = 24..46)
    ops.append(f"q {BORDER[0]:.3f} {BORDER[1]:.3f} {BORDER[2]:.3f} RG 0.8 w 34 46 m 561 46 l S Q")
    _draw_text(ops, 34.0, 28.0, f"Generated by Aixobee  •  Standard Employee Resume ({emp_code})", font="/F1", size=8.0, rgb=MUTED)
    _draw_text(ops, 561.0, 28.0, f"Printed {datetime.now().strftime('%d %b %Y')}", font="/F1", size=8.0, rgb=MUTED, align="right")

    return _assemble_pdf_pages(["\n".join(ops)], W, H, images=pdf_images)
