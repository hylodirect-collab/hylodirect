#!/usr/bin/env python3
"""
HyloDirect Phase 1 Local SKU Image Pipeline (fetch + studio + review).

Zero production writes: operates strictly on local folders under scripts/catalog-images/.
All runs are resumable via scripts/catalog-images/manifest.json.

Subcommands:
  fetch   --input <export.json> [--limit N] [--resume]
  studio  [--limit N] [--resume]
  review  [--batch-size 50]
"""

from __future__ import annotations

import argparse
import csv
import html
import io
import json
import math
import os
import re
import sys
import time
from datetime import datetime, timezone
from pathlib import Path
from typing import Any

SCRIPT_DIR = Path(__file__).resolve().parent
RAW_DIR = SCRIPT_DIR / "raw"
CUTOUTS_DIR = SCRIPT_DIR / "cutouts"
STUDIO_DIR = SCRIPT_DIR / "studio"
REVIEW_DIR = SCRIPT_DIR / "review"
MANIFEST_PATH = SCRIPT_DIR / "manifest.json"
NOT_FOUND_CSV_PATH = SCRIPT_DIR / "not_found.csv"

CANVAS_SIZE = 1000
HERO_SCALE_RATIO = 0.76
BG_HEX = "#F7F7F5"
BG_RGB = (247, 247, 245)
MIN_IMAGE_WIDTH = 400
WEBP_QUALITY = 86
USER_AGENT = "HyloDirectCatalogPipeline/1.0 (+https://hylodirect.in; ops@hylodirect.in)"
REQUEST_TIMEOUT_S = 15
REQUEST_DELAY_S = 0.6
MAX_RETRIES = 3

OPEN_API_SOURCES = [
    ("open_food_facts", "https://world.openfoodfacts.org"),
    ("open_beauty_facts", "https://world.openbeautyfacts.org"),
    ("open_products_facts", "https://world.openproductsfacts.org"),
]

PRODUCT_FIELDS = (
    "code,product_name,brands,quantity,"
    "image_front_url,image_ingredients_url,image_nutrition_url"
)


def utc_now_iso() -> str:
    return datetime.now(timezone.utc).isoformat().replace("+00:00", "Z")


def safe_file_stem(item_id: str) -> str:
    cleaned = re.sub(r"[^A-Za-z0-9._-]+", "_", str(item_id).strip()).strip("._")
    return cleaned or "unknown_sku"


def csv_safe_cell(value: Any) -> str:
    text = str(value if value is not None else "")
    if re.match(r"^[=+\-@\t\r]", text):
        return "'" + text
    return text


def load_manifest() -> dict[str, Any]:
    if not MANIFEST_PATH.exists():
        return {"version": 1, "updatedAt": utc_now_iso(), "items": {}}
    with MANIFEST_PATH.open("r", encoding="utf-8") as fh:
        data = json.load(fh)
    if not isinstance(data, dict):
        return {"version": 1, "updatedAt": utc_now_iso(), "items": {}}
    data.setdefault("version", 1)
    data.setdefault("items", {})
    return data


def save_manifest(manifest: dict[str, Any]) -> None:
    SCRIPT_DIR.mkdir(parents=True, exist_ok=True)
    manifest["updatedAt"] = utc_now_iso()
    tmp_path = MANIFEST_PATH.with_suffix(".json.tmp")
    with tmp_path.open("w", encoding="utf-8") as fh:
        json.dump(manifest, fh, indent=2, ensure_ascii=False)
    tmp_path.replace(MANIFEST_PATH)


def write_not_found_csv(manifest: dict[str, Any]) -> None:
    fieldnames = [
        "masterItemId",
        "nameEn",
        "brand",
        "packSize",
        "barcode",
        "status",
        "lastSourceApi",
        "reason",
    ]
    rows: list[dict[str, str]] = []
    for item_id, entry in sorted(manifest.get("items", {}).items()):
        if entry.get("status") in {"not_found", "low_res"}:
            rows.append(
                {
                    "masterItemId": csv_safe_cell(item_id),
                    "nameEn": csv_safe_cell(entry.get("nameEn", "")),
                    "brand": csv_safe_cell(entry.get("brand", "")),
                    "packSize": csv_safe_cell(entry.get("packSize", "")),
                    "barcode": csv_safe_cell(entry.get("barcode", "")),
                    "status": csv_safe_cell(entry.get("status", "")),
                    "lastSourceApi": csv_safe_cell(entry.get("sourceApi", "")),
                    "reason": csv_safe_cell(entry.get("note", "")),
                }
            )
    SCRIPT_DIR.mkdir(parents=True, exist_ok=True)
    with NOT_FOUND_CSV_PATH.open("w", encoding="utf-8", newline="") as fh:
        writer = csv.DictWriter(fh, fieldnames=fieldnames)
        writer.writeheader()
        writer.writerows(rows)


