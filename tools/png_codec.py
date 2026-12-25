"""Encode and decode non-interlaced 8-bit RGB and RGBA PNGs in memory."""

import struct
import zlib


def encode_png(width: int, height: int, rgba: bytes, *, rgb: bool = False, compress_level: int = 9) -> bytes:
    stride = width * 4
    rows = []
    for y in range(height):
        row = rgba[y * stride : (y + 1) * stride]
        if rgb:
            packed = bytearray(width * 3)
            for channel in range(3):
                packed[channel::3] = row[channel::4]
            row = packed
        rows.append(b"\x00" + bytes(row))
    raw = b"".join(rows)

    def chunk(kind, payload):
        return struct.pack(">I", len(payload)) + kind + payload + struct.pack(">I", zlib.crc32(kind + payload) & 0xFFFFFFFF)

    head = struct.pack(">IIBBBBB", width, height, 8, 2 if rgb else 6, 0, 0, 0)
    return (b"\x89PNG\r\n\x1a\n" + chunk(b"IHDR", head)
            + chunk(b"IDAT", zlib.compress(raw, compress_level)) + chunk(b"IEND", b""))


def decode_png(data: bytes, label: str) -> tuple[int, int, bytes]:
    pos, idat, header = 8, b"", None
    while pos < len(data):
        (length,) = struct.unpack(">I", data[pos : pos + 4])
        kind, body = data[pos + 4 : pos + 8], data[pos + 8 : pos + 8 + length]
        if kind == b"IHDR":
            header = w, h, depth, color, _, _, interlace = struct.unpack(">IIBBBBB", body)
            if depth != 8 or color not in (2, 6) or interlace:
                raise ValueError(f"{label}: only 8-bit RGB/RGBA PNGs without interlacing are supported")
        elif kind == b"IDAT":
            idat += body
        pos += 12 + length
    if header is None:
        raise ValueError(f"{label}: no IHDR chunk")
    channels = 4 if color == 6 else 3
    stride = w * channels
    try:
        raw = zlib.decompress(idat)
    except zlib.error as error:
        raise ValueError(f"{label}: {error}") from error
    if len(raw) != h * (stride + 1):
        raise ValueError(f"{label}: image data is {len(raw)} bytes, expected {h * (stride + 1)}")
    rows, prev = [], bytearray(stride)
    for y in range(h):
        filter_type = raw[y * (stride + 1)]
        if filter_type > 4:
            raise ValueError(f"{label}: unknown filter type {filter_type} on row {y}")
        line = bytearray(raw[y * (stride + 1) + 1 : (y + 1) * (stride + 1)])
        # Filter 0 leaves the row as stored; every writer in this repo uses it.
        for i in range(stride if filter_type else 0):
            a = line[i - channels] if i >= channels else 0
            b = prev[i]
            c = prev[i - channels] if i >= channels else 0
            if filter_type == 1:
                line[i] = (line[i] + a) & 0xFF
            elif filter_type == 2:
                line[i] = (line[i] + b) & 0xFF
            elif filter_type == 3:
                line[i] = (line[i] + (a + b) // 2) & 0xFF
            elif filter_type == 4:
                p = a + b - c
                pa, pb, pc = abs(p - a), abs(p - b), abs(p - c)
                line[i] = (line[i] + (a if pa <= pb and pa <= pc else b if pb <= pc else c)) & 0xFF
        if channels == 4:
            rows.append(line)
        else:
            rgba = bytearray(b"\xff" * (w * 4))
            for channel in range(3):
                rgba[channel::4] = line[channel::3]
            rows.append(rgba)
        prev = line
    return w, h, b"".join(rows)
