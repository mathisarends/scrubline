"""Render the demo screenshots and screencast from demo/run.json.

Writes into demo/media/:
  step-NN.png      screenshot the agent sees at the start of step NN of the main demo run
  page-<name>.png  one screenshot per page, reused by the smaller demo runs (demo/more-runs.json)
  run.mp4          screencast of the main run
  timeline.json    when each step and action happens (ms from the first video frame),
                   where actions point to (relative 0–1) and the element boxes per page

The outputs are committed; rerun only after changing demo/run.json or the pages below:
  uv run --no-project --with pillow python scripts/make_demo_media.py      (needs ffmpeg on PATH)
"""

from __future__ import annotations

import json
import math
import shutil
import subprocess
import sys
from pathlib import Path

from PIL import Image, ImageDraw, ImageFont

ROOT = Path(__file__).resolve().parent.parent
RUN = json.loads((ROOT / "demo" / "run.json").read_text(encoding="utf-8"))
OUT = ROOT / "demo" / "media"
W, H = 1280, 800
FPS = 10
TAIL_MS = 400

# --- drawing -------------------------------------------------------------------


def font(size: int, bold: bool = False) -> ImageFont.FreeTypeFont:
    names = ["segoeuib.ttf", "arialbd.ttf", "DejaVuSans-Bold.ttf"] if bold else ["segoeui.ttf", "arial.ttf", "DejaVuSans.ttf"]
    for name in names:
        for base in (Path("C:/Windows/Fonts"), Path("/usr/share/fonts/truetype/dejavu"), Path("/Library/Fonts")):
            if (base / name).exists():
                return ImageFont.truetype(str(base / name), size)
    return ImageFont.load_default(size=size)


F = {"sm": font(15), "md": font(17), "mdb": font(17, True), "lg": font(26, True), "xl": font(34, True)}
INK, TEXT, MUTED = "#111827", "#374151", "#6b7280"
LINE, BLOCK, BLOCK_DARK, PAGE = "#e5e7eb", "#e5e7eb", "#d9dce1", "#f3f4f6"

Box = tuple[int, int, int, int]

PRODUCTS = {
    "View 24": "129 €",
    "ProView 27": "149 €",
    "Lumen 27 QHD": "179 €",
    "Nova 27": "189 €",
    "Arc 27 Curved": "219 €",
    "Studio 27 4K": "289 €",
}
RELEVANCE = ["Lumen 27 QHD", "Studio 27 4K", "View 24", "ProView 27", "Nova 27", "Arc 27 Curved"]
BY_PRICE = ["View 24", "ProView 27", "Lumen 27 QHD", "Nova 27", "Arc 27 Curved", "Studio 27 4K"]


class Page:
    def __init__(self, background: str = PAGE) -> None:
        self.img = Image.new("RGB", (W, H), background)
        self.d = ImageDraw.Draw(self.img)
        self.elements: dict[str, Box] = {}

    def el(self, key: str, box: Box) -> None:
        self.elements[key] = box


def header(p: Page, query: str = "", cart: int = 0) -> None:
    d = p.d
    d.rectangle((0, 0, W, 90), fill="#ffffff")
    d.line((0, 90, W, 90), fill=LINE)
    d.rounded_rectangle((48, 32, 168, 56), 4, fill="#1f2937")
    box = (196, 26, 620, 62)
    d.rounded_rectangle(box, 6, fill="#ffffff", outline="#d1d5db")
    d.text((212, 34), query or "Suchen …", font=F["md"], fill=TEXT if query else "#9ca3af")
    p.el("search", box)
    d.rounded_rectangle((1212, 32, 1238, 58), 4, outline="#4b5563", width=2)
    if cart:
        d.ellipse((1228, 22, 1248, 42), fill="#111827")
        d.text((1234, 22), str(cart), font=F["sm"], fill="#ffffff")
    p.el("cart", (1206, 26, 1244, 64))


def bars(d: ImageDraw.ImageDraw, x: int, y: int, widths: list[int], gap: int = 22, h: int = 10) -> None:
    for i, w in enumerate(widths):
        d.rounded_rectangle((x, y + i * gap, x + w, y + i * gap + h), 3, fill=BLOCK_DARK)


def card(p: Page, box: Box, name: str, price: str) -> None:
    d = p.d
    x0, y0, x1, y1 = box
    d.rounded_rectangle(box, 6, fill="#ffffff", outline=LINE)
    d.rounded_rectangle((x0 + 8, y0 + 8, x1 - 8, y0 + 172), 4, fill=BLOCK)
    d.text((x0 + 14, y0 + 186), name, font=F["md"], fill=TEXT)
    d.text((x0 + 14, y0 + 214), price, font=F["mdb"], fill=INK)
    p.el(f"card:{name}", box)