def normalize_input_items(raw: Any) -> list[dict[str, str]]:
    if isinstance(raw, dict):
        if isinstance(raw.get("items"), list):
            source_list = raw["items"]
        elif isinstance(raw.get("master_items"), list):
            source_list = raw["master_items"]
        else:
            raise ValueError(
                "Unsupported JSON object shape: expected top-level 'items' or 'master_items' array."
            )
    elif isinstance(raw, list):
        source_list = raw
    else:
        raise ValueError("Input JSON must be an object with 'items' or a flat array of SKUs.")

    normalized: list[dict[str, str]] = []
    for row in source_list:
        if not isinstance(row, dict):
            continue
        item_id = str(row.get("masterItemId") or row.get("id") or "").strip()
        if not item_id:
            continue
        name_field = row.get("name")
        if isinstance(name_field, dict):
            name_en = str(name_field.get("en") or "").strip()
        else:
            name_en = str(row.get("nameEn") or name_field or "").strip()
        normalized.append(
            {
                "id": item_id,
                "nameEn": name_en,
                "brand": str(row.get("brand") or "").strip(),
                "packSize": str(row.get("packSize") or row.get("unit") or "").strip(),
                "categoryId": str(row.get("categoryId") or "").strip(),
                "barcode": re.sub(r"\D+", "", str(row.get("barcode") or "")),
                "currentImageUrl": str(
                    row.get("currentImageUrl") or row.get("imageUrl") or ""
                ).strip(),
            }
        )
    return normalized


def infer_extension(content_type: str, url: str) -> str:
    ct = (content_type or "").lower()
    if "webp" in ct:
        return ".webp"
    if "png" in ct:
        return ".png"
    if "jpeg" in ct or "jpg" in ct:
        return ".jpg"
    lower_url = url.lower().split("?", 1)[0]
    for ext in (".webp", ".png", ".jpg", ".jpeg"):
        if lower_url.endswith(ext):
            return ".jpg" if ext == ".jpeg" else ext
    return ".jpg"


def polite_get(session: Any, url: str, *, params: dict[str, Any] | None = None, stream: bool = False) -> Any:
    import requests  # lazy import so --help / review require stdlib only

    last_err: Exception | None = None
    for attempt in range(1, MAX_RETRIES + 1):
        try:
            resp = session.get(url, params=params, timeout=REQUEST_TIMEOUT_S, stream=stream)
            if resp.status_code in {403, 404}:
                return None
            if resp.status_code in {429, 500, 502, 503, 504}:
                wait = min(8.0, (2 ** (attempt - 1)) * 1.2)
                time.sleep(wait)
                continue
            resp.raise_for_status()
            return resp
        except requests.RequestException as exc:
            last_err = exc
            time.sleep(min(8.0, (2 ** (attempt - 1)) * 1.2))
    if last_err is not None:
        print(f"  [warn] Request failed after {MAX_RETRIES} attempts: {url} ({last_err})")
    return None


def score_search_candidate(item: dict[str, str], candidate: dict[str, Any]) -> int:
    if not candidate.get("image_front_url"):
        return -1
    score = 0
    cand_text = " ".join(
        [
            str(candidate.get("brands") or ""),
            str(candidate.get("product_name") or ""),
            str(candidate.get("quantity") or ""),
        ]
    ).lower()
    cand_tokens = set(re.findall(r"[a-z0-9]+", cand_text))
    brand_tokens = set(re.findall(r"[a-z0-9]+", item["brand"].lower()))
    name_tokens = [t for t in re.findall(r"[a-z0-9]+", item["nameEn"].lower()) if len(t) >= 3]
    pack_compact = re.sub(r"[^a-z0-9]+", "", item["packSize"].lower())

    if brand_tokens and brand_tokens.issubset(cand_tokens):
        score += 30
    overlap = sum(1 for t in name_tokens if t in cand_tokens)
    score += overlap * 10
    if pack_compact and pack_compact in re.sub(r"[^a-z0-9]+", "", str(candidate.get("quantity") or "").lower()):
        score += 20
    if candidate.get("image_ingredients_url") or candidate.get("image_nutrition_url"):
        score += 5
    return score


