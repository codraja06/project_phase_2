"""Objective visual difference comparison for before/after repair evidence.

Uses only PIL, OpenCV and NumPy already required by the AI service. Results are
supporting evidence for human reviewers and NEVER prove that a civic issue is fixed.
"""
import io
import math
import cv2
import numpy as np
from PIL import Image, ImageOps
from app.image_signature import MAX_BYTES


def _load_rgb(data: bytes, size=(320, 320)) -> np.ndarray:
    if not data or len(data) > MAX_BYTES:
        raise ValueError("Image must be non-empty and at most 10 MB.")
    with Image.open(io.BytesIO(data)) as img:
        if img.format not in ("JPEG", "PNG", "WEBP") or img.width * img.height > 24_000_000:
            raise ValueError("Unsupported image type or dimensions.")
        transposed = ImageOps.exif_transpose(img).convert("RGB")
        resized = transposed.resize(size, Image.Resampling.BILINEAR)
        return np.asarray(resized, dtype=np.uint8)


def _histogram_correlation(img_a: np.ndarray, img_b: np.ndarray) -> float:
    sims = []
    for channel in range(3):
        hist_a = cv2.calcHist([img_a], [channel], None, [32], [0, 256])
        hist_b = cv2.calcHist([img_b], [channel], None, [32], [0, 256])
        cv2.normalize(hist_a, hist_a)
        cv2.normalize(hist_b, hist_b)
        corr = float(cv2.compareHist(hist_a, hist_b, cv2.HISTCMP_CORREL))
        if math.isfinite(corr):
            sims.append(max(-1.0, min(1.0, corr)))
    return sum(sims) / len(sims) if sims else 0.0


def compare_before_after(before_bytes: bytes, after_bytes: bytes) -> dict:
    before = _load_rgb(before_bytes)
    after = _load_rgb(after_bytes)

    gray_a = cv2.cvtColor(before, cv2.COLOR_RGB2GRAY)
    gray_b = cv2.cvtColor(after, cv2.COLOR_RGB2GRAY)

    # Mild Gaussian blur reduces camera sensor noise before pixel differencing.
    blur_a = cv2.GaussianBlur(gray_a, (5, 5), 0)
    blur_b = cv2.GaussianBlur(gray_b, (5, 5), 0)
    abs_diff = cv2.absdiff(blur_a, blur_b)

    mean_abs_diff = float(np.mean(abs_diff))
    # Pixels whose luminance shifted by >= 25/255 (~10%) are counted as changed.
    changed_ratio = float(np.mean(abs_diff >= 25))
    color_corr = _histogram_correlation(before, after)

    # Composite visual change indicator [0, 1] combining pixel shift and color shift.
    pixel_score = min(1.0, mean_abs_diff / 64.0)
    color_shift = max(0.0, min(1.0, (1.0 - color_corr) / 2.0))
    change_score = max(0.0, min(1.0, 0.7 * pixel_score + 0.3 * color_shift))

    if change_score < 0.12:
        summary = "Minimal visual difference detected. The scene appears largely unchanged or very similarly lit."
        level = "low"
    elif change_score < 0.35:
        summary = "Moderate visual difference detected. Camera angle, lighting, or partial repair may explain the change."
        level = "moderate"
    else:
        summary = "Substantial visual difference detected. This may indicate repair work or a different camera angle/lighting; human review is required."
        level = "high"

    return {
        "method": "visual-diff-v1",
        "validated": False,
        "changeLevel": level,
        "changeScore": round(change_score, 4),
        "changedRegionPercent": round(changed_ratio * 100.0, 2),
        "meanLuminanceDiff": round(mean_abs_diff, 2),
        "colorSimilarity": round(color_corr, 4),
        "summary": summary,
        "disclaimer": "Visual difference alone does not prove the civic issue was repaired. Authorized human review is required.",
    }