def results_page(order: list[str], sort_label: str, offset: int = 0) -> Page:
    p = Page()
    d = p.d
    col_w, gap, top = 302, 16, 186 - offset
    for i, name in enumerate(order):
        col, row = i % 3, i // 3
        x, y = 300 + col * (col_w + gap), top + row * (270 + gap)
        card(p, (x, y, x + col_w, y + 270), name, PRODUCTS[name])
    p.el("grid", (300, max(top, 186), 1240, 780))
    # Sticky toolbar and header on top of the scrolled content.
    d.rectangle((0, 90, W, 178), fill=PAGE)
    bars(d, 40, 130 - min(offset, 40), [160, 120, 140, 100])
    d.text((300, 140), "48 Ergebnisse", font=F["md"], fill=TEXT)
    sort = (1084, 132, 1240, 168)
    d.rounded_rectangle(sort, 6, fill="#ffffff", outline="#d1d5db")
    tw = d.textlength(sort_label, font=F["sm"])
    d.text((sort[0] + (sort[2] - sort[0] - tw) / 2, 140), sort_label, font=F["sm"], fill=TEXT)
    p.el("sort", sort)
    header(p, "27 Zoll Monitor")
    return p


def page_blank() -> Page:
    return Page(background="#ffffff")


def page_home() -> Page:
    p = Page()
    header(p)
    d = p.d
    d.rounded_rectangle((40, 120, 1240, 380), 8, fill=BLOCK)
    bars(d, 80, 300, [320, 220], gap=26, h=14)
    for i in range(4):
        x = 40 + i * 305
        d.rounded_rectangle((x, 410, x + 290, 640), 6, fill="#ffffff", outline=LINE)
        d.rounded_rectangle((x + 8, 418, x + 282, 580), 4, fill=BLOCK)
        bars(d, x + 14, 598, [120])
    return p


def page_product(scrolled: bool, named: bool = True) -> Page:
    p = Page()
    d = p.d
    if not scrolled:
        bars(d, 40, 112, [260])
        d.rounded_rectangle((40, 140, 620, 640), 6, fill=BLOCK)
        if named:
            d.text((680, 140), "ProView 27", font=F["xl"], fill=INK)
            bars(d, 680, 196, [200])
            d.text((680, 226), "149 €", font=F["lg"], fill=INK)
        else:
            d.rounded_rectangle((680, 146, 980, 178), 4, fill="#c4c8cf")
            bars(d, 680, 196, [200])
            d.rounded_rectangle((680, 230, 780, 256), 4, fill="#c4c8cf")
        bars(d, 680, 280, [460, 420, 380])
        buy = (680, 360, 960, 410)
        d.rounded_rectangle(buy, 6, fill="#111827")
        d.text((742, 373), "In den Warenkorb", font=F["mdb"], fill="#ffffff")
        p.el("buy", buy)
        for i, label in enumerate(["Beschreibung", "Technische Daten", "Bewertungen (124)"]):
            x = 680 + i * 170
            d.text((x, 450), label, font=F["md"], fill=INK if i == 0 else MUTED)
        d.line((680, 478, 1240, 478), fill=LINE)
        d.line((680, 478, 790, 478), fill=INK, width=2)
        bars(d, 680, 500, [540, 500, 520, 300])
        p.el("content", (300, 200, 980, 700))
    else:
        d.text((40, 200), "Technische Daten", font=F["lg"], fill=INK)
        rows = [
            ("Bildschirmdiagonale", "27 Zoll (68,6 cm)"),
            ("Auflösung", "2560 × 1440 (QHD)"),
            ("Panel", "IPS, matt"),
            ("Bildwiederholrate", "75 Hz"),
            ("Anschlüsse", "HDMI 2.0, DisplayPort 1.2"),
            ("Gewicht", "4,8 kg"),
        ]
        for i, (k, v) in enumerate(rows):
            y = 252 + i * 52
            d.rectangle((40, y, 1240, y + 52), fill="#ffffff" if i % 2 == 0 else "#f9fafb", outline=LINE)
            d.text((60, y + 15), k, font=F["md"], fill=MUTED)
            d.text((400, y + 15), v, font=F["md"], fill=INK)
        bars(d, 40, 600, [700, 640, 560])
        d.rectangle((0, 90, W, 170), fill="#ffffff")
        d.line((0, 170, W, 170), fill=LINE)
        d.text((40, 116), "ProView 27 · 149 €", font=F["mdb"], fill=INK)
        buy = (1000, 106, 1240, 154)
        d.rounded_rectangle(buy, 6, fill="#111827")
        d.text((1050, 118), "In den Warenkorb", font=F["mdb"], fill="#ffffff")
        p.el("buy", buy)
    header(p, "27 Zoll Monitor")
    return p