def lookup_open_apis(session: Any, item: dict[str, str]) -> tuple[str | None, dict[str, Any] | None, str]:
    barcode = item["barcode"]
    query_parts = [p for p in (item["brand"], item["nameEn"], item["packSize"]) if p]
    search_terms = " ".join(query_parts).strip()

    # Pass 1: exact GS1 barcode match across all 3 open databases
    if barcode and len(barcode) in {8, 12, 13, 14}:
        for api_name, base_url in OPEN_API_SOURCES:
            url = f"{base_url}/api/v2/product/{barcode}.json"
            resp = polite_get(session, url, params={"fields": PRODUCT_FIELDS})
            time.sleep(REQUEST_DELAY_S)
            if not resp:
                continue
            payload = resp.json()
            product = payload.get("product") if payload.get("status") == 1 else None
            if product and product.get("image_front_url"):
                return api_name, product, "barcode"

    # Pass 2: brand + name + pack size fallback search
    if search_terms:
        for api_name, base_url in OPEN_API_SOURCES:
            url = f"{base_url}/cgi/search.pl"
            resp = polite_get(
                session,
                url,
                params={
                    "search_terms": search_terms,
                    "search_simple": 1,
                    "action": "process",
                    "json": 1,
                    "page_size": 5,
                    "fields": PRODUCT_FIELDS,
                },
            )
            time.sleep(REQUEST_DELAY_S)
            if not resp:
                continue
            products = resp.json().get("products") or []
            ranked = sorted(
                ((score_search_candidate(item, p), p) for p in products if isinstance(p, dict)),
                key=lambda pair: pair[0],
                reverse=True,
            )
            if ranked and ranked[0][0] >= 25:
                return api_name, ranked[0][1], "search"

    return None, None, "none"


def upgrade_open_facts_url(url: str) -> str:
    """Rewrite Open Food/Beauty/Products Facts thumbnail suffixes to .full.jpg."""
    base, sep, query = url.partition("?")
    upgraded = re.sub(r"\.(?:100|200|400)\.jpg$", ".full.jpg", base, flags=re.IGNORECASE)
    return f"{upgraded}{sep}{query}" if sep else upgraded


def download_image_bytes(session: Any, url: str) -> tuple[bytes, str] | tuple[None, None]:
    upgraded = upgrade_open_facts_url(url)
    resp = polite_get(session, upgraded)
    if (not resp or not resp.content) and upgraded != url:
        resp = polite_get(session, url)
    if not resp or not resp.content:
        return None, None
    return resp.content, resp.headers.get("content-type", "")


