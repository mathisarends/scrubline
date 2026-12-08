"""Render the demo screenshots and screencast from demo/run.json.

Writes into demo/media/:
  library-step-NN.png      screenshot at the start of step NN in the main demo run
  library-page-<name>.png  screenshots for the smaller demo runs (demo/more-runs.json)
  library-run.mp4          screencast of the main run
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
INK, TEXT, MUTED = "#172928", "#334d49", "#5a706b"
LINE, PAGE, PAPER = "#d6e0d9", "#f0f5ef", "#ffffff"
ACCENT, ACCENT_BG = "#176453", "#d9eee3"

Box = tuple[int, int, int, int]

TITLE = "Mondatlas für Neugierige"
ENGLISH_TITLE = "The Moon by Night"
CATALOG = {
    ENGLISH_TITLE: ("Online verfügbar", "#343659"),
    "Krater und Meere": ("Vor Ort", "#56405e"),
    "Historischer Mondatlas": ("Vor Ort", "#635133"),
    TITLE: ("Online verfügbar", "#175e51"),
    "Der Mond im Fernglas": ("Vor Ort", "#3a5474"),
    "Wege zum Mond": ("Online verfügbar", "#714937"),
}
ONLINE = [title for title, (availability, _) in CATALOG.items() if availability == "Online verfügbar"]


class Page:
    def __init__(self, background: str = PAGE) -> None:
        self.img = Image.new("RGB", (W, H), background)
        self.d = ImageDraw.Draw(self.img)
        self.elements: dict[str, Box] = {}

    def el(self, key: str, box: Box) -> None:
        self.elements[key] = box


def button(p: Page, key: str, box: Box, label: str, active: bool = True) -> None:
    p.d.rounded_rectangle(box, 7, fill=ACCENT if active else PAPER, outline=ACCENT)
    x0, y0, x1, y1 = box
    p.d.text(((x0 + x1) / 2, (y0 + y1) / 2), label, font=F["mdb"], fill=PAPER if active else ACCENT, anchor="mm")
    p.el(key, box)


def header(p: Page, query: str = "") -> None:
    d = p.d
    d.rectangle((0, 0, W, 126), fill=PAPER)
    d.line((0, 126, W, 126), fill=LINE)
    d.text((40, 31), "Bibliothek Morgenstern", font=F["lg"], fill=INK)
    search = (424, 24, 952, 66)
    d.rounded_rectangle(search, 7, fill=PAGE, outline=LINE)
    d.text((440, 34), query or "Im Katalog suchen", font=F["md"], fill=TEXT)
    p.el("search", search)
    for x, key, label in [
        (40, "catalog", "Katalog"),
        (148, "reading-list", "Merkliste"),
        (270, "settings", "Einstellungen"),
        (430, "rooms", "Lernräume"),
        (570, "events", "Veranstaltungen"),
        (750, "branches", "Standorte"),
        (875, "help", "Hilfe"),
    ]:
        d.text((x, 93), label, font=F["mdb"], fill=ACCENT)
        p.el(key, (x - 4, 88, x + int(d.textlength(label, font=F["mdb"])) + 4, 118))


def cover(d: ImageDraw.ImageDraw, box: Box, color: str) -> None:
    x0, y0, x1, y1 = box
    d.rounded_rectangle(box, 8, fill=color)
    radius = min(x1 - x0, y1 - y0) * 0.27
    cx, cy = (x0 + x1) / 2, (y0 + y1) / 2
    d.ellipse((cx - radius, cy - radius, cx + radius, cy + radius), fill="#f3e7bc")
    for dx, dy, size in [(-0.49, -0.36, 0.25), (0.18, 0.36, 0.32), (0.35, -0.45, 0.18)]:
        x, y = cx + dx * radius, cy + dy * radius
        r = size * radius
        d.ellipse((x - r, y - r, x + r, y + r), fill="#caba98")
    for sx, sy in [(0.12, 0.22), (0.29, 0.69), (0.71, 0.19), (0.84, 0.61)]:
        x, y = x0 + sx * (x1 - x0), y0 + sy * (y1 - y0)
        d.ellipse((x - 2, y - 2, x + 2, y + 2), fill="#f3e7bc")


def page_blank() -> Page:
    return Page(background=PAPER)


def page_home() -> Page:
    p = Page()
    header(p)
    p.d.rounded_rectangle((40, 174, 1240, 590), 12, fill=ACCENT_BG)
    p.d.text((78, 275), "Entdecke den Katalog", font=F["xl"], fill=INK)
    p.d.text((78, 338), "Bücher, digitale Sammlungen und Lernangebote", font=F["md"], fill=TEXT)
    cover(p.d, (780, 205, 1205, 556), "#175e51")
    return p


def results_page(online_only: bool = False, offset: int = 0) -> Page:
    p = Page()
    titles = ONLINE if online_only else list(CATALOG)
    for i, title in enumerate(titles):
        col, row = i % 3, i // 3
        x, y = 40 + col * 402, 234 + row * 260 - offset
        availability, color = CATALOG[title]
        box = (x, y, x + 382, y + 240)
        p.d.rounded_rectangle(box, 8, fill=PAPER, outline=LINE)
        cover(p.d, (x + 12, y + 12, x + 370, y + 166), color)
        p.d.text((x + 18, y + 182), title, font=F["mdb"], fill=INK)
        p.d.text((x + 18, y + 210), availability, font=F["sm"], fill=TEXT)
        p.el(f"card:{title}", box)
    p.el("grid", (40, 234, 1240, 776))
    p.d.rectangle((0, 126, W, 222), fill=PAGE)
    p.d.text((40, 158), f"{len(titles)} Titel für „Mondatlas“", font=F["lg"], fill=INK)
    button(p, "online", (1000, 149, 1240, 194), "Online verfügbar", active=online_only)
    header(p, "Mondatlas")
    return p


def entry_page(title: str = TITLE, *, details: bool = False) -> Page:
    p = Page()
    d = p.d
    language = "Englisch" if title == ENGLISH_TITLE else "Deutsch"
    if details:
        d.text((40, 220), "Titeldaten", font=F["lg"], fill=INK)
        for i, (name, value) in enumerate([
            ("Sprache", language), ("Zielgruppe", "Einsteiger"), ("Zugang", "Online lesen"), ("Thema", "Mondbeobachtung"),
        ]):
            y = 278 + i * 58
            d.rectangle((40, y, 1240, y + 56), fill=PAPER, outline=LINE)
            d.text((64, y + 17), name, font=F["md"], fill=MUTED)
            d.text((380, y + 17), value, font=F["mdb"], fill=INK)
        d.text((40, 158), title, font=F["lg"], fill=INK)
        button(p, "save", (996, 143, 1240, 194), "Auf die Merkliste")
    else:
        cover(d, (40, 172, 490, 650), CATALOG[title][1])
        d.text((544, 180), title, font=F["xl"], fill=INK)
        d.text((544, 240), f"{language} · Einsteiger · Online verfügbar", font=F["mdb"], fill=TEXT)
        p.el("language", (541, 233, 544 + int(d.textlength(language, font=F["mdb"])) + 4, 267))
        d.text((544, 304), "Karten und Beobachtungstipps für klare Nächte.", font=F["md"], fill=TEXT)
        button(p, "save", (544, 372, 810, 423), "Auf die Merkliste")
        button(p, "read", (828, 372, 1060, 423), "Online lesen", active=False)
        for x, label in [(544, "Über den Titel"), (750, "Titeldaten")]:
            d.text((x, 490), label, font=F["mdb"], fill=ACCENT)
        d.line((544, 526, 1240, 526), fill=LINE)
        p.el("content", (544, 482, 1240, 660))
    header(p, "Mondatlas")
    return p


def reading_list_page(title: str = TITLE) -> Page:
    p = Page()
    header(p)
    p.d.text((40, 166), "Merkliste", font=F["xl"], fill=INK)
    p.d.rounded_rectangle((40, 240, 1240, 430), 10, fill=PAPER, outline=LINE)
    cover(p.d, (58, 258, 230, 412), CATALOG[title][1])
    p.d.text((258, 278), title, font=F["lg"], fill=INK)
    p.d.text((258, 334), "Online verfügbar", font=F["md"], fill=ACCENT)
    button(p, "remove", (1000, 303, 1208, 356), "Entfernen", active=False)
    return p


def settings_page(*, large: bool = False, saved: bool = False) -> Page:
    p = Page()
    header(p)
    p.d.text((40, 164), "Anzeigeeinstellungen", font=F["xl"], fill=INK)
    p.d.rounded_rectangle((40, 240, 1240, 482), 10, fill=PAPER, outline=LINE)
    p.d.text((68, 267), "Schriftgröße", font=F["lg"], fill=INK)
    button(p, "standard-text", (68, 319, 245, 374), "Standard", active=not large)
    button(p, "large-text", (266, 319, 443, 374), "Groß", active=large)
    button(p, "save", (68, 401, 245, 455), "Speichern")
    if saved:
        p.d.text((273, 417), "Einstellung gespeichert", font=F["mdb"], fill=ACCENT)
    return p


def index_page(title: str, key: str, rows: list[tuple[str, str]]) -> Page:
    p = Page()
    header(p)
    p.d.text((40, 164), title, font=F["xl"], fill=INK)
    for i, (heading, detail) in enumerate(rows):
        y = 230 + i * 94
        p.d.rounded_rectangle((40, y, 1240, y + 82), 8, fill=PAPER, outline=LINE)
        p.d.text((65, y + 15), heading, font=F["mdb"], fill=INK)
        p.d.text((65, y + 47), detail, font=F["md"], fill=TEXT)
    p.el(key, (40, 230, 1240, 230 + len(rows) * 94 - 12))
    return p


def room_page() -> Page:
    p = index_page("Lernräume", "room-list", [("Lesesaal", "Einzelplätze"), ("Gruppenraum", "Bis zu sechs Personen")])
    button(p, "room-help", (926, 164, 1240, 211), "Hinweise zur Vergabe", active=False)
    return p


PAGES = {
    "blank": page_blank,
    "home": page_home,
    "results": results_page,
    "results_scrolled": lambda: results_page(offset=138),
    "results_online": lambda: results_page(online_only=True),
    "entry": entry_page,
    "entry_details": lambda: entry_page(details=True),
    "reading_list": reading_list_page,
    "entry_english": lambda: entry_page(ENGLISH_TITLE),
    "reading_list_english": lambda: reading_list_page(ENGLISH_TITLE),
    "settings": settings_page,
    "settings_large": lambda: settings_page(large=True),
    "settings_saved": lambda: settings_page(large=True, saved=True),
    "rooms": room_page,
    "room_help": lambda: index_page("Raumvergabe", "policy", [("Gruppenräume", "Die Vergabe erfolgt vor Ort am Bibliotheksschalter.")]),
    "events": lambda: index_page("Veranstaltungen", "event-list", [
        ("Vorlesestunde", "Mittwoch, 16 Uhr · ohne Anmeldung"),
        ("Sternkarten-Werkstatt", "Samstag, 14 Uhr · Anmeldung erforderlich"),
    ]),
    "branches": lambda: index_page("Standorte und Öffnungszeiten", "branch-list", [
        ("Morgenstern", "Mo–Sa, 10–18 Uhr"),
        ("Lindenhof", "Mi–Sa, 10–18 Uhr · So, 11–15 Uhr"),
    ]),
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
        steps.append({"startMs": start, "llmEndMs": llm_end, "endMs": a, "actions": actions, "screenshot": f"library-step-{i + 1:02d}.png"})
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
        page.img.save(OUT / f"library-page-{name}.png", optimize=True)
    for i, step in enumerate(RUN["steps"]):
        pages[step["page"]].img.save(OUT / timeline["steps"][i]["screenshot"], optimize=True)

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
           str(OUT / "library-run.mp4")]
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
                d.text((box[0] + 16, box[1] + 10), shown + "|", font=F["md"], fill=TEXT)
        proc.stdin.write(frame.tobytes())
    proc.stdin.close()
    if proc.wait() != 0:
        sys.exit("ffmpeg failed")

    (OUT / "timeline.json").write_text(json.dumps(timeline, indent=2, ensure_ascii=False) + "\n", encoding="utf-8")
    print(f"wrote {len(pages)} pages, {len(RUN['steps'])} step screenshots, library-run.mp4 ({total / 1000:.1f}s), timeline.json")


if __name__ == "__main__":
    main()