def page_cart(named: bool = True) -> Page:
    p = Page()
    header(p, cart=1)
    d = p.d
    d.text((40, 122), "Warenkorb", font=F["lg"], fill=INK)
    d.rounded_rectangle((40, 180, 860, 320), 6, fill="#ffffff", outline=LINE)
    d.rounded_rectangle((56, 196, 176, 304), 4, fill=BLOCK)
    if named:
        d.text((200, 206), "ProView 27", font=F["mdb"], fill=INK)
        d.text((760, 206), "149 €", font=F["mdb"], fill=INK)
    else:
        d.rounded_rectangle((200, 208, 380, 228), 4, fill="#c4c8cf")
        d.rounded_rectangle((760, 208, 830, 228), 4, fill="#c4c8cf")
    bars(d, 200, 240, [180])
    d.rounded_rectangle((200, 268, 260, 296), 4, outline="#d1d5db")
    d.text((222, 270), "1", font=F["md"], fill=TEXT)
    d.rounded_rectangle((900, 180, 1240, 360), 6, fill="#ffffff", outline=LINE)
    d.text((920, 200), "Zwischensumme", font=F["md"], fill=MUTED)
    if named:
        d.text((1150, 200), "149 €", font=F["mdb"], fill=INK)
    d.rounded_rectangle((920, 240, 1220, 272), 6, fill="#ffffff", outline="#d1d5db")
    d.text((934, 244), "Gutscheincode", font=F["sm"], fill="#9ca3af")
    p.el("coupon", (920, 240, 1220, 272))
    checkout = (920, 290, 1220, 338)
    d.rounded_rectangle(checkout, 6, fill="#111827")
    d.text((1030, 302), "Zur Kasse", font=F["mdb"], fill="#ffffff")
    p.el("checkout", checkout)
    return p


def page_form(title: str, fields: int, button: str) -> Page:
    """Generic account / checkout form page for the smaller demo runs."""
    p = Page()
    header(p)
    d = p.d
    bars(d, 40, 130, [160, 120, 140, 100, 130])
    d.text((300, 122), title, font=F["lg"], fill=INK)
    for i in range(fields):
        y = 180 + i * 76
        bars(d, 300, y, [140])
        d.rounded_rectangle((300, y + 20, 900, y + 56), 6, fill="#ffffff", outline="#d1d5db")
    y = 180 + fields * 76 + 10
    btn = (300, y, 520, y + 46)
    d.rounded_rectangle(btn, 6, fill="#111827")
    d.text((320, y + 12), button, font=F["mdb"], fill="#ffffff")
    p.el("submit", btn)
    return p


def page_list(title: str, rows: int) -> Page:
    """Generic list page (orders, comparison) for the smaller demo runs."""
    p = Page()
    header(p)
    d = p.d
    bars(d, 40, 130, [160, 120, 140])
    d.text((300, 122), title, font=F["lg"], fill=INK)
    for i in range(rows):
        y = 180 + i * 112
        d.rounded_rectangle((300, y, 1240, y + 100), 6, fill="#ffffff", outline=LINE)
        d.rounded_rectangle((312, y + 12, 400, y + 88), 4, fill=BLOCK)
        bars(d, 420, y + 22, [260, 180])
        d.rounded_rectangle((1080, y + 30, 1224, y + 70), 6, outline="#d1d5db")
        p.el(f"row:{i}", (300, y, 1240, y + 100))
    return p


PAGES = {
    "blank": page_blank,
    "home": page_home,
    "results": lambda: results_page(RELEVANCE, "Relevanz"),
    "results_scrolled": lambda: results_page(RELEVANCE, "Relevanz", offset=150),
    "results_sorted": lambda: results_page(BY_PRICE, "Preis aufsteigend"),
    "product": lambda: page_product(False),
    "product_specs": lambda: page_product(True),
    "cart": page_cart,
    "product_generic": lambda: page_product(False, named=False),
    "cart_generic": lambda: page_cart(named=False),
    "account": lambda: page_form("Lieferadresse", 4, "Speichern"),
    "checkout": lambda: page_form("Versand und Zahlung", 3, "Weiter zur Zahlung"),
    "orders": lambda: page_list("Meine Bestellungen", 4),
    "compare": lambda: page_list("Laptops vergleichen", 4),
}