def cmd_fetch(args: argparse.Namespace) -> int:
    try:
        import requests
        from PIL import Image
    except ImportError as exc:
        print(
            f"[fetch] Missing required package ({exc}). Install with:\n"
            f"  python -m pip install -r scripts/catalog-images/requirements.txt",
            file=sys.stderr,
        )
        return 1

    input_path = Path(args.input).resolve()
    if not input_path.exists():
        print(f"[fetch] Input file not found: {input_path}", file=sys.stderr)
        return 1

    with input_path.open("r", encoding="utf-8") as fh:
        items = normalize_input_items(json.load(fh))

    RAW_DIR.mkdir(parents=True, exist_ok=True)
    manifest = load_manifest()
    manifest_items = manifest["items"]

    session = requests.Session()
    session.headers.update({"User-Agent": USER_AGENT, "Accept": "application/json,image/*"})

    processed = 0
    counts = {"fetched": 0, "skipped_cloudinary": 0, "low_res": 0, "not_found": 0, "resumed_skip": 0}

    min_size = max(1, int(args.min_size))
    retry_low_res = bool(args.retry_low_res)

    for item in items:
        item_id = item["id"]
        existing = manifest_items.get(item_id)

        if retry_low_res:
            if not existing or existing.get("status") != "low_res":
                counts["resumed_skip"] += 1
                continue

        if "res.cloudinary.com" in item["currentImageUrl"]:
            manifest_items[item_id] = {
                **(existing or {}),
                **item,
                "status": "skipped_cloudinary",
                "note": "Already has a verified Cloudinary URL.",
                "updatedAt": utc_now_iso(),
            }
            counts["skipped_cloudinary"] += 1
            save_manifest(manifest)
            continue

        if not retry_low_res and args.resume and existing and existing.get("status") in {
            "fetched",
            "skipped_cloudinary",
            "not_found",
            "low_res",
        }:
            counts["resumed_skip"] += 1
            continue

        if args.limit is not None and processed >= args.limit:
            break

        processed += 1
        print(f"[fetch] ({processed}) {item_id} | {item['brand']} {item['nameEn']} {item['packSize']}")

        api_name, product, match_mode = lookup_open_apis(session, item)
        if not product or not api_name:
            manifest_items[item_id] = {
                **item,
                "status": "not_found",
                "sourceApi": "",
                "matchMode": "none",
                "note": "No matching product with front image on Open Food/Beauty/Products Facts.",
                "updatedAt": utc_now_iso(),
            }
            counts["not_found"] += 1
            save_manifest(manifest)
            continue

        front_url = str(product.get("image_front_url") or "").strip()
        back_url = str(
            product.get("image_ingredients_url") or product.get("image_nutrition_url") or ""
        ).strip()

        front_bytes, front_ct = download_image_bytes(session, front_url)
        if not front_bytes:
            manifest_items[item_id] = {
                **item,
                "status": "not_found",
                "sourceApi": api_name,
                "matchMode": match_mode,
                "note": "Front image URL failed to download.",
                "updatedAt": utc_now_iso(),
            }
            counts["not_found"] += 1
            save_manifest(manifest)
            continue

        try:
            with Image.open(io.BytesIO(front_bytes)) as img:
                front_w, front_h = img.size
        except Exception as exc:
            manifest_items[item_id] = {
                **item,
                "status": "not_found",
                "sourceApi": api_name,
                "matchMode": match_mode,
                "note": f"Invalid front image bytes: {exc}",
                "updatedAt": utc_now_iso(),
            }
            counts["not_found"] += 1
            save_manifest(manifest)
            continue

        if max(front_w, front_h) < min_size:
            manifest_items[item_id] = {
                **item,
                "status": "low_res",
                "sourceApi": api_name,
                "matchMode": match_mode,
                "dimensions": {"front": [front_w, front_h]},
                "note": f"Front image max dimension smaller than {min_size}px ({front_w}x{front_h}).",
                "updatedAt": utc_now_iso(),
            }
            counts["low_res"] += 1
            save_manifest(manifest)
            continue

        stem = safe_file_stem(item_id)
        front_ext = infer_extension(front_ct or "", front_url)
        front_path = RAW_DIR / f"{stem}_front{front_ext}"
        front_path.write_bytes(front_bytes)

        back_rel = ""
        back_dims: list[int] | None = None
        if back_url:
            back_bytes, back_ct = download_image_bytes(session, back_url)
            if back_bytes:
                try:
                    with Image.open(io.BytesIO(back_bytes)) as b_img:
                        bw, bh = b_img.size
                    if max(bw, bh) >= min_size:
                        back_ext = infer_extension(back_ct or "", back_url)
                        back_path = RAW_DIR / f"{stem}_back{back_ext}"
                        back_path.write_bytes(back_bytes)
                        back_rel = back_path.relative_to(SCRIPT_DIR).as_posix()
                        back_dims = [bw, bh]
                except Exception:
                    pass

        dims: dict[str, list[int]] = {"front": [front_w, front_h]}
        if back_dims:
            dims["back"] = back_dims

        manifest_items[item_id] = {
            **item,
            "status": "fetched",
            "sourceApi": api_name,
            "matchMode": match_mode,
            "dimensions": dims,
            "rawFrontPath": front_path.relative_to(SCRIPT_DIR).as_posix(),
            "rawBackPath": back_rel,
            "note": "",
            "updatedAt": utc_now_iso(),
        }
        counts["fetched"] += 1
        save_manifest(manifest)

    write_not_found_csv(manifest)
    print(f"[fetch] Done: {json.dumps(counts)}")
    print(f"[fetch] Manifest: {MANIFEST_PATH}")
    print(f"[fetch] Unmatched CSV: {NOT_FOUND_CSV_PATH}")
    return 0


def trim_alpha_margin(rgba_img: Any, threshold: int = 12) -> Any:
    alpha = rgba_img.split()[-1]
    mask = alpha.point(lambda p: 255 if p > threshold else 0)
    bbox = mask.getbbox()
    return rgba_img.crop(bbox) if bbox else rgba_img


