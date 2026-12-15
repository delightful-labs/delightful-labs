"""Bounded receipt geometry and ICC/EXIF/XMP comparison, without image re-encoding."""

import zlib

MAX_METADATA = 8 * 1024 * 1024
MAX_PIXELS = 64_000_000


def inflate(data):
    decoder = zlib.decompressobj()
    value = decoder.decompress(data, MAX_METADATA + 1)
    if len(value) > MAX_METADATA or decoder.unconsumed_tail or not decoder.eof:
        raise ValueError("imageMetadataLimit")
    return value


def inspect(data):
    values, dimensions = {}, None

    def save(kind, value):
        if kind in values or len(value) > MAX_METADATA:
            raise ValueError("ambiguousImageMetadata")
        values[kind] = value[6:] if kind == "EXIF" and value.startswith(b"Exif\0\0") else value

    if data.startswith(b"\xff\xd8"):
        offset, profiles = 2, []
        while offset < len(data):
            if data[offset] != 255:
                raise ValueError("invalidJpegHeader")
            while offset < len(data) and data[offset] == 255:
                offset += 1
            if offset >= len(data):
                raise ValueError("invalidJpegHeader")
            marker = data[offset]
            offset += 1
            if marker in (218, 217):
                break
            if marker in (1, 216, *range(208, 216)):
                continue
            length = int.from_bytes(data[offset:offset + 2], "big")
            if length < 2 or offset + length > len(data):
                raise ValueError("invalidJpegHeader")
            piece = data[offset + 2:offset + length]
            offset += length
            if marker in (192, 193, 194, 195, 197, 198, 199, 201, 202, 203, 205, 206, 207):
                if len(piece) < 6 or piece[5] not in (1, 3):
                    raise ValueError("invalidJpegHeader")
                dimensions = (int.from_bytes(piece[3:5], "big"), int.from_bytes(piece[1:3], "big"))
            if marker == 226 and piece.startswith(b"ICC_PROFILE\0"):
                if len(piece) < 14:
                    raise ValueError("invalidColorProfile")
                profiles.append((piece[12], piece[13], piece[14:]))
            if marker == 225 and piece.startswith(b"Exif\0\0"):
                save("EXIF", piece[6:])
            if marker == 225 and piece.startswith(b"http://ns.adobe.com/xap/1.0/\0"):
                save("XMP ", piece.split(b"\0", 1)[1])
        if profiles:
            profiles.sort()
            if [row[0] for row in profiles] != list(range(1, len(profiles) + 1)) or any(row[1] != len(profiles) for row in profiles):
                raise ValueError("invalidColorProfile")
            save("ICCP", b"".join(row[2] for row in profiles))
    elif data.startswith(b"\x89PNG\r\n\x1a\n"):
        offset = 8
        unsupported_color = False
        while offset < len(data):
            length = int.from_bytes(data[offset:offset + 4], "big")
            if offset + 12 + length > len(data):
                raise ValueError("invalidPngHeader")
            kind, piece = data[offset + 4:offset + 8], data[offset + 8:offset + 8 + length]
            offset += 12 + length
            if kind == b"IHDR":
                if len(piece) != 13 or piece[8] != 8:
                    raise ValueError("unsupportedPngBitDepth")
                dimensions = (int.from_bytes(piece[:4], "big"), int.from_bytes(piece[4:8], "big"))
            if kind == b"iCCP":
                save("ICCP", inflate(piece.split(b"\0", 1)[1][1:]))
            if kind == b"eXIf":
                save("EXIF", piece)
            if kind in (b"gAMA", b"cHRM"):
                unsupported_color = True
            if kind == b"iTXt":
                keyword, tail = piece.split(b"\0", 1)
                if keyword == b"XML:com.adobe.xmp":
                    text = tail[2:].split(b"\0", 2)[2]
                    save("XMP ", inflate(text) if tail[0] else text)
            if kind == b"acTL":
                raise ValueError("unsupportedAnimatedReceipt")
        if unsupported_color and "ICCP" not in values:
            raise ValueError("unsupportedPngColorMetadata")
    elif data.startswith(b"RIFF") and data[8:12] == b"WEBP":
        if int.from_bytes(data[4:8], "little") + 8 != len(data):
            raise ValueError("invalidWebpContainer")
        offset = 12
        while offset < len(data):
            kind = data[offset:offset + 4].decode("ascii")
            length = int.from_bytes(data[offset + 4:offset + 8], "little")
            if offset + 8 + length > len(data):
                raise ValueError("invalidWebpContainer")
            piece = data[offset + 8:offset + 8 + length]
            offset += 8 + length + length % 2
            if kind in ("ICCP", "EXIF", "XMP "):
                save(kind, piece)
            if kind == "VP8X" and len(piece) == 10:
                if piece[0] & 2:
                    raise ValueError("unsupportedAnimatedReceipt")
                dimensions = (int.from_bytes(piece[4:7], "little") + 1, int.from_bytes(piece[7:10], "little") + 1)
            if kind == "VP8L" and len(piece) >= 5 and piece[0] == 47 and dimensions is None:
                bits = int.from_bytes(piece[1:5], "little")
                dimensions = ((bits & 16383) + 1, ((bits >> 14) & 16383) + 1)
            if kind == "VP8 " and len(piece) >= 10 and piece[3:6] == b"\x9d\x01\x2a" and dimensions is None:
                dimensions = (int.from_bytes(piece[6:8], "little") & 16383, int.from_bytes(piece[8:10], "little") & 16383)
    else:
        raise ValueError("unsupportedImage")
    if "ICCP" in values and values["ICCP"][16:20] != b"RGB ":
        raise ValueError("unsupportedColorProfile")
    if dimensions is None or min(dimensions) < 1 or dimensions[0] * dimensions[1] > MAX_PIXELS:
        raise ValueError("imageGeometryLimit")
    return dimensions, values
