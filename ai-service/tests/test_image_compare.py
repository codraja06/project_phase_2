import io
import numpy as np
from PIL import Image
import pytest
from app.image_compare import compare_before_after


def _png_bytes(array: np.ndarray) -> bytes:
    buf = io.BytesIO()
    Image.fromarray(array, mode="RGB").save(buf, format="PNG")
    return buf.getvalue()


def test_identical_images_show_low_change():
    img = np.full((120, 120, 3), 120, dtype=np.uint8)
    data = _png_bytes(img)
    result = compare_before_after(data, data)
    assert result["method"] == "visual-diff-v1"
    assert result["validated"] is False
    assert result["changeLevel"] == "low"
    assert result["changedRegionPercent"] == 0.0
    assert result["colorSimilarity"] == pytest.approx(1.0, abs=0.01)


def test_different_images_show_high_change():
    before = np.full((120, 120, 3), 25, dtype=np.uint8)
    after = np.full((120, 120, 3), 220, dtype=np.uint8)
    result = compare_before_after(_png_bytes(before), _png_bytes(after))
    assert result["changeLevel"] == "high"
    assert result["changedRegionPercent"] > 90.0
    assert result["changeScore"] > 0.35


def test_invalid_bytes_raise_value_error():
    with pytest.raises(ValueError):
        compare_before_after(b"", b"not-an-image")