def trim_uniform_border(rgb_img: Any, tolerance: int = 14) -> Any:
    from PIL import Image, ImageChops

    # Sample corner pixel as border background reference
    w, h = rgb_img.size
    if w < 10 or h < 10:
        return rgb_img
    corners = [
        rgb_img.getpixel((0, 0)),
        rgb_img.getpixel((w - 1, 0)),
        rgb_img.getpixel((0, h - 1)),
        rgb_img.getpixel((w - 1, h - 1)),
    ]
    avg_bg = tuple(int(sum(c[i] for c in corners) / 4) for i in range(3))
    bg = Image.new("RGB", rgb_img.size, avg_bg)
    diff = ImageChops.difference(rgb_img, bg).convert("L")
    mask = diff.point(lambda p: 255 if p > tolerance else 0)
    bbox = mask.getbbox()
    if not bbox:
        return rgb_img
    # Keep a tiny breathing margin so edge FSSAI/ingredient text is never clipped
    pad = 8
    left = max(0, bbox[0] - pad)
    top = max(0, bbox[1] - pad)
    right = min(w, bbox[2] + pad)
    bottom = min(h, bbox[3] + pad)
    return rgb_img.crop((left, top, right, bottom))


def render_hero_studio(cutout_rgba: Any) -> Any:
    from PIL import Image, ImageDraw, ImageFilter

    trimmed = trim_alpha_margin(cutout_rgba)
    tw, th = trimmed.size
    max_dim = int(CANVAS_SIZE * HERO_SCALE_RATIO)
    scale = min(max_dim / max(1, tw), max_dim / max(1, th))
    new_w = max(1, int(round(tw * scale)))
    new_h = max(1, int(round(th * scale)))
    resized = trimmed.resize((new_w, new_h), Image.Resampling.LANCZOS)

    canvas = Image.new("RGBA", (CANVAS_SIZE, CANVAS_SIZE), (*BG_RGB, 255))
    paste_x = (CANVAS_SIZE - new_w) // 2
    paste_y = (CANVAS_SIZE - new_h) // 2

    # Subtle blurred elliptical contact shadow beneath the product base
    shadow_layer = Image.new("RGBA", (CANVAS_SIZE, CANVAS_SIZE), (0, 0, 0, 0))
    draw = ImageDraw.Draw(shadow_layer)
    shadow_w = int(max(80, new_w * 0.72))
    shadow_h = int(max(20, min(48, new_h * 0.065)))
    sx0 = (CANVAS_SIZE - shadow_w) // 2
    sy0 = min(CANVAS_SIZE - shadow_h - 10, paste_y + new_h - int(shadow_h * 0.42))
    draw.ellipse((sx0, sy0, sx0 + shadow_w, sy0 + shadow_h), fill=(25, 28, 34, 62))
    shadow_blurred = shadow_layer.filter(ImageFilter.GaussianBlur(radius=14))

    canvas = Image.alpha_composite(canvas, shadow_blurred)
    canvas.paste(resized, (paste_x, paste_y), resized)
    return canvas.convert("RGB")


def render_back_label_studio(raw_img: Any) -> Any:
    from PIL import Image

    rgb = raw_img.convert("RGB")
    trimmed = trim_uniform_border(rgb)
    tw, th = trimmed.size
    max_dim = int(CANVAS_SIZE * 0.90)
    scale = min(max_dim / max(1, tw), max_dim / max(1, th))
    new_w = max(1, int(round(tw * scale)))
    new_h = max(1, int(round(th * scale)))
    resized = trimmed.resize((new_w, new_h), Image.Resampling.LANCZOS)

    canvas = Image.new("RGB", (CANVAS_SIZE, CANVAS_SIZE), BG_RGB)
    paste_x = (CANVAS_SIZE - new_w) // 2
    paste_y = (CANVAS_SIZE - new_h) // 2
    canvas.paste(resized, (paste_x, paste_y))
    return canvas


