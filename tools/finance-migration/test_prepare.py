"""Native encoder qualification and bounded metadata regressions; no personal data."""

import json
from pathlib import Path
import shutil
import struct
import subprocess
import tempfile
import unittest
import zlib

from image_metadata import inspect, inflate, MAX_METADATA
from test_convert import write_synthetic_bundle


def png():
    def chunk(kind, data):
        return struct.pack(">I", len(data)) + kind + data + struct.pack(">I", zlib.crc32(kind + data))
    return b"\x89PNG\r\n\x1a\n" + chunk(b"IHDR", struct.pack(">IIBBBBB", 2, 2, 8, 6, 0, 0, 0)) + chunk(b"IDAT", zlib.compress((b"\0" + bytes([30, 80, 120, 255]) * 2) * 2)) + chunk(b"IEND", b"")


class MetadataTests(unittest.TestCase):
    def test_geometry_and_container_bounds(self):
        self.assertEqual(inspect(png()), ((2, 2), {}))
        with self.assertRaises(ValueError):
            inspect(png()[:-1])
        with self.assertRaises(ValueError):
            inspect(b"RIFF" + b"\0" * 4 + b"WEBP")

    def test_metadata_decompression_is_bounded(self):
        self.assertEqual(inflate(zlib.compress(b"profile")), b"profile")
        with self.assertRaises(ValueError):
            inflate(zlib.compress(b"x" * (MAX_METADATA + 1)))

    @unittest.skipUnless(shutil.which("cwebp") and shutil.which("dwebp"), "native WebP tools not installed")
    def test_actual_preparation_conversion_and_lossless_pixels(self):
        with tempfile.TemporaryDirectory(prefix="finance-prepare-test-") as directory:
            root = Path(directory)
            bundle = write_synthetic_bundle(root / "bundle", native_prepare=True)
            evidence = json.loads((root / "bundle/evidence/preparation.json").read_bytes())
            self.assertEqual(len(evidence["files"]), 2)
            self.assertFalse(evidence["readabilityReviewed"])
            pdf = next(row for row in bundle["attachments"] if row["id"] == "attachment:pdf")
            self.assertEqual(pdf["file"], pdf["originalFile"])
            image = next(row for row in bundle["attachments"] if row["id"] == "attachment:receipt")
            if image["file"] != image["originalFile"]:
                decoded = subprocess.run([shutil.which("dwebp"), "-quiet", str(root / "bundle" / image["file"]), "-ppm", "-o", "-"], capture_output=True, check=True)
                self.assertEqual(decoded.stdout[-12:], bytes([30, 80, 120]) * 4)
            for file in bundle["files"]:
                self.assertEqual((root / "bundle" / file["path"]).stat().st_mode & 0o077, 0)
            self.assertEqual((root / "bundle").stat().st_mode & 0o077, 0)


if __name__ == "__main__":
    unittest.main()