def rel(box: Box) -> dict[str, float]:
    return {"x": round(box[0] / W, 4), "y": round(box[1] / H, 4), "w": round((box[2] - box[0]) / W, 4), "h": round((box[3] - box[1]) / H, 4)}


def center(box: Box) -> dict[str, float]:
    return {"x": round((box[0] + box[2]) / 2 / W, 4), "y": round((box[1] + box[3]) / 2 / H, 4)}


# --- timeline ------------------------------------------------------------------


def build_timeline(pages: dict[str, Page]) -> dict:
    """Steps back to back from t=0: LLM call, then its actions (as in the mockup timings)."""
    t = 0
    steps = []
    for i, step in enumerate(RUN["steps"]):
        start, llm_end = t, t + step["llmMs"]
        a = llm_end
        actions = []
        for action in step["actions"]:
            entry = {"startMs": a, "endMs": a + action["ms"]}
            key = action.get("target")
            if key:
                entry["target"] = center(pages[step["page"]].elements[key])
            actions.append(entry)
            a += action["ms"]
        steps.append({"startMs": start, "llmEndMs": llm_end, "endMs": a, "actions": actions, "screenshot": f"step-{i + 1:02d}.png"})
        t = a
    return {
        "runStartMs": 0,
        "runEndMs": t + TAIL_MS,
        "videoDurationMs": t + TAIL_MS,
        "steps": steps,
        "elements": {name: {key: rel(box) for key, box in page.elements.items()} for name, page in pages.items()},
    }


def main() -> None:
    if not shutil.which("ffmpeg"):
        sys.exit("ffmpeg not found on PATH")
    OUT.mkdir(parents=True, exist_ok=True)
    for old in OUT.glob("*.png"):
        old.unlink()
    pages = {name: make() for name, make in PAGES.items()}
    timeline = build_timeline(pages)

    for name, page in pages.items():
        page.img.save(OUT / f"page-{name}.png", optimize=True)
    for i, step in enumerate(RUN["steps"]):
        pages[step["page"]].img.save(OUT / f"step-{i + 1:02d}.png", optimize=True)

    # Page shown at time t: a step's page until its last action ends, then the next step's page.
    changes = []  # (ms, page)
    typing = []  # (startMs, endMs, text)
    for i, (step, ts) in enumerate(zip(RUN["steps"], timeline["steps"])):
        for action, ta in zip(step["actions"], ts["actions"]):
            if action["name"] == "type":
                typing.append((ta["startMs"], ta["endMs"], action["args"]["text"]))
        if i + 1 < len(RUN["steps"]):
            changes.append((ts["endMs"], RUN["steps"][i + 1]["page"]))

    total = timeline["videoDurationMs"]
    cmd = ["ffmpeg", "-y", "-loglevel", "error", "-f", "rawvideo", "-pix_fmt", "rgb24", "-s", f"{W}x{H}", "-r", str(FPS),
           # A keyframe every half second: seeking decodes at most 5 frames, so scrubbing stays smooth.
           "-i", "-", "-c:v", "libx264", "-preset", "slow", "-crf", "30", "-g", str(FPS // 2), "-pix_fmt", "yuv420p", "-movflags", "+faststart",
           str(OUT / "run.mp4")]
    proc = subprocess.Popen(cmd, stdin=subprocess.PIPE)
    assert proc.stdin
    for f in range(math.ceil(total / 1000 * FPS)):
        t = f * 1000 / FPS
        name = RUN["steps"][0]["page"]
        for ms, page in changes:
            if t >= ms:
                name = page
        frame = pages[name].img
        for start, end, text in typing:
            if start <= t < end and name == "home":
                frame = frame.copy()
                d = ImageDraw.Draw(frame)
                box = pages["home"].elements["search"]
                d.rounded_rectangle(box, 6, fill="#ffffff", outline="#2563eb", width=2)
                shown = text[: int(len(text) * min(1.0, (t - start) / ((end - start) * 0.8)))]
                d.text((212, 34), shown + "|", font=F["md"], fill=TEXT)
        proc.stdin.write(frame.tobytes())
    proc.stdin.close()
    if proc.wait() != 0:
        sys.exit("ffmpeg failed")

    (OUT / "timeline.json").write_text(json.dumps(timeline, indent=2, ensure_ascii=False) + "\n", encoding="utf-8")
    print(f"wrote {len(pages)} pages, {len(RUN['steps'])} step screenshots, run.mp4 ({total / 1000:.1f}s), timeline.json")


if __name__ == "__main__":
    main()
