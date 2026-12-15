"""Native encoder qualification and bounded metadata regressions; no personal data."""

import json
import base64
import shutil
import struct
import subprocess
import unittest
import zlib

from image_metadata import inspect, inflate, MAX_METADATA
from test_convert import native_fixture, open_backup
import convert
import prepare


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
        with native_fixture() as (source, _, output, _):
            prepared = source.parent / "native-prepared"
            prepare.prepare(source, prepared)
            evidence = json.loads((prepared / "manifest.json").read_bytes())
            self.assertEqual(len(evidence["files"]), 2)
            self.assertFalse(evidence["readabilityReviewed"])
            convert.convert(source, prepared, output, {"selected": "cash"})
            payload = open_backup(output)
            self.assertEqual(len(payload["attachments"]), 2)
            for row in evidence["files"]:
                receipt = next(file for file in payload["attachments"] if file["sha256"] == row["sha256"])
                self.assertEqual(base64.b64decode(receipt["data"]), (prepared / row["file"]).read_bytes())
                if row["mimeType"] == "image/webp":
                    decoded = subprocess.run([shutil.which("dwebp"), "-quiet", str(prepared / row["file"]), "-ppm", "-o", "-"], capture_output=True, check=True)
                    self.assertEqual(decoded.stdout[-12:], bytes([30, 80, 120]) * 4)
            self.assertEqual(output.stat().st_mode & 0o077, 0)



if __name__ == "__main__":
    unittest.main()
