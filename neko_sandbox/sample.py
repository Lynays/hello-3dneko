"""Small original procedural GLB for the Studio memory sandbox. No third-party assets."""

import json
import math
import struct


def tuft(split=0.72):
    positions = []
    normals = []
    indices = []
    for strand in (-1, 0, 1):
        base = len(positions)
        for row in range(33):
            t = row / 32
            f = max(0, (t - split) / (1 - split))
            x = strand * 0.209 * (1 + f * 0.52) + 0.075 * math.sin(t * 4) - 0.05 * t
            y = 0.66 - t * 1.31 + abs(strand) * f * 0.15
            z = 0.14 * math.sin(t * 3) - 0.036 * strand**2
            radius = 0.105 * (0.77 + 0.26 * math.sin(math.pi * t)) * (1 - f**1.55 * 0.986)
            for i in range(12):
                a = i * math.pi / 6
                dx, dz = math.cos(a), math.sin(a)
                positions.append((x + radius * dx, y, z + radius * 0.66 * dz))
                normals.append((dx, 0, dz))
                if row:
                    j = base + row * 12 + i
                    k = base + row * 12 + (i + 1) % 12
                    indices.extend([j - 12, k - 12, j, k - 12, k, j])
        for start, sign in ((base, 1), (base + 32 * 12, -1)):
            for i in range(1, 11):
                tri = [start, start + i, start + i + 1]
                indices.extend(tri[::-1] if sign == 1 else tri)
    buf = bytearray()
    doc = {
        "asset": {"version": "2.0", "generator": "HelloNeko Sandbox"},
        "scene": 0,
        "scenes": [{"nodes": [0]}],
        "nodes": [{"mesh": 0, "name": "Fringe"}],
        "meshes": [
            {
                "primitives": [
                    {"attributes": {"POSITION": 0, "NORMAL": 1}, "indices": 2, "material": 0}
                ]
            }
        ],
        "materials": [
            {
                "doubleSided": True,
                "pbrMetallicRoughness": {
                    "baseColorFactor": [0.44, 0.80, 0.76, 1],
                    "roughnessFactor": 0.54,
                    "metallicFactor": 0.12,
                },
            }
        ],
        "accessors": [],
        "bufferViews": [],
    }
    for number, data in enumerate((positions, normals, indices)):
        start = len(buf)
        if number == 2:
            buf.extend(struct.pack(f"<{len(data)}H", *data))
        else:
            for xyz in data:
                buf.extend(struct.pack("<fff", *xyz))
        doc["bufferViews"].append(
            {"buffer": 0, "byteOffset": start, "byteLength": len(buf) - start}
        )
        acc = {
            "bufferView": number,
            "componentType": 5123 if number == 2 else 5126,
            "count": len(data),
            "type": "SCALAR" if number == 2 else "VEC3",
        }
        if number == 0:
            acc.update(min=list(map(min, zip(*data))), max=list(map(max, zip(*data))))
        doc["accessors"].append(acc)
    doc["buffers"] = [{"byteLength": len(buf)}]
    header = json.dumps(doc, separators=(",", ":")).encode()
    header += b" " * (-len(header) % 4)
    return (
        struct.pack("<4sIII4s", b"glTF", 2, 28 + len(header) + len(buf), len(header), b"JSON")
        + header
        + struct.pack("<I4s", len(buf), b"BIN\0")
        + buf
    )