def cmd_studio(args: argparse.Namespace) -> int:
    try:
        from PIL import Image
        from rembg import new_session, remove
    except ImportError as exc:
        print(
            f"[studio] Missing required package ({exc}). Install with:\n"
            f"  python -m pip install -r scripts/catalog-images/requirements.txt",
            file=sys.stderr,
        )
        return 1

    CUTOUTS_DIR.mkdir(parents=True, exist_ok=True)
    STUDIO_DIR.mkdir(parents=True, exist_ok=True)
    manifest = load_manifest()
    manifest_items = manifest["items"]

    rembg_session = new_session()
    processed = 0
    done = 0
    skipped = 0
    failed = 0

    for item_id, entry in sorted(manifest_items.items()):
        if entry.get("status") != "fetched":
            continue

        hero_rel = entry.get("heroPath", "")
        if args.resume and entry.get("studioStatus") == "done" and hero_rel:
            if (SCRIPT_DIR / hero_rel).exists():
                skipped += 1
                continue

        if args.limit is not None and processed >= args.limit:
            break

        processed += 1
        stem = safe_file_stem(item_id)
        raw_front_rel = entry.get("rawFrontPath", "")
        raw_front_path = SCRIPT_DIR / raw_front_rel
        if not raw_front_rel or not raw_front_path.exists():
            entry["studioStatus"] = "error"
            entry["note"] = "Missing raw front image file."
            failed += 1
            save_manifest(manifest)
            continue

        print(f"[studio] ({processed}) {item_id}")
        try:
            raw_bytes = raw_front_path.read_bytes()
            cutout_bytes = remove(raw_bytes, session=rembg_session)
            cutout_path = CUTOUTS_DIR / f"{stem}_front.png"
            cutout_path.write_bytes(cutout_bytes)

            with Image.open(io.BytesIO(cutout_bytes)) as cutout_img:
                hero_rgb = render_hero_studio(cutout_img.convert("RGBA"))
            hero_path = STUDIO_DIR / f"{stem}_1_hero.webp"
            hero_rgb.save(hero_path, format="WEBP", quality=WEBP_QUALITY, method=6)

            back_out_rel = ""
            raw_back_rel = entry.get("rawBackPath", "")
            if raw_back_rel and (SCRIPT_DIR / raw_back_rel).exists():
                with Image.open(SCRIPT_DIR / raw_back_rel) as back_img:
                    back_rgb = render_back_label_studio(back_img)
                back_path = STUDIO_DIR / f"{stem}_2_back.webp"
                back_rgb.save(back_path, format="WEBP", quality=WEBP_QUALITY, method=6)
                back_out_rel = back_path.relative_to(SCRIPT_DIR).as_posix()

            entry["cutoutPath"] = cutout_path.relative_to(SCRIPT_DIR).as_posix()
            entry["heroPath"] = hero_path.relative_to(SCRIPT_DIR).as_posix()
            entry["backPath"] = back_out_rel
            entry["studioDimensions"] = [CANVAS_SIZE, CANVAS_SIZE]
            entry["studioStatus"] = "done"
            entry["updatedAt"] = utc_now_iso()
            done += 1
        except Exception as exc:
            entry["studioStatus"] = "error"
            entry["note"] = f"Studio processing failed: {exc}"
            failed += 1

        save_manifest(manifest)

    print(f"[studio] Done: processed={processed}, ok={done}, skipped={skipped}, failed={failed}")
    return 0 if failed == 0 else 1


def build_review_html(batch_num: int, total_batches: int, entries: list[tuple[str, dict[str, Any]]]) -> str:
    rows_html: list[str] = []
    payload_items: list[dict[str, Any]] = []

    for item_id, entry in entries:
        esc_id = html.escape(item_id)
        esc_name = html.escape(entry.get("nameEn") or item_id)
        esc_brand = html.escape(entry.get("brand") or "-")
        esc_barcode = html.escape(entry.get("barcode") or "-")
        esc_pack = html.escape(entry.get("packSize") or "-")
        esc_api = html.escape(entry.get("sourceApi") or "-")
        esc_match = html.escape(entry.get("matchMode") or "-")

        raw_front = f"../{entry['rawFrontPath']}" if entry.get("rawFrontPath") else ""
        hero_img = f"../{entry['heroPath']}" if entry.get("heroPath") else ""
        back_img = f"../{entry['backPath']}" if entry.get("backPath") else ""

        back_html = (
            f'<img src="{html.escape(back_img)}" alt="Back label" class="thumb">'
            if back_img
            else '<span class="muted">No Slot 2</span>'
        )
        rows_html.append(
            f"""
            <tr data-id="{esc_id}">
              <td>
                <label class="chk"><input type="checkbox" class="approve" data-id="{esc_id}" checked> Approve</label>
                <label class="chk rej"><input type="checkbox" class="reject" data-id="{esc_id}"> Reject</label>
              </td>
              <td><img src="{html.escape(raw_front)}" alt="Before" class="thumb"></td>
              <td class="after-cell">
                <img src="{html.escape(hero_img)}" alt="Studio Hero" class="thumb hero">
                {back_html}
              </td>
              <td>
                <strong>{esc_name}</strong>
                <div class="meta">ID: <code>{esc_id}</code></div>
                <div class="meta">Brand: {esc_brand}</div>
              </td>
              <td><code>{esc_barcode}</code></td>
              <td>{esc_pack}</td>
              <td>{esc_api}<div class="meta">match: {esc_match}</div></td>
            </tr>
            """
        )
        payload_items.append(
            {
                "masterItemId": item_id,
                "nameEn": entry.get("nameEn", ""),
                "brand": entry.get("brand", ""),
                "barcode": entry.get("barcode", ""),
                "packSize": entry.get("packSize", ""),
                "sourceApi": entry.get("sourceApi", ""),
                "cloudinaryFolder": f"hylodirect/master-catalog/{item_id}",
                "heroPath": entry.get("heroPath", ""),
                "backPath": entry.get("backPath", ""),
            }
        )

    embedded_json = json.dumps(payload_items, ensure_ascii=False).replace("</", "<\\/")
    return f"""<!doctype html>
<html lang="en">
<head>
  <meta charset="utf-8">
  <title>HyloDirect SKU Image Review — Batch {batch_num:02d}/{total_batches:02d}</title>
  <style>
    body {{ font-family: system-ui, -apple-system, sans-serif; margin: 0; background: #F4F5F7; color: #111827; }}
    header {{ position: sticky; top: 0; z-index: 10; background: #1E3A8A; color: #fff; padding: 12px 20px; display: flex; flex-wrap: wrap; gap: 12px; align-items: center; justify-content: space-between; }}
    header h1 {{ margin: 0; font-size: 16px; }}
    .actions button {{ margin-left: 8px; padding: 8px 14px; border: 0; border-radius: 6px; font-weight: 600; cursor: pointer; }}
    .btn-primary {{ background: #10B981; color: #fff; }}
    .btn-sec {{ background: #E5E7EB; color: #111827; }}
    main {{ padding: 16px 20px; }}
    table {{ width: 100%; border-collapse: collapse; background: #fff; border-radius: 8px; overflow: hidden; box-shadow: 0 1px 3px rgba(0,0,0,.08); }}
    th, td {{ border-bottom: 1px solid #E5E7EB; padding: 10px 12px; text-align: left; vertical-align: middle; font-size: 13px; }}
    th {{ background: #EEF2FF; font-size: 12px; text-transform: uppercase; letter-spacing: .04em; color: #1E3A8A; }}
    .thumb {{ width: 128px; height: 128px; object-fit: contain; background: {BG_HEX}; border: 1px solid #E5E7EB; border-radius: 6px; }}
    .after-cell {{ white-space: nowrap; }}
    .chk {{ display: block; margin: 4px 0; cursor: pointer; font-weight: 600; color: #047857; }}
    .chk.rej {{ color: #B91C1C; }}
    .meta {{ color: #6B7280; font-size: 11px; margin-top: 2px; }}
    .muted {{ color: #9CA3AF; font-size: 12px; margin-left: 8px; }}
    tr.rejected {{ background: #FEF2F2; opacity: 0.78; }}
  </style>
</head>
<body>
  <header>
    <h1>HyloDirect Studio Review — Batch {batch_num:02d}/{total_batches:02d} ({len(entries)} SKUs)</h1>
    <div class="actions">
      <button class="btn-sec" id="approveAll">Approve All</button>
      <button class="btn-sec" id="clearAll">Reject All</button>
      <button class="btn-primary" id="exportBtn">Export approved.json</button>
    </div>
  </header>
  <main>
    <table>
      <thead>
        <tr>
          <th>Decision</th>
          <th>Before (Raw)</th>
          <th>Studio After (1000×1000 #F7F7F5)</th>
          <th>Name</th>
          <th>Barcode</th>
          <th>Pack Size</th>
          <th>Source API</th>
        </tr>
      </thead>
      <tbody>
        {"".join(rows_html)}
      </tbody>
    </table>
  </main>
  <script>
    const ITEMS = {embedded_json};
    const STORAGE_KEY = "hylo_img_review_batch_{batch_num:02d}";
    const state = JSON.parse(localStorage.getItem(STORAGE_KEY) || "{{}}");

    function syncRow(id, approved) {{
      const tr = document.querySelector(`tr[data-id="${{CSS.escape(id)}}"]`);
      const a = document.querySelector(`.approve[data-id="${{CSS.escape(id)}}"]`);
      const r = document.querySelector(`.reject[data-id="${{CSS.escape(id)}}"]`);
      if (a) a.checked = approved;
      if (r) r.checked = !approved;
      if (tr) tr.classList.toggle("rejected", !approved);
      state[id] = approved;
      localStorage.setItem(STORAGE_KEY, JSON.stringify(state));
    }}

    ITEMS.forEach(item => {{
      const initial = Object.prototype.hasOwnProperty.call(state, item.masterItemId) ? Boolean(state[item.masterItemId]) : true;
      syncRow(item.masterItemId, initial);
    }});

    document.querySelectorAll(".approve").forEach(el => {{
      el.addEventListener("change", () => syncRow(el.dataset.id, el.checked));
    }});
    document.querySelectorAll(".reject").forEach(el => {{
      el.addEventListener("change", () => syncRow(el.dataset.id, !el.checked));
    }});
    document.getElementById("approveAll").addEventListener("click", () => ITEMS.forEach(i => syncRow(i.masterItemId, true)));
    document.getElementById("clearAll").addEventListener("click", () => ITEMS.forEach(i => syncRow(i.masterItemId, false)));

    document.getElementById("exportBtn").addEventListener("click", () => {{
      const approved = ITEMS.filter(i => Boolean(state[i.masterItemId]));
      const payload = {{
        generatedAt: new Date().toISOString(),
        batch: {batch_num},
        cloudinaryPrefix: "hylodirect/master-catalog",
        count: approved.length,
        items: approved
      }};
      const blob = new Blob([JSON.stringify(payload, null, 2)], {{ type: "application/json" }});
      const url = URL.createObjectURL(blob);
      const a = document.createElement("a");
      a.href = url;
      a.download = "approved.json";
      a.click();
      URL.revokeObjectURL(url);
    }});
  </script>
</body>
</html>
"""


def cmd_review(args: argparse.Namespace) -> int:
    REVIEW_DIR.mkdir(parents=True, exist_ok=True)
    manifest = load_manifest()
    ready = [
        (item_id, entry)
        for item_id, entry in sorted(manifest.get("items", {}).items())
        if entry.get("studioStatus") == "done" and entry.get("heroPath")
    ]
    if not ready:
        print("[review] No studio-processed SKUs found in manifest.json.")
        return 0

    batch_size = max(1, int(args.batch_size))
    total_batches = math.ceil(len(ready) / batch_size)
    for idx in range(total_batches):
        chunk = ready[idx * batch_size : (idx + 1) * batch_size]
        batch_num = idx + 1
        out_path = REVIEW_DIR / f"batch_{batch_num:02d}.html"
        out_path.write_text(build_review_html(batch_num, total_batches, chunk), encoding="utf-8")
        print(f"[review] Wrote {out_path} ({len(chunk)} SKUs)")
    return 0


def build_parser() -> argparse.ArgumentParser:
    parser = argparse.ArgumentParser(
        prog="pipeline.py",
        description="HyloDirect Phase 1 Local SKU Image Pipeline (fetch -> studio -> review). Zero production writes.",
    )
    sub = parser.add_subparsers(dest="command", required=True)

    p_fetch = sub.add_parser("fetch", help="Fetch raw front/back images from Open Food/Beauty/Products Facts.")
    p_fetch.add_argument("--input", required=True, help="Path to catalog export JSON (e.g. missing-images-phase2.json).")
    p_fetch.add_argument("--limit", type=int, default=None, help="Max SKUs to fetch in this run.")
    p_fetch.add_argument("--resume", action="store_true", help="Skip SKUs already recorded in manifest.json.")
    p_fetch.add_argument("--retry-low-res", action="store_true", help="Re-attempt only manifest entries currently marked low_res.")
    p_fetch.add_argument("--min-size", type=int, default=MIN_IMAGE_WIDTH, help="Minimum max(width, height) in px (default: 400).")
    p_fetch.set_defaults(func=cmd_fetch)

    p_studio = sub.add_parser("studio", help="Render 1000x1000 #F7F7F5 hero/back studio WebPs locally.")
    p_studio.add_argument("--limit", type=int, default=None, help="Max SKUs to process in this run.")
    p_studio.add_argument("--resume", action="store_true", help="Skip SKUs already studio-processed.")
    p_studio.set_defaults(func=cmd_studio)

    p_review = sub.add_parser("review", help="Generate static HTML contact sheets for human approval.")
    p_review.add_argument("--batch-size", type=int, default=50, help="SKUs per HTML contact sheet (default: 50).")
    p_review.set_defaults(func=cmd_review)

    return parser


def main(argv: list[str] | None = None) -> int:
    parser = build_parser()
    args = parser.parse_args(argv)
    return int(args.func(args))


if __name__ == "__main__":
    raise SystemExit(main())
